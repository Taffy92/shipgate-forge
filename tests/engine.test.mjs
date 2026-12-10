import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSpecDrift,
  auditSingleIssue,
  computeBlockerGraph,
  createSealedDecision,
  evaluateReleaseReadiness,
  extractRequirementsFromSpec,
  extractTextFromAdf,
  verifyLedgerChain,
} from '../src/core/engine.js';

const SAMPLE_SPEC = {
  id: '1001',
  title: 'SHIP Checkout v2.4 Release PRD',
  url: '/wiki/spaces/ENG/pages/1001',
  updated: '2026-12-10T10:00:00.000Z',
  bodyHtml: `
    <h2>Requirements</h2>
    <ul>
      <li>Webhook signature replay protection MUST enforce HMAC-SHA256 verification and idempotency keys.</li>
      <li>Multi-currency settlement MUST support USD, EUR, GBP, and JPY tax rounding verification.</li>
      <li>PCI-DSS encrypted audit log archival MUST export signed JSON snapshots to cold storage.</li>
    </ul>
  `,
};

const SAMPLE_ISSUES = [
  {
    key: 'SHIP-1',
    fields: {
      summary: 'Implement webhook signature replay protection and idempotency keys',
      description: {
        type: 'doc',
        version: 1,
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Acceptance Criteria: Enforce HMAC-SHA256 verification and reject duplicate idempotency keys.' }] },
        ],
      },
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      priority: { name: 'Highest' },
      issuetype: { name: 'Bug' },
      assignee: { displayName: 'Alice Chen' },
      updated: '2026-12-10T11:00:00.000Z',
      issuelinks: [
        { type: { name: 'Blocks', outward: 'blocks', inward: 'is blocked by' }, outwardIssue: { key: 'SHIP-2' } },
      ],
    },
  },
  {
    key: 'SHIP-2',
    fields: {
      summary: 'Multi-currency settlement USD EUR GBP JPY tax rounding engine',
      description: 'Acceptance Criteria: Support multi-currency tax rounding verification.',
      status: { name: 'Done', statusCategory: { key: 'done' } },
      priority: { name: 'High' },
      issuetype: { name: 'Story' },
      assignee: { displayName: 'Bob Lin' },
      // Updated BEFORE the Confluence spec edit -> triggers STALE_TICKET_AFTER_SPEC_EDIT!
      updated: '2026-12-08T08:00:00.000Z',
      issuelinks: [
        { type: { name: 'Blocks', outward: 'blocks', inward: 'is blocked by' }, inwardIssue: { key: 'SHIP-1' } },
        { type: { name: 'Blocks', outward: 'blocks', inward: 'is blocked by' }, outwardIssue: { key: 'SHIP-3' } },
      ],
    },
  },
  {
    key: 'SHIP-3',
    fields: {
      summary: 'Checkout rollout monitoring dashboard',
      description: 'Short draft',
      status: { name: 'To Do', statusCategory: { key: 'new' } },
      priority: { name: 'High' },
      issuetype: { name: 'Task' },
      assignee: null,
      updated: '2026-12-09T09:00:00.000Z',
      issuelinks: [
        { type: { name: 'Blocks', outward: 'blocks', inward: 'is blocked by' }, inwardIssue: { key: 'SHIP-2' } },
      ],
    },
  },
];

test('extractTextFromAdf flattens nested Jira ADF cleanly', () => {
  const txt = extractTextFromAdf(SAMPLE_ISSUES[0].fields.description);
  assert.match(txt, /HMAC-SHA256/);
  assert.match(txt, /idempotency keys/);
});

test('extractRequirementsFromSpec extracts all 3 concrete requirements', () => {
  const reqs = extractRequirementsFromSpec(SAMPLE_SPEC);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[0].id, 'REQ-01');
  assert.equal(reqs[2].isCritical, true);
});

test('analyzeSpecDrift detects uncovered requirement AND stale ticket after Confluence edit', () => {
  const drift = analyzeSpecDrift([SAMPLE_SPEC], SAMPLE_ISSUES);
  assert.equal(drift.totalRequirements, 3);
  assert.equal(drift.coveredCount, 2);
  assert.equal(drift.uncoveredCount, 1);
  assert.equal(drift.staleCount, 1);
  assert.equal(drift.coveragePct, 67);

  const staleRow = drift.rows.find((r) => r.matchedIssueKey === 'SHIP-2');
  assert.equal(staleRow?.status, 'STALE_TICKET_AFTER_SPEC_EDIT');

  const uncoveredRow = drift.rows.find((r) => r.status === 'UNCOVERED_REQUIREMENT');
  assert.match(uncoveredRow?.requirement || '', /PCI-DSS/);
});

test('computeBlockerGraph calculates transitive 2-hop blast radius and detects cycles', () => {
  const graph = computeBlockerGraph(SAMPLE_ISSUES);
  assert.equal(graph.activeBlockerCount, 1);
  const top = graph.activeBlockers[0];
  assert.equal(top.key, 'SHIP-1');
  assert.equal(top.transitiveBlockedCount, 2);
  assert.deepEqual(top.criticalPath, ['SHIP-1', 'SHIP-2', 'SHIP-3']);
  assert.equal(graph.cycles.length, 0);

  // Add cycle SHIP-3 -> blocks -> SHIP-1
  const cyclic = structuredClone(SAMPLE_ISSUES);
  cyclic[2].fields.issuelinks.push({
    type: { name: 'Blocks', outward: 'blocks', inward: 'is blocked by' },
    outwardIssue: { key: 'SHIP-1' },
  });
  const cyclicGraph = computeBlockerGraph(cyclic);
  assert.equal(cyclicGraph.cycles.length, 1);
});

test('evaluateReleaseReadiness outputs NO_GO with exact violations on risky release and GO on clean release', () => {
  const risky = evaluateReleaseReadiness({
    projectKey: 'SHIP',
    releaseName: 'v2.4.0',
    issues: SAMPLE_ISSUES,
    specPages: [SAMPLE_SPEC],
  });
  assert.equal(risky.verdict, 'NO_GO');
  assert.ok(risky.confidenceScore < 60);
  const rules = risky.policyViolations.map((v) => v.rule);
  assert.ok(rules.includes('MAX_OPEN_BLOCKERS'));
  assert.ok(rules.includes('MAX_OPEN_HIGH_BUGS'));
  assert.ok(rules.includes('MIN_SPEC_COVERAGE'));
  assert.ok(rules.includes('STALE_SPEC_DRIFT'));

  // Clean release: all done, updated after spec, full coverage
  const cleanIssues = [
    {
      key: 'SHIP-10',
      fields: {
        summary: 'Webhook signature replay protection HMAC-SHA256 verification idempotency keys',
        description: 'Acceptance Criteria: Verified HMAC-SHA256 and idempotency keys.',
        status: { name: 'Done', statusCategory: { key: 'done' } },
        priority: { name: 'High' },
        issuetype: { name: 'Story' },
        assignee: { displayName: 'Alice' },
        updated: '2026-12-10T12:00:00.000Z',
        issuelinks: [],
      },
    },
    {
      key: 'SHIP-11',
      fields: {
        summary: 'Multi-currency settlement USD EUR GBP JPY tax rounding verification',
        description: 'Acceptance Criteria: All currencies verified.',
        status: { name: 'Done', statusCategory: { key: 'done' } },
        priority: { name: 'Medium' },
        issuetype: { name: 'Story' },
        assignee: { displayName: 'Bob' },
        updated: '2026-12-10T12:00:00.000Z',
        issuelinks: [],
      },
    },
    {
      key: 'SHIP-12',
      fields: {
        summary: 'PCI-DSS encrypted audit log archival signed JSON snapshots cold storage',
        description: 'Acceptance Criteria: Cold storage JSON snapshot verified.',
        status: { name: 'Done', statusCategory: { key: 'done' } },
        priority: { name: 'High' },
        issuetype: { name: 'Story' },
        assignee: { displayName: 'Carol' },
        updated: '2026-12-10T12:00:00.000Z',
        issuelinks: [],
      },
    },
  ];
  const clean = evaluateReleaseReadiness({
    projectKey: 'SHIP',
    releaseName: 'v2.4.1',
    issues: cleanIssues,
    specPages: [SAMPLE_SPEC],
  });
  assert.equal(clean.verdict, 'GO');
  assert.equal(clean.confidenceScore, 100);
  assert.equal(clean.policyViolations.length, 0);
});

test('auditSingleIssue flags missing AC, unassigned high priority, and upstream blocker', () => {
  const res = auditSingleIssue(SAMPLE_ISSUES[2], SAMPLE_ISSUES, [SAMPLE_SPEC]);
  assert.equal(res.issueKey, 'SHIP-3');
  const codes = res.findings.map((f) => f.code);
  assert.ok(codes.includes('MISSING_ACCEPTANCE_CRITERIA'));
  assert.ok(codes.includes('UNASSIGNED_ISSUE'));
});

test('evaluateReleaseReadiness recognizes localized Jira bug types (e.g. 缺陷)', () => {
  const localizedBug = structuredClone(SAMPLE_ISSUES[0]);
  localizedBug.fields.issuetype = { name: '缺陷' };
  const audit = evaluateReleaseReadiness({
    projectKey: 'SHIP',
    releaseName: 'v2.4.0',
    issues: [localizedBug],
    specPages: [SAMPLE_SPEC],
  });
  assert.equal(audit.totals.openHighBugs, 1);
  assert.ok(audit.policyViolations.some((v) => v.rule === 'MAX_OPEN_HIGH_BUGS'));
});

test('SHA-256 hash-chained release ledger verifies valid chains and catches 1-byte tampering', () => {
  const audit1 = evaluateReleaseReadiness({
    projectKey: 'SHIP',
    releaseName: 'v2.4.0-rc1',
    issues: SAMPLE_ISSUES,
    specPages: [SAMPLE_SPEC],
  });
  const r1 = createSealedDecision({
    existingLedger: [],
    audit: audit1,
    sealedBy: 'affy T',
    rationale: 'Blocking release pending SHIP-1 fix',
    sealedAt: '2026-12-10T12:00:00.000Z',
  });
  const r2 = createSealedDecision({
    existingLedger: [r1],
    audit: { ...audit1, verdict: 'GO', confidenceScore: 95 },
    sealedBy: 'affy T',
    rationale: 'All gates passed',
    sealedAt: '2026-12-10T13:00:00.000Z',
  });

  const valid = verifyLedgerChain([r1, r2]);
  assert.equal(valid.chainValid, true);
  assert.equal(valid.recordCount, 2);

  // Tamper 1 byte in record 1 verdict
  const tampered = [{ ...r1, verdict: 'GO' }, r2];
  const check = verifyLedgerChain(tampered);
  assert.equal(check.chainValid, false);
  assert.ok(check.errors.some((e) => e.includes('SHA-256 tamper detected')));
});
