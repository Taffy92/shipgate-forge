# Codegeist 2026 Submission Kit — ShipGate

- **Hackathon:** Codegeist 2026: *Build with context. Ship with confidence.*
- **Category:** Apps for Software Teams (\$15,000 1st / \$8,000 2nd / \$5,000 3rd)
- **Bonus Prize Tracks Selected:**
  1. **Best Agents - Rovo / Assignable Agents** (\$1,500 × 6) — `rovo:agent` (*ShipGate Guardian*) + `rovo:skill` (`skills/shipgate-release-audit/SKILL.md`) + 5 `action` modules
  2. **Best App with Atlassian MCP** (\$1,500 × 6) — `rovo:mcp` (*ShipGate MCP*) + open-source `SKILL.md`
- **Production Forge App ID:** `ari:cloud:ecosystem::app/886bb045-4f55-45af-9e88-129539a712ad` (`Runs on Atlassian` eligible, `nodejs24.x`, v2.1.0)
- **Public Judge Installation Link (Jira + Confluence):**
  `https://developer.atlassian.com/console/install/886bb045-4f55-45af-9e88-129539a712ad?signature=AYABeK8Tk94f1rw4hkn3xVxPPhEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBzyRZMDXjBWtrjavEJd8w%2FAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDBBBaIpm9r4I0aTEBQIBEIA7R5I2OKCzS6Z4YGhsjwRPgBNvLSmHidW0DMfYQFNbwqQmtYtfgC6bjBOAGL4ctzC5NU9X2ax%2FmX5zhMoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH27JBoi863WBGDrL1467fWAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMxnMiFDcqY%2BAxEolfAgEQgDvlC%2BNCbhu%2BZF86X8D9H2LwTSC9CnLtReQ6nEle8RYEchND6Th6%2BgFcPLpAIaMu7I0nmEvIuBLVfff8tAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAel0eMV7tViWnULfMVwjsvkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyeR65Dgn3g%2FA%2FbzO0CARCAO%2Bx8Zpfaw4NAMav7vCPRUPzubx%2B64b%2F3wF8qhzD4fVfSfJN3CDPLz%2BVDoH6ZWs%2FvcGhovhwT0gqfFLnAAgAAAAAMAAAQAAAAAAAAAAAAAAAAAGHQrv9TiXVQEY%2F1mSWbSPD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKIBMTr1MnQgqS3gYZmgm%2FXf%2FEORxSxWbqCOV6CqMbUJxo0g%2F%2FauWzpDAgLy649gWwxDV7Mq16ThDauPflF3iFW178%3D&product=confluence&product=jira`
- **Open-Source Repository & `SKILL.md`:** https://github.com/Taffy92/shipgate-forge

---

## Copy-Paste Devpost Fields

### Project Name
`ShipGate`

### Tagline (max 100 chars)
`Context-aware Jira release readiness, Confluence spec drift & blocker blast-radius via Rovo & MCP.`

### Built With
`atlassian-forge`, `jira`, `confluence`, `rovo`, `atlassian-mcp`, `nodejs`, `javascript`, `forge-kvs`, `svg`, `esbuild`

### About the Project (Markdown)

```markdown
## Inspiration
Every software team knows the release-day trap: Jira tickets look "green", yet a hidden multi-hop `Blocks` chain still holds up downstream stories, a Confluence PRD was updated with a new security or compliance requirement that never became a Jira ticket, and sign-off happens informally in chat with zero audit trail. We built **ShipGate** directly on **Atlassian Forge (`nodejs24.x`)** so teams can truly *"Build with context. Ship with confidence."*—unifying live Jira execution, Confluence specifications, native **Rovo Agents**, and **Atlassian MCP** into one deterministic release-readiness gate.

## What it does
- **Deterministic Ship Confidence Score & Go/No-Go Gate (`jira:projectPage`):** Queries live Jira Cloud issues via `/rest/api/3/search/jql` and Confluence specs via CQL directly inside Atlassian Forge (zero external LLM keys required, **Runs on Atlassian** eligible). Computes a transparent 0–100 score across 4 weighted axes (**Blocker Graph Health 35%**, **Confluence Spec Alignment 30%**, **Bug & Owner Risk 20%**, **Ticket Hygiene 15%**) plus exact policy violations and a prioritized remediation playbook.
- **Cycle-Safe Transitive Blocker Blast-Radius Engine:** Builds a directed dependency graph across Jira `Blocks` / `Is Blocked By` links, computes exact downstream blast radius (`transitiveBlockedCount`), surfaces the longest critical path (e.g., `SHIP-1 → SHIP-2 → SHIP-3`), and flags circular dependencies.
- **Cross-Product Confluence Spec-to-Jira Drift Detection (`confluence:contentBylineItem` + Jira Dashboard):** Parses Confluence PRD/RFC storage HTML to extract mandatory requirements (`REQ-01`, `REQ-02`, …), matches them deterministically against Jira tickets, and catches both **`UNCOVERED_REQUIREMENT`** gaps (e.g., an untracked PCI-DSS audit clause) and **`STALE_TICKET_AFTER_SPEC_EDIT`** drift (tickets last edited before the latest Confluence revision).
- **Per-Ticket Readiness Panel (`jira:issuePanel`):** Lives inside every Jira issue—scoring acceptance-criteria hygiene, owner risk, upstream blockers, downstream impact, matched Confluence spec clauses, and offering 1-click **"Post Audit Comment"** write-back to Jira in ADF format.
- **Configurable Forge KVS Policies & SHA-256 Hash-Chained Sign-Off Ledger:** Teams customize release thresholds in `@forge/kvs` and click **Seal Release Gate** to append an immutable SHA-256 hash-chained sign-off receipt (`SG-...`) with built-in 1-byte tamper detection.
- **Native Rovo Agent (`rovo:agent` + `rovo:skill`) & Atlassian MCP (`rovo:mcp` + `SKILL.md`):**
  - **ShipGate Guardian (`rovo:agent`)** pairs a reusable **`rovo:skill`** (`skills/shipgate-release-audit/SKILL.md`) with 5 deterministic Forge actions (`audit-release-readiness`, `check-spec-drift`, `trace-blocker-blast-radius`, `seal-release-decision`, `get-release-audit-ledger`).
  - **ShipGate MCP (`rovo:mcp`)** exposes those same 5 permission-scoped tools through the **Atlassian MCP Server**, paired with an open-source root [`SKILL.md`](https://github.com/Taffy92/shipgate-forge/blob/main/SKILL.md) so Cursor, Claude Code, Antigravity, and Rovo Studio agents can verify live release readiness before merging a PR.

## How we built it
ShipGate runs 100% natively on Atlassian Forge (`nodejs24.x`) with zero external backend and zero data egress:
- **Deterministic Core Engine (`src/core/engine.js`):** Pure, unit-tested Node.js module handling ADF flattening, Confluence HTML requirement extraction, Jaccard/recall spec-to-ticket matching, cycle-safe DFS blast-radius tracing, localized Jira issue-type awareness (works on English and localized Jira sites), and SHA-256 hash-chain verification.
- **Live Atlassian Data Layer (`src/services/atlassian.js`):** Uses `@forge/api` (`asUser().requestJira` & `requestConfluence`) and `@forge/kvs`, plus a **1-Click `+ Seed Demo Release`** button so any judge on an empty Jira/Confluence site can generate a realistic 2-hop blocker chain + Confluence PRD in seconds.
- **XSS-Safe Custom UI (`ui-src/` → `static/`):** All 3 Custom UI surfaces (`jira:projectPage`, `jira:issuePanel`, `confluence:contentBylineItem`) are bundled with `esbuild` and render all Jira/Confluence text via safe DOM nodes (`textContent`) with crisp SVG radial gauges.

## Testing & Verification Instructions for Judges (60 Seconds)
1. Click our **Forge App Installation Link** above and install **ShipGate** onto your Jira + Confluence Cloud site (both products selected).
2. Open any Jira project and click **ShipGate Release Audit** in the left project sidebar (approve the one-time Forge `asUser` access prompt if shown).
3. If your project is empty, click **`+ Seed Demo Release`** once. ShipGate creates 3 realistic Jira issues linked in a 2-hop `Blocks` chain plus a matching Confluence Release PRD containing an uncovered PCI-DSS compliance requirement, then immediately runs a live audit (`NO_GO` verdict, blast radius, and spec drift matrix).
4. Enter an optional rationale and click **Seal Release Gate** to record and verify a SHA-256 hash-chained sign-off receipt.
5. Open any Jira issue to view the **ShipGate Readiness** panel (and test **Post Audit Comment**), open the seeded Confluence PRD to click **ShipGate Jira Coverage** in the byline, or invoke **ShipGate Guardian** in Rovo / **ShipGate MCP** via Atlassian MCP using [`SKILL.md`](https://github.com/Taffy92/shipgate-forge/blob/main/SKILL.md).

## Accomplishments we're proud of
- **Zero-warning Forge validation & Runs on Atlassian eligibility:** `forge lint` passes with **0 errors, 0 warnings**; deployed cleanly to production (`v2.1.0`) and automatically marked eligible for **Runs on Atlassian**.
- **True cross-product + multi-surface + Rovo + MCP unity:** One deterministic engine seamlessly powers Jira Project Pages, Jira Issue Panels, Confluence Bylines, a native Rovo Agent + Skill, and an Atlassian MCP server with **8/8 automated unit tests passing**.
```
