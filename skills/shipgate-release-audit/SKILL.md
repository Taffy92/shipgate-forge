---
name: shipgate-release-audit
description: Run deterministic Jira release readiness audits, Confluence spec-to-ticket drift detection, transitive blocker blast-radius tracing, and SHA-256 sealed release sign-offs via ShipGate MCP tools.
---

# ShipGate Release Audit Skill

Use this skill whenever an engineer, release manager, or coding agent asks whether a Jira project, sprint, or release version is safe to ship, whether Confluence specs have drifted from Jira execution, or what downstream work is impacted by a blocker.

## Standard Pre-Release Verification Procedure

1. **Compute Release Readiness**
   - Call `audit-release-readiness` with `projectKey` (and optional `releaseName`).
   - Inspect `confidenceScore` (0–100), `verdict` (`GO`, `CONDITIONAL_GO`, `NO_GO`), `policyViolations`, and `breakdown`.
2. **Detect Confluence Spec-to-Jira Drift**
   - Call `check-spec-drift` with `projectKey` (and optional `specQuery`).
   - Highlight every `UNCOVERED_REQUIREMENT` (requirement in Confluence with no matching Jira ticket) and every `STALE_TICKET_AFTER_SPEC_EDIT` (Jira ticket last modified before the Confluence PRD was revised).
3. **Quantify Blocker Blast Radius**
   - Call `trace-blocker-blast-radius` with `projectKey` (and optional `issueKey`).
   - Report the highest-leverage blockers sorted by `transitiveBlockedCount`, critical path length, and any circular dependency cycles.
4. **Verify or Seal Audit Trail**
   - Call `get-release-audit-ledger` to inspect prior sign-offs and confirm `chainValid: true`.
   - Only call `seal-release-decision` when the user explicitly asks to record a formal release gate sign-off.

## Guardrails

- Never fabricate Jira issue keys, confidence scores, or Confluence page links.
- Always distinguish deterministic facts returned by ShipGate tools from engineering recommendations.
- If `verdict` is `NO_GO`, clearly list every blocking policy violation first before proposing mitigation steps.
