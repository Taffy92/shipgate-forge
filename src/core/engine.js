import crypto from 'node:crypto';

export const DEFAULT_POLICY = Object.freeze({
  maxOpenBlockers: 0,
  maxOpenHighBugs: 0,
  minSpecCoveragePct: 75,
  minTicketHygienePct: 70,
  blockOnStaleSpecDrift: true,
  requireAssigneeOnHighPriority: true,
});

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'have',
  'will', 'should', 'must', 'shall', 'when', 'where', 'what', 'which', 'their',
  'about', 'before', 'after', 'every', 'each', 'only', 'also', 'than', 'then',
  'been', 'being', 'were', 'they', 'them', 'there', 'here', 'such', 'more',
  'most', 'some', 'other', 'need', 'needs', 'make', 'made', 'using', 'used',
  'page', 'issue', 'ticket', 'jira', 'confluence', 'release', 'system', 'users',
  'user', 'feature', 'requirements', 'requirement', 'section', 'overview',
]);

/**
 * Recursively extracts readable plain text from Jira ADF (Atlassian Document Format)
 * or falls back cleanly when given a plain string.
 */
export function extractTextFromAdf(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) {
    return node.map(extractTextFromAdf).filter(Boolean).join('\n');
  }
  if (typeof node === 'object') {
    if (node.type === 'text' && typeof node.text === 'string') {
      return node.text;
    }
    if (node.type === 'hardBreak') return '\n';
    if (node.type === 'mention' && node.attrs?.text) return node.attrs.text;
    if (node.type === 'inlineCard' && node.attrs?.url) return node.attrs.url;
    const inner = Array.isArray(node.content)
      ? node.content.map(extractTextFromAdf).filter(Boolean).join(
          ['paragraph', 'heading', 'listItem', 'taskItem', 'tableRow'].includes(node.type) ? ' ' : '\n'
        )
      : '';
    return inner;
  }
  return '';
}

/**
 * Strips Confluence Storage XHTML / HTML into clean newline-delimited text lines.
 */
export function stripHtmlToLines(html) {
  if (!html || typeof html !== 'string') return [];
  const normalized = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:li|p|div|tr|h[1-6]|br|ac:task-body)[^>]*>/gi, '\n')
    .replace(/<\/(?:li|p|div|tr|h[1-6]|ac:task-body)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  return normalized
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 12);
}

/**
 * Tokenizes a string into meaningful lowercase domain keywords.
 */
export function tokenize(text) {
  if (!text || typeof text !== 'string') return [];
  const raw = text.toLowerCase().match(/[a-z0-9][a-z0-9_-]{2,}/g) || [];
  const seen = new Set();
  const out = [];
  for (const tok of raw) {
    if (STOPWORDS.has(tok)) continue;
    if (/^\d+$/.test(tok)) continue;
    if (!seen.has(tok)) {
      seen.add(tok);
      out.push(tok);
    }
  }
  return out;
}

/**
 * Extracts concrete, testable engineering requirements from Confluence spec pages.
 */
export function extractRequirementsFromSpec(specPage) {
  const html = specPage?.bodyHtml || specPage?.body || '';
  const lines = stripHtmlToLines(html);
  const reqRegex = /\b(must|shall|required|require|enforce|verify|encrypt|rate[\s-]?limit|audit|rollback|timeout|fallback|idempotent|oauth|webhook|p0|p1|sla|zero[\s-]?downtime|wcag|gdpr|pci|token|alert|monitor|backup)\b/i;
  const prefixRegex = /^(\[?[xX ]?\]|[-*•]|\d+[.)]|REQ[-_\s]?\d+|AC[-_\s]?\d+)/;

  const requirements = [];
  const dedupe = new Set();

  for (const line of lines) {
    if (line.length < 18 || line.length > 260) continue;
    if (/^(table of contents|author|last updated|status|owner|date)\s*:/i.test(line)) continue;
    const isStrong = reqRegex.test(line) || prefixRegex.test(line);
    if (!isStrong) continue;

    const clean = line.replace(/^(\[?[xX ]?\]\s*|[-*•]\s*|\d+[.)]\s*)/, '').trim();
    const key = clean.toLowerCase().slice(0, 80);
    if (dedupe.has(key)) continue;
    dedupe.add(key);

    const tokens = tokenize(clean);
    if (tokens.length < 2) continue;

    requirements.push({
      id: `REQ-${String(requirements.length + 1).padStart(2, '0')}`,
      text: clean,
      specId: String(specPage.id || 'unknown'),
      specTitle: specPage.title || 'Untitled Spec',
      specUrl: specPage.url || '',
      specUpdated: specPage.updated || null,
      tokens,
      isCritical: /\b(must|shall|p0|security|encrypt|auth|rollback|pci|gdpr|zero[\s-]?downtime)\b/i.test(clean),
    });

    if (requirements.length >= 25) break;
  }

  return requirements;
}

export function isDoneStatus(issue) {
  const cat = (issue?.statusCategory || '').toLowerCase();
  if (cat === 'done') return true;
  const name = (issue?.status || '').toLowerCase();
  return ['done', 'closed', 'resolved', 'released', 'shipped', 'completed'].includes(name);
}

export function isHighPriority(priorityName) {
  const p = (priorityName || '').toLowerCase();
  return ['highest', 'high', 'critical', 'blocker', 'p0', 'p1'].includes(p);
}

export function isBugType(issueTypeName) {
  const t = (issueTypeName || '').toLowerCase();
  return t.includes('bug') || t.includes('defect') || t.includes('incident');
}

/**
 * Normalizes a Jira issue payload (raw REST v3 or pre-normalized) into a clean model.
 */
export function normalizeIssue(raw) {
  if (!raw) return null;
  if (raw._normalized) return raw;

  const fields = raw.fields || raw;
  const descriptionText =
    typeof fields.description === 'string'
      ? fields.description
      : extractTextFromAdf(fields.description);

  const links = [];
  for (const link of fields.issuelinks || []) {
    const typeName = (link.type?.name || '').toLowerCase();
    const outwardLabel = (link.type?.outward || '').toLowerCase();
    const inwardLabel = (link.type?.inward || '').toLowerCase();

    if (link.outwardIssue?.key) {
      const relation =
        typeName.includes('block') || outwardLabel.includes('block')
          ? 'blocks'
          : outwardLabel || typeName || 'relates';
      links.push({ direction: 'outward', relation, targetKey: link.outwardIssue.key });
    }
    if (link.inwardIssue?.key) {
      const relation =
        typeName.includes('block') || inwardLabel.includes('blocked by')
          ? 'blocked_by'
          : inwardLabel || typeName || 'relates';
      links.push({ direction: 'inward', relation, targetKey: link.inwardIssue.key });
    }
  }

  return {
    _normalized: true,
    key: raw.key,
    id: raw.id || raw.key,
    summary: fields.summary || '(Untitled Issue)',
    descriptionText,
    status: fields.status?.name || fields.status || 'To Do',
    statusCategory: fields.status?.statusCategory?.key || fields.statusCategory || '',
    priority: fields.priority?.name || fields.priority || 'Medium',
    issueType: fields.issuetype?.name || fields.issueType || 'Task',
    assignee: fields.assignee?.displayName || (typeof fields.assignee === 'string' ? fields.assignee : null),
    labels: Array.isArray(fields.labels) ? fields.labels : [],
    fixVersions: Array.isArray(fields.fixVersions)
      ? fields.fixVersions.map((v) => (typeof v === 'string' ? v : v.name)).filter(Boolean)
      : [],
    updated: fields.updated || null,
    created: fields.created || null,
    links,
  };
}

/**
 * Builds the transitive Blocker Dependency Graph across Jira issues with cycle detection.
 */
export function computeBlockerGraph(rawIssues) {
  const issues = rawIssues.map(normalizeIssue).filter(Boolean);
  const byKey = new Map(issues.map((i) => [i.key, i]));

  // adjacency: blockerKey -> Set of issues it directly blocks
  const blocksMap = new Map();
  // reverse: issueKey -> Set of issues directly blocking it
  const blockedByMap = new Map();

  for (const issue of issues) {
    if (!blocksMap.has(issue.key)) blocksMap.set(issue.key, new Set());
    if (!blockedByMap.has(issue.key)) blockedByMap.set(issue.key, new Set());
  }

  for (const issue of issues) {
    for (const link of issue.links) {
      if (!link.targetKey) continue;
      if (link.relation === 'blocks') {
        if (!blocksMap.has(issue.key)) blocksMap.set(issue.key, new Set());
        if (!blockedByMap.has(link.targetKey)) blockedByMap.set(link.targetKey, new Set());
        blocksMap.get(issue.key).add(link.targetKey);
        blockedByMap.get(link.targetKey).add(issue.key);
      } else if (link.relation === 'blocked_by') {
        if (!blocksMap.has(link.targetKey)) blocksMap.set(link.targetKey, new Set());
        if (!blockedByMap.has(issue.key)) blockedByMap.set(issue.key, new Set());
        blocksMap.get(link.targetKey).add(issue.key);
        blockedByMap.get(issue.key).add(link.targetKey);
      }
    }
  }

  const cycles = [];
  const seenCycles = new Set();

  function traceDownstream(startKey) {
    const visited = new Set();
    let longestPath = [startKey];

    function dfs(curr, path, stack) {
      const nexts = blocksMap.get(curr) || new Set();
      for (const nxt of nexts) {
        if (stack.has(nxt)) {
          const cycleStart = path.indexOf(nxt);
          const cycleNodes = path.slice(cycleStart).concat(nxt);
          const sig = [...new Set(cycleNodes)].sort().join('->');
          if (!seenCycles.has(sig)) {
            seenCycles.add(sig);
            cycles.push(cycleNodes);
          }
          continue;
        }
        visited.add(nxt);
        const nextPath = path.concat(nxt);
        if (nextPath.length > longestPath.length) {
          longestPath = nextPath;
        }
        if (nextPath.length < 15) {
          const nextStack = new Set(stack);
          nextStack.add(nxt);
          dfs(nxt, nextPath, nextStack);
        }
      }
    }

    dfs(startKey, [startKey], new Set([startKey]));
    return {
      downstreamKeys: [...visited],
      longestChain: longestPath,
    };
  }

  const nodes = [];
  let activeBlockerCount = 0;

  for (const issue of issues) {
    const directBlocks = [...(blocksMap.get(issue.key) || [])];
    const directBlockedBy = [...(blockedByMap.get(issue.key) || [])];
    const openUpstreamBlockers = directBlockedBy.filter((k) => {
      const upstream = byKey.get(k);
      return !upstream || !isDoneStatus(upstream);
    });
    const { downstreamKeys, longestChain } = traceDownstream(issue.key);
    const isActiveBlocker = !isDoneStatus(issue) && downstreamKeys.length > 0;
    if (isActiveBlocker) activeBlockerCount += 1;

    nodes.push({
      key: issue.key,
      summary: issue.summary,
      status: issue.status,
      done: isDoneStatus(issue),
      priority: issue.priority,
      assignee: issue.assignee,
      directBlocks,
      directBlockedBy,
      openUpstreamBlockers,
      transitiveBlockedCount: downstreamKeys.length,
      downstreamKeys,
      criticalPath: longestChain,
      isActiveBlocker,
    });
  }

  const activeBlockers = nodes
    .filter((n) => n.isActiveBlocker)
    .sort((a, b) => b.transitiveBlockedCount - a.transitiveBlockedCount || a.key.localeCompare(b.key));

  return {
    totalIssues: issues.length,
    activeBlockerCount,
    activeBlockers,
    cycles,
    nodesByKey: Object.fromEntries(nodes.map((n) => [n.key, n])),
  };
}

/**
 * Checks whether a Jira issue has concrete acceptance criteria / definition of done.
 */
export function hasAcceptanceCriteria(issue) {
  const text = `${issue.summary}\n${issue.descriptionText || ''}`;
  if (/(acceptance criteria|given\s+.+\s+when\s+.+\s+then|definition of done|expected behavior|verification|test plan|\[\s*[xX ]?\s*\])/i.test(text)) {
    return true;
  }
  return (issue.descriptionText || '').trim().length >= 90;
}

/**
 * Compares Confluence spec requirements against Jira issues to detect uncovered requirements & stale tickets.
 */
export function analyzeSpecDrift(specPages, rawIssues) {
  const issues = rawIssues.map(normalizeIssue).filter(Boolean);
  const issueTokens = issues.map((issue) => ({
    issue,
    tokens: new Set(tokenize(`${issue.summary} ${issue.descriptionText} ${issue.labels.join(' ')}`)),
  }));

  const allRequirements = [];
  for (const page of specPages || []) {
    allRequirements.push(...extractRequirementsFromSpec(page));
  }

  const rows = [];
  let coveredCount = 0;
  let staleCount = 0;
  let uncoveredCount = 0;
  let openTrackedCount = 0;

  for (const req of allRequirements) {
    let bestMatch = null;
    let bestScore = 0;
    let bestShared = [];

    for (const candidate of issueTokens) {
      const shared = req.tokens.filter((t) => candidate.tokens.has(t));
      if (shared.length === 0) continue;
      // Coverage ratio weighted toward requirement token recall + exact technical overlap
      const recall = shared.length / Math.max(1, Math.min(req.tokens.length, 6));
      const score = recall + shared.length * 0.08;
      if (score > bestScore) {
        bestScore = score;
        bestShared = shared;
        bestMatch = candidate.issue;
      }
    }

    const matched = bestMatch && (bestShared.length >= 2 || bestScore >= 0.55);
    if (!matched) {
      uncoveredCount += 1;
      rows.push({
        reqId: req.id,
        requirement: req.text,
        specTitle: req.specTitle,
        specUrl: req.specUrl,
        specUpdated: req.specUpdated,
        isCritical: req.isCritical,
        status: 'UNCOVERED_REQUIREMENT',
        matchedIssueKey: null,
        matchedIssueSummary: null,
        matchedIssueStatus: null,
        matchedTokens: [],
      });
      continue;
    }

    coveredCount += 1;
    const specTs = req.specUpdated ? Date.parse(req.specUpdated) : NaN;
    const issueTs = bestMatch.updated ? Date.parse(bestMatch.updated) : NaN;
    const isStale = Number.isFinite(specTs) && Number.isFinite(issueTs) && specTs - issueTs > 60_000;
    const done = isDoneStatus(bestMatch);

    let status = 'ALIGNED_DONE';
    if (isStale) {
      status = 'STALE_TICKET_AFTER_SPEC_EDIT';
      staleCount += 1;
    } else if (!done) {
      status = 'TRACKED_IN_PROGRESS';
      openTrackedCount += 1;
    }

    rows.push({
      reqId: req.id,
      requirement: req.text,
      specTitle: req.specTitle,
      specUrl: req.specUrl,
      specUpdated: req.specUpdated,
      isCritical: req.isCritical,
      status,
      matchedIssueKey: bestMatch.key,
      matchedIssueSummary: bestMatch.summary,
      matchedIssueStatus: bestMatch.status,
      matchedIssueUpdated: bestMatch.updated,
      matchedTokens: bestShared.slice(0, 6),
    });
  }

  const total = allRequirements.length;
  const coveragePct = total === 0 ? 100 : Math.round((coveredCount / total) * 100);

  return {
    specCount: (specPages || []).length,
    totalRequirements: total,
    coveredCount,
    uncoveredCount,
    staleCount,
    openTrackedCount,
    coveragePct,
    rows,
  };
}

/**
 * Audits a single Jira issue for ticket hygiene, upstream blockers, and Confluence spec linkage.
 */
export function auditSingleIssue(rawIssue, allProjectIssues = [], specPages = [], nowMs = Date.now()) {
  const issue = normalizeIssue(rawIssue);
  if (!issue) throw new Error('Invalid issue payload');

  const pool = allProjectIssues.length > 0 ? allProjectIssues : [issue];
  const graph = computeBlockerGraph(pool);
  const node = graph.nodesByKey[issue.key] || {
    openUpstreamBlockers: [],
    transitiveBlockedCount: 0,
    downstreamKeys: [],
    criticalPath: [issue.key],
  };
  const drift = analyzeSpecDrift(specPages, [issue]);
  const matchedReqs = drift.rows.filter((r) => r.matchedIssueKey === issue.key);

  let score = 100;
  const findings = [];

  if (node.openUpstreamBlockers.length > 0 && !isDoneStatus(issue)) {
    score -= 35;
    findings.push({
      severity: 'CRITICAL',
      code: 'OPEN_UPSTREAM_BLOCKER',
      message: `Blocked by ${node.openUpstreamBlockers.length} open issue(s): ${node.openUpstreamBlockers.join(', ')}.`,
    });
  }

  if (!hasAcceptanceCriteria(issue)) {
    score -= 20;
    findings.push({
      severity: 'HIGH',
      code: 'MISSING_ACCEPTANCE_CRITERIA',
      message: 'Description lacks explicit Acceptance Criteria or verification steps.',
    });
  }

  if (!issue.assignee && !isDoneStatus(issue)) {
    score -= isHighPriority(issue.priority) ? 20 : 10;
    findings.push({
      severity: isHighPriority(issue.priority) ? 'HIGH' : 'MEDIUM',
      code: 'UNASSIGNED_ISSUE',
      message: `Unassigned ${issue.priority} priority issue.`,
    });
  }

  const staleReqs = matchedReqs.filter((r) => r.status === 'STALE_TICKET_AFTER_SPEC_EDIT');
  if (staleReqs.length > 0) {
    score -= 20;
    findings.push({
      severity: 'HIGH',
      code: 'CONFLUENCE_SPEC_DRIFT',
      message: `${staleReqs.length} linked Confluence spec requirement(s) were edited after this ticket was last updated.`,
    });
  }

  const updatedTs = issue.updated ? Date.parse(issue.updated) : NaN;
  const staleDays = Number.isFinite(updatedTs) ? Math.floor((nowMs - updatedTs) / 86_400_000) : 0;
  if (!isDoneStatus(issue) && staleDays >= 7) {
    score -= 10;
    findings.push({
      severity: 'MEDIUM',
      code: 'STALE_IN_PROGRESS',
      message: `No activity for ${staleDays} days while still "${issue.status}".`,
    });
  }

  score = Math.max(0, Math.min(100, score));
  const readinessStatus =
    node.openUpstreamBlockers.length > 0 || score < 55
      ? 'BLOCKED'
      : score < 80
        ? 'NEEDS_ATTENTION'
        : 'READY';

  return {
    issueKey: issue.key,
    summary: issue.summary,
    status: issue.status,
    priority: issue.priority,
    assignee: issue.assignee,
    score,
    readinessStatus,
    openUpstreamBlockers: node.openUpstreamBlockers,
    downstreamBlastRadius: node.transitiveBlockedCount,
    downstreamKeys: node.downstreamKeys,
    criticalPath: node.criticalPath,
    matchedSpecRequirements: matchedReqs,
    findings,
  };
}

/**
 * Evaluates full project / release readiness against deterministic engineering gate policies.
 */
export function evaluateReleaseReadiness({
  projectKey,
  releaseName = 'Current Release',
  issues = [],
  specPages = [],
  policy = DEFAULT_POLICY,
  nowMs = Date.now(),
}) {
  const effectivePolicy = { ...DEFAULT_POLICY, ...(policy || {}) };
  const normalized = issues.map(normalizeIssue).filter(Boolean);
  const scopedIssues =
    releaseName && releaseName !== 'Current Release' && releaseName !== 'All Open & Recent'
      ? normalized.filter((i) => i.fixVersions.some((v) => v.toLowerCase() === releaseName.toLowerCase()))
      : normalized;

  const activeSet = scopedIssues.length > 0 ? scopedIssues : normalized;
  const graph = computeBlockerGraph(activeSet);
  const specDrift = analyzeSpecDrift(specPages, activeSet);

  const openIssues = activeSet.filter((i) => !isDoneStatus(i));
  const doneIssues = activeSet.filter((i) => isDoneStatus(i));
  const openHighBugs = openIssues.filter((i) => isBugType(i.issueType) && isHighPriority(i.priority));
  const unassignedHigh = openIssues.filter((i) => !i.assignee && isHighPriority(i.priority));
  const missingAcIssues = openIssues.filter((i) => !hasAcceptanceCriteria(i));
  const hygienePct =
    activeSet.length === 0
      ? 100
      : Math.round(((activeSet.length - missingAcIssues.length) / activeSet.length) * 100);

  // 4 deterministic sub-scores (0-100 each)
  const blockerScore = Math.max(
    0,
    100 - graph.activeBlockerCount * 28 - graph.cycles.length * 35
  );
  const bugScore = Math.max(
    0,
    100 - openHighBugs.length * 30 - unassignedHigh.length * 15
  );
  const specScore =
    specDrift.totalRequirements === 0
      ? 85
      : Math.max(0, specDrift.coveragePct - specDrift.staleCount * 12);
  const hygieneScore = hygienePct;

  const rawWeightedScore =
    activeSet.length === 0
      ? 0
      : Math.round(
          blockerScore * 0.35 +
          specScore * 0.30 +
          bugScore * 0.20 +
          hygieneScore * 0.15
        );

  const policyViolations = [];

  if (activeSet.length === 0) {
    policyViolations.push({
      severity: 'HIGH',
      rule: 'NO_ISSUES_IN_SCOPE',
      message: `No Jira issues found for project ${projectKey} (${releaseName}).`,
      items: [],
    });
  }

  if (graph.activeBlockerCount > effectivePolicy.maxOpenBlockers) {
    policyViolations.push({
      severity: 'CRITICAL',
      rule: 'MAX_OPEN_BLOCKERS',
      message: `${graph.activeBlockerCount} active blocker(s) exceed policy max (${effectivePolicy.maxOpenBlockers}).`,
      items: graph.activeBlockers.map((b) => `${b.key} (impacts ${b.transitiveBlockedCount})`),
    });
  }

  if (graph.cycles.length > 0) {
    policyViolations.push({
      severity: 'CRITICAL',
      rule: 'CIRCULAR_DEPENDENCY',
      message: `Detected ${graph.cycles.length} circular blocker dependency cycle(s).`,
      items: graph.cycles.map((c) => c.join(' → ')),
    });
  }

  if (openHighBugs.length > effectivePolicy.maxOpenHighBugs) {
    policyViolations.push({
      severity: 'CRITICAL',
      rule: 'MAX_OPEN_HIGH_BUGS',
      message: `${openHighBugs.length} open High/Highest bug(s) exceed policy max (${effectivePolicy.maxOpenHighBugs}).`,
      items: openHighBugs.map((b) => `${b.key}: ${b.summary}`),
    });
  }

  if (specDrift.totalRequirements > 0 && specDrift.coveragePct < effectivePolicy.minSpecCoveragePct) {
    policyViolations.push({
      severity: 'HIGH',
      rule: 'MIN_SPEC_COVERAGE',
      message: `Confluence spec coverage is ${specDrift.coveragePct}% (policy minimum: ${effectivePolicy.minSpecCoveragePct}%).`,
      items: specDrift.rows
        .filter((r) => r.status === 'UNCOVERED_REQUIREMENT')
        .slice(0, 5)
        .map((r) => `${r.reqId}: ${r.requirement.slice(0, 72)}`),
    });
  }

  if (effectivePolicy.blockOnStaleSpecDrift && specDrift.staleCount > 0) {
    policyViolations.push({
      severity: 'HIGH',
      rule: 'STALE_SPEC_DRIFT',
      message: `${specDrift.staleCount} Jira ticket(s) have not been updated since their linked Confluence spec changed.`,
      items: specDrift.rows
        .filter((r) => r.status === 'STALE_TICKET_AFTER_SPEC_EDIT')
        .map((r) => `${r.matchedIssueKey} ← ${r.specTitle} (${r.reqId})`),
    });
  }

  if (effectivePolicy.requireAssigneeOnHighPriority && unassignedHigh.length > 0) {
    policyViolations.push({
      severity: 'MEDIUM',
      rule: 'UNASSIGNED_HIGH_PRIORITY',
      message: `${unassignedHigh.length} High/Highest priority open issue(s) have no owner assigned.`,
      items: unassignedHigh.map((i) => `${i.key}: ${i.summary}`),
    });
  }

  if (activeSet.length > 0 && hygienePct < effectivePolicy.minTicketHygienePct) {
    policyViolations.push({
      severity: 'MEDIUM',
      rule: 'MIN_TICKET_HYGIENE',
      message: `Acceptance-criteria hygiene is ${hygienePct}% (policy minimum: ${effectivePolicy.minTicketHygienePct}%).`,
      items: missingAcIssues.slice(0, 5).map((i) => i.key),
    });
  }

  const criticalCount = policyViolations.filter((v) => v.severity === 'CRITICAL').length;
  const highCount = policyViolations.filter((v) => v.severity === 'HIGH').length;
  const hasCritical = criticalCount > 0;
  const hasHigh = highCount > 0;

  // Apply deterministic violation penalties so visual confidence gauge stays aligned with verdict
  let confidenceScore =
    activeSet.length === 0
      ? 0
      : Math.max(0, Math.min(100, rawWeightedScore - criticalCount * 10 - highCount * 5));

  let verdict = 'GO';
  if (activeSet.length === 0 || hasCritical || confidenceScore < 60) {
    verdict = 'NO_GO';
    if (activeSet.length > 0 && confidenceScore >= 60) confidenceScore = 55;
  } else if (hasHigh || policyViolations.length > 0 || confidenceScore < 85) {
    verdict = 'CONDITIONAL_GO';
    if (confidenceScore >= 85) confidenceScore = 82;
  }

  const recommendedActions = [];
  if (graph.activeBlockers.length > 0) {
    const top = graph.activeBlockers[0];
    recommendedActions.push(
      `Resolve top blocker ${top.key} first — unblocks ${top.transitiveBlockedCount} downstream issue(s) along ${top.criticalPath.join(' → ')}.`
    );
  }
  if (openHighBugs.length > 0) {
    recommendedActions.push(
      `Triage and close ${openHighBugs.length} open High/Highest bug(s): ${openHighBugs.map((b) => b.key).join(', ')}.`
    );
  }
  if (specDrift.uncoveredCount > 0) {
    recommendedActions.push(
      `Create Jira tickets for ${specDrift.uncoveredCount} uncovered Confluence spec requirement(s) before feature freeze.`
    );
  }
  if (specDrift.staleCount > 0) {
    recommendedActions.push(
      `Re-verify ${specDrift.staleCount} stale Jira issue(s) modified prior to the latest Confluence spec update.`
    );
  }
  if (unassignedHigh.length > 0) {
    recommendedActions.push(
      `Assign engineering owners to ${unassignedHigh.map((i) => i.key).join(', ')}.`
    );
  }
  if (recommendedActions.length === 0 && activeSet.length > 0) {
    recommendedActions.push('All deterministic release gates pass. Ready to seal sign-off and ship.');
  }

  return {
    projectKey,
    releaseName,
    evaluatedAt: new Date(nowMs).toISOString(),
    verdict,
    confidenceScore,
    totals: {
      totalIssues: activeSet.length,
      doneIssues: doneIssues.length,
      openIssues: openIssues.length,
      activeBlockers: graph.activeBlockerCount,
      openHighBugs: openHighBugs.length,
      unassignedHigh: unassignedHigh.length,
      specPagesScanned: specDrift.specCount,
      specRequirements: specDrift.totalRequirements,
      specCoveragePct: specDrift.coveragePct,
      staleSpecDrift: specDrift.staleCount,
    },
    breakdown: {
      blockers: blockerScore,
      specAlignment: specScore,
      bugRisk: bugScore,
      ticketHygiene: hygieneScore,
    },
    policy: effectivePolicy,
    policyViolations,
    recommendedActions,
    blockerGraph: graph,
    specDrift,
  };
}

/**
 * Computes canonical SHA-256 hex digest of an object with deterministically sorted keys.
 */
export function canonicalSha256(obj) {
  const canonical = JSON.stringify(obj, Object.keys(obj).sort());
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Appends a tamper-evident SHA-256 hash-chained Release Sign-Off record to the ledger.
 */
export function createSealedDecision({
  existingLedger = [],
  audit,
  sealedBy = 'Unknown User',
  rationale = '',
  sealedAt = new Date().toISOString(),
}) {
  const prev = existingLedger.length > 0 ? existingLedger[existingLedger.length - 1] : null;
  const seq = prev ? prev.seq + 1 : 1;
  const prevHash = prev ? prev.recordHash : 'GENESIS';

  const payload = {
    seq,
    prevHash,
    projectKey: audit.projectKey,
    releaseName: audit.releaseName,
    verdict: audit.verdict,
    confidenceScore: audit.confidenceScore,
    openBlockers: audit.totals.activeBlockers,
    openHighBugs: audit.totals.openHighBugs,
    specCoveragePct: audit.totals.specCoveragePct,
    staleSpecDrift: audit.totals.staleSpecDrift,
    violationCount: audit.policyViolations.length,
    sealedBy,
    rationale: (rationale || '').trim().slice(0, 400),
    sealedAt,
  };

  const recordHash = canonicalSha256(payload);
  return {
    ...payload,
    receiptId: `SG-${recordHash.slice(0, 10).toUpperCase()}`,
    recordHash,
  };
}

/**
 * Cryptographically verifies an entire SHA-256 release sign-off ledger chain.
 */
export function verifyLedgerChain(ledger = []) {
  const errors = [];
  let expectedPrev = 'GENESIS';

  for (let i = 0; i < ledger.length; i++) {
    const rec = ledger[i];
    if (rec.seq !== i + 1) {
      errors.push(`Entry #${i + 1}: sequence mismatch (got ${rec.seq}).`);
    }
    if (rec.prevHash !== expectedPrev) {
      errors.push(`Entry #${i + 1} (${rec.receiptId}): prevHash broken.`);
    }
    const { receiptId, recordHash, ...payload } = rec;
    const recomputed = canonicalSha256(payload);
    if (recomputed !== recordHash) {
      errors.push(`Entry #${i + 1} (${receiptId}): SHA-256 tamper detected!`);
    }
    expectedPrev = recordHash;
  }

  return {
    chainValid: errors.length === 0,
    recordCount: ledger.length,
    latestHash: ledger.length > 0 ? ledger[ledger.length - 1].recordHash : null,
    errors,
  };
}
