import React, { useEffect, useState } from "react";
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Heading,
  Inline,
  SectionMessage,
  Stack,
  Text,
  TextArea
} from "@forge/react";
import { invoke } from "@forge/bridge";

const App = () => {
  const [ctx, setCtx] = useState({ contextKey: "", isJiraIssue: false });
  const [bomText, setBomText] = useState("");
  const [report, setReport] = useState(null);
  const [ecoStatus, setEcoStatus] = useState("");

  useEffect(() => {
    invoke("getInitialContext").then((res) => {
      setCtx(res);
      setBomText(res.sampleBom || "");
      if (res.latest) setReport(res.latest);
    });
  }, []);

  async function onAudit() {
    setEcoStatus("");
    const res = await invoke("runBomAudit", { contextKey: ctx.contextKey, bomCsv: bomText });
    setReport(res);
  }

  async function onCreateEco() {
    setEcoStatus("Creating Jira ECO sub-tasks for P0/P1 blockers...");
    try {
      const res = await invoke("createEcoTasks", { issueKey: ctx.contextKey, maxTasks: 5 });
      const createdKeys = res.created.filter((c) => c.key).map((c) => c.key);
      setEcoStatus(`Created ${createdKeys.length}/${res.attempted} ECO sub-tasks: ${createdKeys.join(", ") || "check Jira Sub-task issue type permissions"}.`);
    } catch (err) {
      setEcoStatus(`ECO creation error: ${err.message}`);
    }
  }

  return (
    <Box padding="space.150">
      <Stack space="space.200">
        <Inline space="space.100" alignBlock="center">
          <Heading as="h3">HardwareGuard NPI & BOM Gatekeeper</Heading>
          <Badge appearance="primary">12 Deterministic Rules</Badge>
        </Inline>
        <Text>
          Paste your Altium / KiCad / EasyEDA CSV or TSV BOM to detect EOL parts, single-source ICs, derating failures, fine-pitch SMT traps, missing ESD/TVS & fuses, and 3C/CE/FCC/UN38.3 certification gaps before mass production.
        </Text>

        <TextArea value={bomText} onChange={(e) => setBomText(e.target.value)} minimumRows={7} />
        <Inline space="space.100">
          <Button appearance="primary" onClick={onAudit}>Run 12-Rule NPI BOM Audit</Button>
          {ctx.isJiraIssue && report?.ok && (report.counts.P0 + report.counts.P1 > 0) && (
            <Button onClick={onCreateEco}>Auto-Create Jira ECO Sub-Tasks</Button>
          )}
        </Inline>

        {ecoStatus && <SectionMessage appearance="confirmation"><Text>{ecoStatus}</Text></SectionMessage>}

        {report && !report.ok && (
          <SectionMessage appearance="error"><Text>{report.error}</Text></SectionMessage>
        )}

        {report?.ok && (
          <Stack space="space.150">
            <Inline space="space.100" alignBlock="center">
              <Badge appearance={report.counts.P0 > 0 ? "removed" : "added"}>
                {report.gateStatus} · Score {report.readinessScore}/100
              </Badge>
              <Text>
                Lines: {report.lineItems} · Est. BOM Cost: ${report.totalBomCost} · P0: {report.counts.P0} / P1: {report.counts.P1} / P2: {report.counts.P2}
              </Text>
            </Inline>

            {report.findings.map((f, idx) => (
              <SectionMessage
                key={idx}
                title={`[${f.severity}] ${f.title}`}
                appearance={f.severity === "P0" ? "error" : (f.severity === "P1" ? "warning" : "information")}
              >
                <Text>Rule: {f.ruleId} | Designator: {f.designator} | Action: {f.action}</Text>
              </SectionMessage>
            ))}
          </Stack>
        )}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(<App />);
