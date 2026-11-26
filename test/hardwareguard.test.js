import test from "node:test";
import assert from "node:assert/strict";
import { auditBomCsv, evaluateComplianceMatrix } from "../src/bom-auditor.js";

test("HardwareGuard BOM auditor catches EOL, derating, fine-pitch, ESD, fuse, RF, and Li-Ion blockers", () => {
  const csv = `Designator,MPN,Manufacturer,Description,Package,Qty,Unit Price,Lifecycle,Alt MPN,Lead Time Weeks,MOQ,Rail Voltage
U1,ESP32-S3-WROOM-1,Espressif,Wi-Fi BLE MCU Module,Module,1,2.80,Active,,16,1000,3.3V
U2,TPS63020DSJR,TI,Buck-Boost Converter,QFN-14,1,1.45,NRND,,20,2500,5V
C1,GRM033R60J105MEA2D,Murata,1uF 6.3V X5R Capacitor,0201,4,0.01,Active,CL03A105MQ3CSNH,4,10000,5V
J1,TYPE-C-31-M-12,HRO,USB Type-C Receptacle,SMD,1,0.18,Active,,6,1000,5V
BT1,18650-2600mAh,EVE,Li-Ion Battery Cell 3.7V,Pack,1,2.20,Active,,8,500,3.7V`;

  const r = auditBomCsv(csv);
  assert.equal(r.ok, true);
  assert.equal(r.lineItems, 5);
  assert.equal(r.gateStatus, "NO-GO (P0 Blockers)");
  const rules = new Set(r.findings.map((f) => f.ruleId));
  assert.ok(rules.has("R02_LIFECYCLE_EOL"));
  assert.ok(rules.has("R03_SINGLE_SOURCE_IC"));
  assert.ok(rules.has("R04_VOLTAGE_DERATING"));
  assert.ok(rules.has("R05_FINE_PITCH_DFM"));
  assert.ok(rules.has("R06_LONG_LEAD_TIME"));
  assert.ok(rules.has("R07_HIGH_MOQ"));
  assert.ok(rules.has("R08_MISSING_ESD_TVS"));
  assert.ok(rules.has("R09_MISSING_OCP_FUSE"));
  assert.ok(rules.has("R10_RF_CERTIFICATION"));
  assert.ok(rules.has("R11_BATTERY_SAFETY"));
});

test("Compliance matrix generates accurate certifications for US/EU/CN wireless battery device", () => {
  const m = evaluateComplianceMatrix({
    hasWireless: true,
    hasLithiumBattery: true,
    hasAcMains: false,
    markets: "US,EU,CN"
  });
  const names = m.required.map((x) => x.cert).join(" | ");
  assert.ok(names.includes("FCC ID"));
  assert.ok(names.includes("CE-RED"));
  assert.ok(names.includes("SRRC"));
  assert.ok(names.includes("UN38.3"));
});
