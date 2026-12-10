import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import {
  DEFAULT_POLICY,
  normalizeIssue,
  createSealedDecision,
  verifyLedgerChain,
} from '../core/engine.js';

const POLICY_KEY_PREFIX = 'shipgate:policy:';
const LEDGER_KEY_PREFIX = 'shipgate:ledger:';

function safeKeyPart(key) {
  return String(key || 'DEFAULT').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_').slice(0, 40);
}

/**
 * Fetches Jira issues for a project (and optional fixVersion) using the non-deprecated
 * /rest/api/3/search/jql endpoint.
 */
export async function fetchProjectIssues(projectKey, releaseName = '') {
  const safeProj = String(projectKey || '').trim().replace(/[^A-Za-z0-9_]/g, '');
  if (!safeProj) throw new Error('Valid Jira projectKey is required.');

  let jql = `project = "${safeProj}" ORDER BY priority DESC, updated DESC`;
  if (releaseName && releaseName !== 'Current Release' && releaseName !== 'All Open & Recent') {
    const cleanRel = String(releaseName).replace(/["\\]/g, '').trim();
    if (cleanRel) {
      jql = `project = "${safeProj}" AND fixVersion = "${cleanRel}" ORDER BY priority DESC, updated DESC`;
    }
  }

  const fields = 'summary,description,status,priority,assignee,issuetype,issuelinks,fixVersions,labels,updated,created';
  const res = await api
    .asUser()
    .requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&maxResults=100&fields=${fields}`,
      { headers: { Accept: 'application/json' } }
    );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Jira JQL search failed (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = await res.json();
  return (data.issues || []).map(normalizeIssue).filter(Boolean);
}

/**
 * Fetches available release versions (fixVersions) for a Jira project.
 */
export async function fetchProjectVersions(projectKey) {
  const safeProj = String(projectKey || '').trim().replace(/[^A-Za-z0-9_]/g, '');
  if (!safeProj) return [];
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/project/${safeProj}/versions`, {
      headers: { Accept: 'application/json' },
    });
  if (!res.ok) return [];
  const list = await res.json();
  return Array.isArray(list) ? list.map((v) => ({ id: v.id, name: v.name, released: !!v.released })) : [];
}

/**
 * Fetches a single Jira issue by key.
 */
export async function fetchSingleIssue(issueKey) {
  const cleanKey = String(issueKey || '').trim().replace(/[^A-Za-z0-9-]/g, '');
  if (!cleanKey) throw new Error('Valid issueKey is required.');
  const fields = 'summary,description,status,priority,assignee,issuetype,issuelinks,fixVersions,labels,updated,created,project';
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${cleanKey}?fields=${fields}`, {
      headers: { Accept: 'application/json' },
    });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Jira issue lookup failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const raw = await res.json();
  return {
    issue: normalizeIssue(raw),
    projectKey: raw.fields?.project?.key || cleanKey.split('-')[0],
  };
}

/**
 * Fetches current user display name for audit sign-off attribution.
 */
export async function fetchCurrentUserDisplayName() {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/myself`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const me = await res.json();
      return me.displayName || me.emailAddress || 'Atlassian User';
    }
  } catch {
    // Fallback if invoked from Confluence-only context
  }
  try {
    const res = await api.asUser().requestConfluence(route`/wiki/rest/api/user/current`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const me = await res.json();
      return me.displayName || me.publicName || 'Atlassian User';
    }
  } catch {
    // ignore
  }
  return 'Atlassian User';
}

/**
 * Searches Confluence pages relevant to a Jira project or spec query and loads their storage bodies.
 */
export async function fetchConfluenceSpecs(projectKey = '', specQuery = '') {
  const safeQuery = String(specQuery || '')
    .replace(/["\\]/g, ' ')
    .trim();
  const safeProj = String(projectKey || '').replace(/[^A-Za-z0-9_-]/g, '').trim();

  const cqlCandidates = [];
  if (safeQuery) {
    cqlCandidates.push(`type = page AND (title ~ "${safeQuery}" OR text ~ "${safeQuery}") ORDER BY lastmodified DESC`);
  }
  if (safeProj) {
    cqlCandidates.push(
      `type = page AND (title ~ "${safeProj}" OR text ~ "${safeProj}" OR title ~ "PRD" OR title ~ "Spec" OR title ~ "Release" OR title ~ "RFC") ORDER BY lastmodified DESC`
    );
  }
  cqlCandidates.push('type = page ORDER BY lastmodified DESC');

  let matchedResults = [];
  for (const cql of cqlCandidates) {
    try {
      const res = await api
        .asUser()
        .requestConfluence(
          route`/wiki/rest/api/content/search?cql=${cql}&limit=6&expand=body.storage,version,space`,
          { headers: { Accept: 'application/json' } }
        );
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data.results) && data.results.length > 0) {
        matchedResults = data.results;
        break;
      }
    } catch {
      continue;
    }
  }

  return matchedResults.map((page) => ({
    id: String(page.id),
    title: page.title || 'Untitled Page',
    spaceKey: page.space?.key || '',
    updated: page.version?.when || null,
    versionNumber: page.version?.number || 1,
    url: page._links?.webui ? `/wiki${page._links.webui}` : '',
    bodyHtml: page.body?.storage?.value || '',
  }));
}

/**
 * Fetches a single Confluence page by ID with storage body and version metadata.
 */
export async function fetchConfluencePageById(pageId) {
  const cleanId = String(pageId || '').replace(/[^0-9]/g, '');
  if (!cleanId) throw new Error('Valid Confluence pageId is required.');

  const res = await api
    .asUser()
    .requestConfluence(
      route`/wiki/api/v2/pages/${cleanId}?body-format=storage`,
      { headers: { Accept: 'application/json' } }
    );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Confluence page fetch failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const page = await res.json();
  return {
    id: String(page.id),
    title: page.title || 'Untitled Page',
    spaceId: String(page.spaceId || ''),
    updated: page.version?.createdAt || null,
    versionNumber: page.version?.number || 1,
    url: page._links?.webui ? `/wiki${page._links.webui}` : '',
    bodyHtml: page.body?.storage?.value || '',
  };
}

/**
 * Lists Jira projects visible to the current user (used by Confluence Byline to map specs to Jira).
 */
export async function fetchAccessibleProjects() {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/project/search?maxResults=25`, {
      headers: { Accept: 'application/json' },
    });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.values || []).map((p) => ({ key: p.key, name: p.name }));
}

/**
 * Posts a structured ShipGate audit summary comment onto a Jira issue (ADF format).
 */
export async function postIssueReadinessComment(issueKey, auditResult) {
  const cleanKey = String(issueKey || '').trim().replace(/[^A-Za-z0-9-]/g, '');
  if (!cleanKey) throw new Error('Valid issueKey is required.');

  const lines = [
    `ShipGate Readiness Audit — Score: ${auditResult.score}/100 (${auditResult.readinessStatus})`,
    `Open Upstream Blockers: ${auditResult.openUpstreamBlockers.length > 0 ? auditResult.openUpstreamBlockers.join(', ') : 'None'}`,
    `Downstream Blast Radius: ${auditResult.downstreamBlastRadius} issue(s)`,
  ];
  if (auditResult.findings.length > 0) {
    lines.push('Findings:');
    for (const f of auditResult.findings) {
      lines.push(`- [${f.severity}] ${f.message}`);
    }
  } else {
    lines.push('All ticket hygiene and blocker checks passed.');
  }

  const body = {
    body: {
      type: 'doc',
      version: 1,
      content: lines.map((text) => ({
        type: 'paragraph',
        content: [{ type: 'text', text }],
      })),
    },
  };

  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${cleanKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to post Jira comment (${res.status}): ${errText.slice(0, 200)}`);
  }
  return res.json();
}

/**
 * Persists and retrieves Release Gate Policy per Jira project via Forge KVS.
 */
export async function getProjectPolicy(projectKey) {
  const saved = await kvs.get(`${POLICY_KEY_PREFIX}${safeKeyPart(projectKey)}`);
  return { ...DEFAULT_POLICY, ...(saved || {}) };
}

export async function saveProjectPolicy(projectKey, policyPatch) {
  const current = await getProjectPolicy(projectKey);
  const next = {
    ...current,
    maxOpenBlockers: Math.max(0, Math.min(20, Number(policyPatch?.maxOpenBlockers ?? current.maxOpenBlockers))),
    maxOpenHighBugs: Math.max(0, Math.min(20, Number(policyPatch?.maxOpenHighBugs ?? current.maxOpenHighBugs))),
    minSpecCoveragePct: Math.max(0, Math.min(100, Number(policyPatch?.minSpecCoveragePct ?? current.minSpecCoveragePct))),
    minTicketHygienePct: Math.max(0, Math.min(100, Number(policyPatch?.minTicketHygienePct ?? current.minTicketHygienePct))),
    blockOnStaleSpecDrift: Boolean(policyPatch?.blockOnStaleSpecDrift ?? current.blockOnStaleSpecDrift),
    requireAssigneeOnHighPriority: Boolean(policyPatch?.requireAssigneeOnHighPriority ?? current.requireAssigneeOnHighPriority),
  };
  await kvs.set(`${POLICY_KEY_PREFIX}${safeKeyPart(projectKey)}`, next);
  return next;
}

/**
 * Reads, appends, and verifies the SHA-256 hash-chained release sign-off ledger in Forge KVS.
 */
export async function getProjectLedger(projectKey) {
  const ledger = (await kvs.get(`${LEDGER_KEY_PREFIX}${safeKeyPart(projectKey)}`)) || [];
  const verification = verifyLedgerChain(ledger);
  return { ledger, verification };
}

export async function appendSealedReleaseDecision(projectKey, audit, rationale = '') {
  const key = `${LEDGER_KEY_PREFIX}${safeKeyPart(projectKey)}`;
  const existing = (await kvs.get(key)) || [];
  const sealedBy = await fetchCurrentUserDisplayName();
  const record = createSealedDecision({
    existingLedger: existing,
    audit,
    sealedBy,
    rationale,
  });
  const updated = [...existing, record];
  await kvs.set(key, updated);
  return {
    record,
    ledger: updated,
    verification: verifyLedgerChain(updated),
  };
}

/**
 * Seeds a realistic, self-contained demo release scenario (4 Jira issues + Blocks links + Confluence PRD)
 * so judges on an empty Jira site can experience live audits, blast radius, and spec drift in 1 click.
 */
export async function seedJudgeDemoScenario(projectKey) {
  const safeProj = String(projectKey || '').trim().replace(/[^A-Za-z0-9_]/g, '');
  if (!safeProj) throw new Error('Valid projectKey is required.');

  // Discover available issue types in the project
  const metaRes = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/createmeta/${safeProj}/issuetypes`, {
      headers: { Accept: 'application/json' },
    });
  let taskTypeId = null;
  let bugTypeId = null;
  if (metaRes.ok) {
    const meta = await metaRes.json();
    const types = meta.issueTypes || meta.values || [];
    const standardTypes = types.filter((t) => !t.subtask && (t.hierarchyLevel === undefined || t.hierarchyLevel === 0));
    const pool = standardTypes.length > 0 ? standardTypes : types.filter((t) => !t.subtask);
    const taskType = pool.find((t) => /task|story|任务|故事/i.test(t.name)) || pool[0];
    const bugType = pool.find((t) => /bug|defect|缺陷/i.test(t.name)) || taskType;
    taskTypeId = taskType?.id;
    bugTypeId = bugType?.id;
  }

  async function createIssue(summary, descriptionText, typeId, priorityName) {
    const fields = {
      project: { key: safeProj },
      summary,
      issuetype: typeId ? { id: String(typeId) } : { name: 'Task' },
      description: {
        type: 'doc',
        version: 1,
        content: [{ type: 'paragraph', content: [{ type: 'text', text: descriptionText }] }],
      },
      labels: ['shipgate-demo', 'v2.4'],
    };
    if (priorityName) {
      fields.priority = { name: priorityName };
    }
    const r = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });
    if (!r.ok) {
      // Retry without priority field in case project screen hides priority
      delete fields.priority;
      const retry = await api.asUser().requestJira(route`/rest/api/3/issue`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      });
      if (!retry.ok) {
        const txt = await retry.text();
        throw new Error(`Demo issue create failed (${retry.status}): ${txt.slice(0, 180)}`);
      }
      return retry.json();
    }
    return r.json();
  }

  const blocker = await createIssue(
    'Implement webhook signature replay protection and idempotency keys',
    'Acceptance Criteria:\n- Verify HMAC-SHA256 webhook signatures with 5-minute timestamp window.\n- Reject duplicate idempotency keys with HTTP 409.\n- Automated regression suite passing.',
    bugTypeId || taskTypeId,
    'Highest'
  );
  const checkout = await createIssue(
    'Checkout v2.4 multi-currency settlement and tax rounding engine',
    'Acceptance Criteria:\n- Support USD, EUR, GBP, JPY zero-decimal rounding.\n- Log settlement ledger diffs before payout.',
    taskTypeId,
    'High'
  );
  const telemetry = await createIssue(
    'Add checkout latency SLO alerting and automated rollback trigger',
    'Draft ticket created early. Needs details.',
    taskTypeId,
    'High'
  );

  // Link blocker -> blocks -> checkout -> blocks -> telemetry (creates 2-hop transitive blast radius!)
  async function linkBlocks(outKey, inKey) {
    await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: { name: 'Blocks' },
        inwardIssue: { key: outKey },
        outwardIssue: { key: inKey },
      }),
    });
  }
  try {
    await linkBlocks(blocker.key, checkout.key);
    await linkBlocks(checkout.key, telemetry.key);
  } catch {
    // Non-fatal if site uses custom link type names
  }

  // Also create a matching Confluence PRD page with 1 intentionally UNCOVERED requirement (PCI audit export)
  let confluencePageTitle = null;
  try {
    const spRes = await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=5`, {
      headers: { Accept: 'application/json' },
    });
    if (spRes.ok) {
      const spData = await spRes.json();
      const space = (spData.results || [])[0];
      if (space?.id) {
        const title = `${safeProj} Checkout v2.4 Release PRD & Security Requirements`;
        const storageValue = [
          '<h2>Release Scope &amp; Mandatory Requirements</h2>',
          '<ul>',
          '<li><strong>REQ-01 (Security):</strong> Webhook signature replay protection MUST enforce HMAC-SHA256 verification and idempotency keys.</li>',
          '<li><strong>REQ-02 (Billing):</strong> Multi-currency settlement MUST support USD, EUR, GBP, and JPY tax rounding verification.</li>',
          '<li><strong>REQ-03 (Reliability):</strong> Checkout latency SLO alerting MUST trigger automated rollback on p99 degradation.</li>',
          '<li><strong>REQ-04 (Compliance - Uncovered Gap):</strong> PCI-DSS encrypted audit log archival MUST export signed JSON snapshots to cold storage before launch.</li>',
          '</ul>',
        ].join('');
        const pgRes = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            spaceId: String(space.id),
            status: 'current',
            title,
            body: { representation: 'storage', value: storageValue },
          }),
        });
        if (pgRes.ok) {
          confluencePageTitle = title;
        }
      }
    }
  } catch {
    // Confluence seeding is optional if user has Jira-only site
  }

  return {
    createdIssues: [blocker.key, checkout.key, telemetry.key],
    confluencePageTitle,
  };
}
