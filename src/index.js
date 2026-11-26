import Resolver from "@forge/resolver";
import api, { route, storage } from "@forge/api";
import { auditBomCsv, evaluateComplianceMatrix } from "./bom-auditor";

const SAMPLE_BOM = `Designator,MPN,Manufacturer,Description,Package,Qty,Unit Price,Lifecycle,Alt MPN,Lead Time Weeks,MOQ,Rail Voltage
U1,ESP32-S3-WROOM-1,Espressif,Wi-Fi BLE MCU Module,Module,1,2.80,Active,,16,1000,3.3V
U2,TPS63020DSJR,TI,Buck-Boost Converter,QFN-14,1,1.45,NRND,,20,2500,5V
C1,GRM033R60J105MEA2D,Murata,1uF 6.3V X5R Capacitor,0201,4,0.01,Active,CL03A105MQ3CSNH,4,10000,5V
J1,TYPE-C-31-M-12,HRO,USB Type-C Receptacle,SMD,1,0.18,Active,,6,1000,5V
BT1,18650-2600mAh,EVE,Li-Ion Battery Cell 3.7V,Pack,1,2.20,Active,,8,500,3.7V`;

function reportKey(contextKey) {
  return `hwguard_report_${String(contextKey || "DEFAULT").toUpperCase()}`;
}

async function runAndSaveAudit(contextKey, bomCsv) {
  const report = auditBomCsv(bomCsv);
  if (!report.ok) return report;
  const saved = {
    ...report,
    contextKey,
    auditedAt: new Date().toISOString()
  };
  await storage.set(reportKey(contextKey), saved);
  return saved;
}

async function createEcoSubtasksCore({ issueKey, projectKey, maxTasks = 5 }) {
  const report = await storage.get(reportKey(issueKey));
  if (!report || !report.findings) {
    throw new Error(`No saved HardwareGuard BOM audit found for ${issueKey}. Run audit-bom-csv first.`);
  }
  const blockers = report.findings
    .filter((f) => f.severity === "P0" || f.severity === "P1")
    .slice(0, Math.min(10, Math.max(1, Number(maxTasks || 5))));

  const projKey = projectKey || String(issueKey).split("-")[0];
  const created = [];

  for (const b of blockers) {
    const body = {
      fields: {
        project: { key: projKey },
        parent: { key: issueKey },
        issuetype: { name: "Sub-task" },
        summary: `[ECO-${b.severity}] ${b.title}`.slice(0, 240),
        description: {
          type: "doc",
          version: 1,
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: `Rule: ${b.ruleId} | Severity: ${b.severity} | Designator: ${b.designator} | MPN: ${b.mpn}` }
              ]
            },
            {
              type: "paragraph",
              content: [{ type: "text", text: `Required ECO Action: ${b.action}` }]
            }
          ]
        }
      }
    };
    const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body)
    });
    if (res.ok) {
      const data = await res.json();
      created.push({ key: data.key, severity: b.severity, summary: body.fields.summary });
    } else {
      created.push({ key: null, severity: b.severity, summary: body.fields.summary, status: res.status });
    }
  }
  return { parentIssue: issueKey, attempted: blockers.length, created };
}

const resolver = new Resolver();

resolver.define("getInitialContext", async ({ context }) => {
  const contextKey = context?.extension?.issue?.key || context?.extension?.content?.id || "GLOBAL";
  const latest = (await storage.get(reportKey(contextKey))) || null;
  return {
    contextKey,
    isJiraIssue: Boolean(context?.extension?.issue?.key),
    sampleBom: SAMPLE_BOM,
    latest
  };
});

resolver.define("runBomAudit", async ({ payload, context }) => {
  const contextKey = payload?.contextKey || context?.extension?.issue?.key || context?.extension?.content?.id || "GLOBAL";
  return runAndSaveAudit(contextKey, payload?.bomCsv || "");
});

resolver.define("createEcoTasks", async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  if (!issueKey) throw new Error("ECO sub-task generation requires a Jira issue context.");
  return createEcoSubtasksCore({ issueKey, maxTasks: payload?.maxTasks || 5 });
});

export const handler = resolver.getDefinitions();

export async function auditBomHandler(event) {
  const p = event?.payload || event?.inputs || {};
  return runAndSaveAudit(p.contextKey || "MCP_AUDIT", p.bomCsv || "");
}

export async function createEcoHandler(event) {
  const p = event?.payload || event?.inputs || {};
  return createEcoSubtasksCore(p);
}

export async function getReportHandler(event) {
  const p = event?.payload || event?.inputs || {};
  const report = await storage.get(reportKey(p.contextKey || "MCP_AUDIT"));
  return report || { ok: false, message: "No audit report stored for this context key yet." };
}

export async function complianceHandler(event) {
  const p = event?.payload || event?.inputs || {};
  return evaluateComplianceMatrix(p);
}
