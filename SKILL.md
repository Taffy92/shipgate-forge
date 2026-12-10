---
name: shipgate-mcp-release-auditor
description: Connect any MCP-compatible coding agent (Cursor, Claude Code, Antigravity, Rovo Studio) to ShipGate MCP on Atlassian to audit Jira release readiness, Confluence spec-to-Jira drift, blocker blast radius, and SHA-256 release sign-offs before shipping code.
---

# ShipGate MCP Skill (`rovo:mcp`)

This open-source `SKILL.md` pairs directly with the **ShipGate MCP** Forge module (`rovo:mcp: shipgate-mcp-server`) so external AI coding agents can verify live Atlassian release context before merging pull requests or cutting a release tag.

## Exposed Atlassian MCP Tools

| Tool Key | Verb | Purpose |
|---|---|---|
| `audit-release-readiness` | `GET` | Computes deterministic `confidenceScore` (0–100), `verdict` (`GO` / `CONDITIONAL_GO` / `NO_GO`), 4-axis breakdown, and exact `policyViolations`. |
| `check-spec-drift` | `GET` | Extracts requirements from Confluence PRDs/Specs and identifies `UNCOVERED_REQUIREMENT` gaps and `STALE_TICKET_AFTER_SPEC_EDIT` drift against Jira issues. |
| `trace-blocker-blast-radius` | `GET` | Runs cycle-safe DFS across Jira `Blocks` issue links to return `transitiveBlockedCount`, `criticalPath`, and circular dependencies. |
| `seal-release-decision` | `CREATE` | Appends an immutable SHA-256 hash-chained release sign-off record to Forge KVS storage (call only on explicit human approval). |
| `get-release-audit-ledger` | `GET` | Returns recent sealed sign-off records and verifies end-to-end SHA-256 chain integrity (`chainValid`). |

## Recommended Agent Workflow (Pre-Merge / Pre-Release)

1. Call `audit-release-readiness` with `{ "projectKey": "<KEY>" }`.
2. If `totals.specCoveragePct < 100` or `totals.staleSpecDrift > 0`, call `check-spec-drift` and surface exact uncovered requirements and stale Jira keys.
3. If `totals.activeBlockers > 0`, call `trace-blocker-blast-radius` to highlight the single highest-leverage blocker to fix first.
4. Present a concise Go / No-Go summary citing verbatim Jira issue keys and Confluence page titles. Never call `seal-release-decision` without explicit user confirmation.
