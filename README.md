# HardwareGuard NPI for Jira & Confluence (Codegeist 2026)

> **Track:** Specialized Industries ($15,000) + Bonus: Best Rovo Agent ($1,500) & Best Atlassian MCP ($1,500)

**HardwareGuard NPI** embeds 21 years of electronics manufacturing (PCBA / EVT / DVT / PVT) mass-production discipline directly into **Jira Cloud**, **Confluence Cloud**, **Rovo**, and **Atlassian MCP**.

## Key Capabilities
- **12-Rule Deterministic BOM Auditor**: Detects EOL/NRND lifecycle parts, single-source critical ICs, capacitor voltage derating failures, 0201/BGA fine-pitch SMT yield traps, missing ESD/TVS diodes & input fuses, long lead-time (>12w) and high-MOQ (>3,000) bottlenecks, Pareto cost concentration, and wireless/Li-Ion certification gates.
- **Jira ECO Panel + Automated Sub-Task Generation**: Reviews BOM readiness inside any Hardware ECO ticket and files actionable `[ECO-P0]` / `[ECO-P1]` Jira sub-tasks in one click.
- **Confluence Macro**: Embeds live BOM gate checks directly inside Confluence EVT/DVT/PVT specification pages.
- **Rovo Agent (`hardwareguard-npi-agent`) + Atlassian MCP (`rovo:mcp`)**: Exposes all 4 NPI audit & compliance tools to Rovo Studio and external MCP clients.

## Quick Verification
```bash
npm install
npm test
forge lint
forge register
forge deploy
forge install
```
