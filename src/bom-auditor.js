// 12-Rule Deterministic PCBA/BOM Mass-Production NPI Audit Engine
// Zero dependencies; supports Altium / KiCad / EasyEDA / Chinese & English CSV/TSV BOMs.

const FIELD_ALIASES = {
  designator: ["designator", "ref", "refdes", "reference", "位号", "元件位号"],
  mpn: ["mpn", "part number", "manufacturer part", "型号", "制造商料号", "器件型号", "料号"],
  manufacturer: ["manufacturer", "mfr", "brand", "制造商", "品牌", "厂商"],
  description: ["description", "desc", "comment", "value", "spec", "描述", "规格", "参数", "名称"],
  package: ["package", "footprint", "封装", "封装形式"],
  qty: ["qty", "quantity", "count", "数量", "用量"],
  unit_price: ["unit price", "price", "cost", "unit cost", "单价", "未税单价"],
  lifecycle: ["lifecycle", "status", "生命周期", "状态"],
  alt_mpn: ["alt mpn", "alternate", "second source", "备选料", "替代料", "二供"],
  lead_time_weeks: ["lead time weeks", "lead time", "lt weeks", "交期", "交期周数", "货期"],
  moq: ["moq", "最小起订量", "起订量"],
  rail_voltage: ["rail voltage", "working voltage", "工作电压", "电压轨"]
};

const ACTIVE_KW = ["mcu", "soc", "pmic", "ic", "ldo", "buck", "boost", "dcdc", "dc-dc", "wifi", "wi-fi", "ble", "bluetooth", "4g", "lte", "gnss", "lora", "sensor", "imu", "flash", "ddr", "emmc", "codec", "driver", "adc", "dac", "主控", "电源芯片", "模组"];
const PORT_KW = ["usb", "type-c", "typec", "hdmi", "rj45", "ethernet", "rs485", "rs232", "can", "sim", "sd card", "tf", "audio", "jack", "button", "key", "sw", "接口", "按键", "充电口"];
const ESD_KW = ["esd", "tvs", "varistor", "smaj", "smbj", "pesd", "prtr", "usblc", "srv05", "静电", "瞬态抑制"];
const FUSE_KW = ["fuse", "pptc", "polyfuse", "efuse", "保险丝", "自恢复", "过流"];
const WIRELESS_KW = ["wifi", "wi-fi", "ble", "bluetooth", "esp32", "nrf52", "4g", "lte", "nb-iot", "lora", "zigbee", "nfc", "rf", "蓝牙", "无线"];
const BATTERY_KW = ["li-ion", "lipo", "lithium", "18650", "21700", "battery", "cell", "锂电池", "电芯"];
const FINE_PITCH_KW = ["0201", "01005", "wlcsp", "csp", "0.4mm", "0.35mm", "bga", "qfn-48", "qfn-64", "lga"];

function normHeader(h) {
  return String(h || "").trim().toLowerCase().replace(/[\s_\-()（）]+/g, " ").trim();
}

function splitCsvLine(line, delimiter) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseNum(v, fallback = 0) {
  const cleaned = String(v || "").replace(/[^\d.-]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function parseVoltage(txt) {
  const m = String(txt || "").toLowerCase().match(/(\d+(?:\.\d+)?)\s*v\b/);
  return m ? Number(m[1]) : 0;
}

function hasAny(text, keywords) {
  const lower = String(text || "").toLowerCase();
  return keywords.some((k) => lower.includes(k));
}

export function auditBomCsv(rawCsv) {
  const lines = String(rawCsv || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) {
    return {
      ok: false,
      error: "BOM CSV must include a header row and at least one component row."
    };
  }
  const delimiter = lines[0].includes("\t") && !lines[0].includes(",") ? "\t" : ",";
  const headers = splitCsvLine(lines[0], delimiter);
  const colIdx = {};
  for (const [canon, aliases] of Object.entries(FIELD_ALIASES)) {
    let idx = headers.findIndex((h) => aliases.includes(normHeader(h)));
    if (idx === -1) idx = headers.findIndex((h) => aliases.some((a) => normHeader(h).includes(a)));
    if (idx !== -1) colIdx[canon] = idx;
  }

  const rows = [];
  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    const item = { row: r };
    for (const canon of Object.keys(FIELD_ALIASES)) {
      item[canon] = colIdx[canon] !== undefined ? (cols[colIdx[canon]] || "").trim() : "";
    }
    item.qtyNum = Math.max(1, Math.round(parseNum(item.qty, 1)));
    item.priceNum = Math.max(0, parseNum(item.unit_price, 0));
    item.ltNum = parseNum(item.lead_time_weeks, 0);
    item.moqNum = Math.max(0, Math.round(parseNum(item.moq, 0)));
    item.lineCost = Number((item.qtyNum * item.priceNum).toFixed(4));
    if (item.designator || item.mpn || item.description) rows.push(item);
  }

  const findings = [];
  let hasExposedPort = false;
  let hasEsd = false;
  let hasFuse = false;
  let hasWireless = false;
  let hasBattery = false;

  for (const it of rows) {
    const blob = `${it.designator} ${it.mpn} ${it.description} ${it.package}`;
    if (hasAny(blob, PORT_KW)) hasExposedPort = true;
    if (hasAny(blob, ESD_KW)) hasEsd = true;
    if (hasAny(blob, FUSE_KW)) hasFuse = true;
    if (hasAny(blob, WIRELESS_KW)) hasWireless = true;
    if (hasAny(blob, BATTERY_KW)) hasBattery = true;

    // Rule 1: Missing MPN or Package
    if (!it.mpn || !it.package) {
      findings.push({
        ruleId: "R01_MISSING_SPEC",
        severity: "P0",
        designator: it.designator || `Row ${it.row}`,
        mpn: it.mpn || "(missing)",
        title: `Missing MPN or SMT package on ${it.designator || `Row ${it.row}`}`,
        action: "Complete exact manufacturer part number and PCB footprint before EVT/DVT release."
      });
    }

    // Rule 2: EOL / NRND / Obsolete lifecycle
    if (/(eol|nrnd|obsolete|discontinued|停产|不推荐)/i.test(it.lifecycle)) {
      findings.push({
        ruleId: "R02_LIFECYCLE_EOL",
        severity: "P0",
        designator: it.designator,
        mpn: it.mpn,
        title: `Lifecycle blocker (${it.lifecycle}): ${it.mpn} (${it.designator})`,
        action: "Replace with active production part and qualify drop-in replacement immediately."
      });
    }

    // Rule 3: Single-source active IC
    if (hasAny(blob, ACTIVE_KW) && !it.alt_mpn) {
      findings.push({
        ruleId: "R03_SINGLE_SOURCE_IC",
        severity: "P1",
        designator: it.designator,
        mpn: it.mpn,
        title: `Single-source critical IC without second source: ${it.mpn} (${it.designator})`,
        action: "Qualify pin-compatible or layout-compatible alternate MPN before PVT ramp."
      });
    }

    // Rule 4: Capacitor voltage derating (< 1.5x rail voltage)
    if (/(cap|mlcc|电容|^c\d+)/i.test(`${it.designator} ${it.description}`)) {
      const ratedV = parseVoltage(it.description);
      const railV = parseVoltage(it.rail_voltage);
      if (ratedV > 0 && railV > 0 && ratedV < railV * 1.5) {
        findings.push({
          ruleId: "R04_VOLTAGE_DERATING",
          severity: "P0",
          designator: it.designator,
          mpn: it.mpn,
          title: `Insufficient capacitor derating on ${it.designator}: ${ratedV}V rated on ${railV}V rail`,
          action: `Upgrade capacitor rating to >= ${Math.ceil(railV * 1.8)}V (X5R/X7R) to prevent DC bias capacitance loss and field failure.`
        });
      }
    }

    // Rule 5: Fine-pitch / 0201 / BGA SMT yield trap
    if (hasAny(it.package, FINE_PITCH_KW)) {
      findings.push({
        ruleId: "R05_FINE_PITCH_DFM",
        severity: "P1",
        designator: it.designator,
        mpn: it.mpn,
        title: `Fine-pitch SMT yield risk (${it.package}) on ${it.designator}`,
        action: "Confirm factory SPI/AOI/X-Ray capability and stencil step-down aperture specs, or relax passives to 0402."
      });
    }

    // Rule 6: Long lead time > 12 weeks
    if (it.ltNum > 12) {
      findings.push({
        ruleId: "R06_LONG_LEAD_TIME",
        severity: "P1",
        designator: it.designator,
        mpn: it.mpn,
        title: `Long lead-time bottleneck (${it.ltNum} weeks) on ${it.mpn}`,
        action: "Pre-book buffer stock for pilot run or qualify shorter-lead second source."
      });
    }

    // Rule 7: High MOQ trap > 3000 pcs
    if (it.moqNum > 3000) {
      findings.push({
        ruleId: "R07_HIGH_MOQ",
        severity: "P2",
        designator: it.designator,
        mpn: it.mpn,
        title: `High MOQ (${it.moqNum} pcs) cash trap on ${it.mpn}`,
        action: "Verify distributor cut-tape availability for EVT/DVT batches."
      });
    }
  }

  // System-level Rules 8-12
  if (hasExposedPort && !hasEsd) {
    findings.push({
      ruleId: "R08_MISSING_ESD_TVS",
      severity: "P0",
      designator: "SYS-ESD",
      mpn: "N/A",
      title: "Exposed external interfaces detected with zero ESD/TVS diodes in BOM",
      action: "Add IEC 61000-4-2 (±8kV contact / ±15kV air) TVS arrays near USB/button/antenna connectors."
    });
  }

  if (!hasFuse) {
    findings.push({
      ruleId: "R09_MISSING_OCP_FUSE",
      severity: "P1",
      designator: "SYS-PWR",
      mpn: "N/A",
      title: "No input fuse / PPTC / eFuse over-current protection detected in BOM",
      action: "Add resettable PPTC or eFuse on primary power input to pass safety short-circuit tests."
    });
  }

  if (hasWireless) {
    findings.push({
      ruleId: "R10_RF_CERTIFICATION",
      severity: "P1",
      designator: "SYS-RF",
      mpn: "N/A",
      title: "Wireless RF module requires FCC / CE-RED / SRRC pre-compliance & antenna tuning",
      action: "Schedule OTA/SAR/conducted RF testing before DVT freeze."
    });
  }

  if (hasBattery) {
    findings.push({
      ruleId: "R11_BATTERY_SAFETY",
      severity: "P0",
      designator: "SYS-BAT",
      mpn: "N/A",
      title: "Lithium battery detected — UN38.3 / IEC 62133 / MSDS mandatory before shipment",
      action: "Verify dual-protection BMS (NTC + OVP/OCP) and obtain valid UN38.3 air/sea transport reports."
    });
  }

  const totalCost = Number(rows.reduce((acc, r) => acc + r.lineCost, 0).toFixed(2));
  const top3 = [...rows].sort((a, b) => b.lineCost - a.lineCost).slice(0, 3);
  const top3Cost = top3.reduce((acc, r) => acc + r.lineCost, 0);
  if (totalCost > 0 && top3Cost / totalCost >= 0.6) {
    findings.push({
      ruleId: "R12_COST_PARETO",
      severity: "P2",
      designator: top3.map((x) => x.designator).join(","),
      mpn: top3.map((x) => x.mpn).join(","),
      title: `Top 3 parts account for ${Math.round((top3Cost / totalCost) * 100)}% of total BOM cost ($${totalCost})`,
      action: "Target VAVE cost-down negotiations on these top 3 components first."
    });
  }

  const counts = {
    P0: findings.filter((f) => f.severity === "P0").length,
    P1: findings.filter((f) => f.severity === "P1").length,
    P2: findings.filter((f) => f.severity === "P2").length
  };
  const readinessScore = Math.max(5, 100 - counts.P0 * 22 - counts.P1 * 9 - counts.P2 * 3);
  const gateStatus = counts.P0 > 0 ? "NO-GO (P0 Blockers)" : (counts.P1 > 2 ? "CONDITIONAL GO" : "READY FOR PILOT");

  return {
    ok: true,
    lineItems: rows.length,
    totalBomCost: totalCost,
    readinessScore,
    gateStatus,
    counts,
    flags: { hasExposedPort, hasEsd, hasFuse, hasWireless, hasBattery },
    findings
  };
}

export function evaluateComplianceMatrix({ hasWireless = false, hasLithiumBattery = false, hasAcMains = false, markets = "US,EU,CN" }) {
  const mSet = new Set(String(markets || "US,EU,CN").toUpperCase().split(/[,\s]+/).filter(Boolean));
  const required = [];
  if (mSet.has("EU")) {
    required.push({ cert: "CE-EMC & RoHS/REACH", reason: "Mandatory for all electronics sold in EU." });
    if (hasWireless) required.push({ cert: "CE-RED (Radio Equipment Directive)", reason: "RF/Wireless transmitter present." });
    if (hasAcMains) required.push({ cert: "CE-LVD (Low Voltage Directive)", reason: "AC mains power supply present." });
  }
  if (mSet.has("US")) {
    required.push({ cert: hasWireless ? "FCC ID (Intentional Radiator)" : "FCC SDoC (Part 15B)", reason: "Mandatory for US market." });
    if (hasAcMains) required.push({ cert: "UL / ETL Safety Listing", reason: "AC mains retail safety compliance." });
  }
  if (mSet.has("CN")) {
    if (hasAcMains || hasLithiumBattery) required.push({ cert: "China CCC (3C)", reason: "Mandatory safety mark for AC/battery consumer products in China." });
    if (hasWireless) required.push({ cert: "SRRC Radio Type Approval", reason: "Mandatory for RF modules in China." });
  }
  if (hasLithiumBattery) {
    required.push({ cert: "UN38.3 + IEC 62133 + MSDS", reason: "Mandatory global air/sea shipping & lithium battery safety." });
  }
  return { markets: Array.from(mSet), certificationCount: required.length, required };
}
