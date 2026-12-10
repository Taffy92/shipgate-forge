# ShipGate — Context-Aware Release Readiness, Spec-to-Jira Drift & Blocker Blast-Radius Auditor

Built on **Atlassian Forge (`nodejs24.x`)** for **Codegeist 2026: *Build with context. Ship with confidence.***

- **Category:** Apps for Software Teams
- **Bonus Prize Tracks:**
  1. **Best Agents (Rovo / Assignable Agents)** — Native `rovo:agent` (*ShipGate Guardian*) + reusable `rovo:skill` (`skills/shipgate-release-audit/SKILL.md`) + 5 deterministic `action` modules.
  2. **Best App with Atlassian MCP** — Native `rovo:mcp` (*ShipGate MCP*) exposing all 5 permission-scoped audit & sign-off tools over the Atlassian MCP Server, paired with an open-source `SKILL.md` for IDE coding agents (Cursor, Claude Code, Antigravity, Rovo Studio).

---

## Why ShipGate?

Every release day fails for the same three invisible reasons:
1. **Hidden Blocker Blast Radius:** An open P0 bug quietly blocks two downstream stories across multi-hop `Blocks` links—or forms a dependency cycle.
2. **Confluence Spec-to-Jira Drift:** A PM updates a Confluence PRD/RFC with a mandatory security or compliance clause, leaving zero Jira ticket tracking it—or leaving an already-"Done" Jira ticket stale against the newer spec revision.
3. **Unverifiable Release Sign-Offs:** Teams say "looks good in Slack" with no deterministic gate policy or tamper-evident audit trail.

**ShipGate** turns live Jira + Confluence context into a **deterministic, zero-hallucination Ship Confidence Score (0–100)**, `GO / CONDITIONAL_GO / NO_GO` verdict, and **SHA-256 hash-chained Release Sign-Off Ledger**.

---

## Architecture & Forge Modules

| Forge Module | Key | What It Does |
|---|---|---|
| `jira:projectPage` | `shipgate-command-center` | Full **ShipGate Command Center**: SVG Ship Confidence Gauge, 4-axis breakdown, Blocker Blast-Radius table, Confluence Spec-to-Jira Drift matrix, Forge KVS Gate Policy Editor, 1-Click Judge Demo Seeder, and SHA-256 Audit Ledger. |
| `jira:issuePanel` | `shipgate-issue-readiness` | Instant per-ticket readiness score inside every Jira issue: acceptance-criteria hygiene, upstream blockers, downstream blast radius, matched Confluence spec clauses, and 1-click "Post Audit Comment". |
| `confluence:contentBylineItem` | `shipgate-confluence-coverage` | Live **Jira Execution Coverage** modal right inside Confluence PRDs/Specs showing tracked, uncovered, and stale requirements. |
| `rovo:agent` | `shipgate-guardian-agent` | **ShipGate Guardian** — native Rovo Agent backed by deterministic Forge actions and reusable `rovo:skill`. |
| `rovo:skill` | `shipgate-release-audit-skill` | Reusable agent procedure (`skills/shipgate-release-audit/SKILL.md`) wired to all 5 ShipGate tools. |
| `rovo:mcp` | `shipgate-mcp-server` | **ShipGate MCP** — exposes all 5 permission-scoped tools through the Atlassian MCP server for external coding agents. |
| `action` (×5) | `audit-release-readiness`, `check-spec-drift`, `trace-blocker-blast-radius`, `seal-release-decision`, `get-release-audit-ledger` | Deterministic Forge backend functions using live Jira REST v3 (`/rest/api/3/search/jql`), Confluence CQL/REST v2, and `@forge/kvs`. |

---

## Quick Judge Test Instructions (Under 60 Seconds)

1. Install **ShipGate** onto your Jira & Confluence Cloud site via the Forge App Sharing installation link.
2. Open any Jira project → click **ShipGate Release Audit** in the left project sidebar.
3. If your test project is empty, click **`+ Seed Demo Release`** once — ShipGate creates 3 realistic linked Jira issues (`Blocks` 2-hop dependency chain + missing AC + Highest priority bug) and a matching Confluence Release PRD containing an uncovered PCI-DSS compliance gap.
4. Inspect the live **`NO_GO` verdict**, **Transitive Blocker Blast Radius**, and **Confluence Spec-to-Jira Drift Matrix**, then click **Seal Release Gate** to record a verified **SHA-256 hash-chained sign-off**.
5. Open any seeded Jira issue to inspect the **ShipGate Readiness** issue panel, open the seeded Confluence PRD to click **ShipGate Jira Coverage** in the byline, or invoke **ShipGate Guardian** in Rovo / **ShipGate MCP** from your AI coding agent using [`SKILL.md`](./SKILL.md).

---

## Local Development & Verification

```bash
npm install
npm test          # Runs deterministic engine & SHA-256 tamper-detection unit tests
npm run build:ui  # Bundles all 3 Custom UI surfaces via esbuild
forge lint        # Verifies 0 errors, 0 warnings against Forge manifest schema
forge deploy -e production
```
