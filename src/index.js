import Resolver from '@forge/resolver';
import {
  analyzeSpecDrift,
  auditSingleIssue,
  computeBlockerGraph,
  evaluateReleaseReadiness,
} from './core/engine.js';
import {
  appendSealedReleaseDecision,
  fetchAccessibleProjects,
  fetchConfluencePageById,
  fetchConfluenceSpecs,
  fetchProjectIssues,
  fetchProjectVersions,
  fetchSingleIssue,
  getProjectLedger,
  getProjectPolicy,
  postIssueReadinessComment,
  saveProjectPolicy,
  seedJudgeDemoScenario,
} from './services/atlassian.js';

const resolver = new Resolver();

function extractProjectKeyFromContext(context, payload) {
  return (
    payload?.projectKey ||
    context?.extension?.project?.key ||
    context?.extension?.issue?.key?.split('-')[0] ||
    ''
  );
}

resolver.define('getDashboardData', async ({ context, payload }) => {
  const projectKey = extractProjectKeyFromContext(context, payload);
  if (!projectKey) {
    return { error: 'Could not determine Jira project key from context.' };
  }
  const releaseName = payload?.releaseName || 'Current Release';
  const specQuery = payload?.specQuery || '';

  const [issues, versions, specPages, policy, ledgerState] = await Promise.all([
    fetchProjectIssues(projectKey, releaseName),
    fetchProjectVersions(projectKey),
    fetchConfluenceSpecs(projectKey, specQuery),
    getProjectPolicy(projectKey),
    getProjectLedger(projectKey),
  ]);

  const audit = evaluateReleaseReadiness({
    projectKey,
    releaseName,
    issues,
    specPages,
    policy,
  });

  return {
    projectKey,
    versions,
    audit,
    ledger: ledgerState.ledger,
    ledgerVerification: ledgerState.verification,
  };
});

resolver.define('savePolicy', async ({ context, payload }) => {
  const projectKey = extractProjectKeyFromContext(context, payload);
  if (!projectKey) throw new Error('Missing projectKey.');
  const policy = await saveProjectPolicy(projectKey, payload?.policy || {});
  return { ok: true, policy };
});

resolver.define('sealRelease', async ({ context, payload }) => {
  const projectKey = extractProjectKeyFromContext(context, payload);
  if (!projectKey) throw new Error('Missing projectKey.');
  const releaseName = payload?.releaseName || 'Current Release';
  const rationale = payload?.rationale || '';

  const [issues, specPages, policy] = await Promise.all([
    fetchProjectIssues(projectKey, releaseName),
    fetchConfluenceSpecs(projectKey, payload?.specQuery || ''),
    getProjectPolicy(projectKey),
  ]);

  const audit = evaluateReleaseReadiness({
    projectKey,
    releaseName,
    issues,
    specPages,
    policy,
  });

  const sealed = await appendSealedReleaseDecision(projectKey, audit, rationale);
  return {
    ok: true,
    audit,
    record: sealed.record,
    ledger: sealed.ledger,
    ledgerVerification: sealed.verification,
  };
});

resolver.define('seedDemo', async ({ context, payload }) => {
  const projectKey = extractProjectKeyFromContext(context, payload);
  if (!projectKey) throw new Error('Missing projectKey.');
  const result = await seedJudgeDemoScenario(projectKey);
  return { ok: true, ...result };
});

resolver.define('getIssuePanelData', async ({ context, payload }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  if (!issueKey) {
    return { error: 'Could not determine Jira issue key from context.' };
  }
  const { issue, projectKey } = await fetchSingleIssue(issueKey);
  const [projectIssues, specPages] = await Promise.all([
    fetchProjectIssues(projectKey),
    fetchConfluenceSpecs(projectKey, ''),
  ]);
  const issueAudit = auditSingleIssue(issue, projectIssues, specPages);
  return { projectKey, issueAudit };
});

resolver.define('postIssueComment', async ({ context, payload }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  if (!issueKey) throw new Error('Missing issueKey.');
  const { issue, projectKey } = await fetchSingleIssue(issueKey);
  const [projectIssues, specPages] = await Promise.all([
    fetchProjectIssues(projectKey),
    fetchConfluenceSpecs(projectKey, ''),
  ]);
  const issueAudit = auditSingleIssue(issue, projectIssues, specPages);
  const comment = await postIssueReadinessComment(issueKey, issueAudit);
  return { ok: true, commentId: comment.id, issueAudit };
});

resolver.define('getConfluenceCoverageData', async ({ context, payload }) => {
  const pageId = payload?.pageId || context?.extension?.content?.id;
  if (!pageId) {
    return { error: 'Could not determine Confluence page ID from context.' };
  }
  const [page, projects] = await Promise.all([
    fetchConfluencePageById(pageId),
    fetchAccessibleProjects(),
  ]);

  let targetProjectKey = payload?.projectKey || '';
  if (!targetProjectKey && projects.length > 0) {
    // Auto-match project key if mentioned in page title, otherwise pick first accessible project
    const titleUpper = (page.title || '').toUpperCase();
    const matched = projects.find((p) => titleUpper.includes(p.key.toUpperCase()));
    targetProjectKey = matched ? matched.key : projects[0].key;
  }

  let issues = [];
  if (targetProjectKey) {
    try {
      issues = await fetchProjectIssues(targetProjectKey);
    } catch {
      issues = [];
    }
  }

  const drift = analyzeSpecDrift([page], issues);
  return {
    page: { id: page.id, title: page.title, updated: page.updated, versionNumber: page.versionNumber },
    projects,
    selectedProjectKey: targetProjectKey,
    drift,
  };
});

export const resolverHandler = resolver.getDefinitions();

// ---------- Rovo Agent & Atlassian MCP Action Handlers ----------

export async function auditReleaseAction(payload) {
  const projectKey = String(payload?.projectKey || '').trim().toUpperCase();
  const releaseName = String(payload?.releaseName || 'Current Release').trim();
  if (!projectKey) {
    return { error: 'projectKey is required (e.g., SHIP).' };
  }
  const [issues, specPages, policy] = await Promise.all([
    fetchProjectIssues(projectKey, releaseName),
    fetchConfluenceSpecs(projectKey),
    getProjectPolicy(projectKey),
  ]);
  const audit = evaluateReleaseReadiness({ projectKey, releaseName, issues, specPages, policy });
  return {
    projectKey: audit.projectKey,
    releaseName: audit.releaseName,
    verdict: audit.verdict,
    confidenceScore: audit.confidenceScore,
    totals: audit.totals,
    breakdown: audit.breakdown,
    policyViolations: audit.policyViolations,
    recommendedActions: audit.recommendedActions,
  };
}

export async function checkSpecDriftAction(payload) {
  const projectKey = String(payload?.projectKey || '').trim().toUpperCase();
  const specQuery = String(payload?.specQuery || '').trim();
  if (!projectKey) {
    return { error: 'projectKey is required.' };
  }
  const [issues, specPages] = await Promise.all([
    fetchProjectIssues(projectKey),
    fetchConfluenceSpecs(projectKey, specQuery),
  ]);
  const drift = analyzeSpecDrift(specPages, issues);
  return {
    projectKey,
    specCount: drift.specCount,
    totalRequirements: drift.totalRequirements,
    coveredCount: drift.coveredCount,
    uncoveredCount: drift.uncoveredCount,
    staleCount: drift.staleCount,
    coveragePct: drift.coveragePct,
    rows: drift.rows.slice(0, 20),
  };
}

export async function traceBlastRadiusAction(payload) {
  const projectKey = String(payload?.projectKey || '').trim().toUpperCase();
  const focusKey = String(payload?.issueKey || '').trim().toUpperCase();
  if (!projectKey) {
    return { error: 'projectKey is required.' };
  }
  const issues = await fetchProjectIssues(projectKey);
  const graph = computeBlockerGraph(issues);
  if (focusKey && graph.nodesByKey[focusKey]) {
    return {
      projectKey,
      focusIssue: graph.nodesByKey[focusKey],
      cycles: graph.cycles,
      activeBlockerCount: graph.activeBlockerCount,
    };
  }
  return {
    projectKey,
    totalIssues: graph.totalIssues,
    activeBlockerCount: graph.activeBlockerCount,
    cycles: graph.cycles,
    topBlockers: graph.activeBlockers.slice(0, 10),
  };
}

export async function sealReleaseAction(payload) {
  const projectKey = String(payload?.projectKey || '').trim().toUpperCase();
  const releaseName = String(payload?.releaseName || 'Current Release').trim();
  const rationale = String(payload?.rationale || '').trim();
  if (!projectKey) {
    return { error: 'projectKey is required.' };
  }
  const [issues, specPages, policy] = await Promise.all([
    fetchProjectIssues(projectKey, releaseName),
    fetchConfluenceSpecs(projectKey),
    getProjectPolicy(projectKey),
  ]);
  const audit = evaluateReleaseReadiness({ projectKey, releaseName, issues, specPages, policy });
  const sealed = await appendSealedReleaseDecision(projectKey, audit, rationale);
  return {
    receiptId: sealed.record.receiptId,
    verdict: sealed.record.verdict,
    confidenceScore: sealed.record.confidenceScore,
    recordHash: sealed.record.recordHash,
    chainValid: sealed.verification.chainValid,
    recordCount: sealed.verification.recordCount,
  };
}

export async function getLedgerAction(payload) {
  const projectKey = String(payload?.projectKey || '').trim().toUpperCase();
  if (!projectKey) {
    return { error: 'projectKey is required.' };
  }
  const state = await getProjectLedger(projectKey);
  return {
    projectKey,
    verification: state.verification,
    recentEntries: state.ledger.slice(-10).reverse(),
  };
}
