import { invoke } from '@forge/bridge';
import { buildGaugeSvg, el, scoreColor, verdictClass } from './dom.js';

const root = document.getElementById('root');
const state = {
  loading: true,
  busy: false,
  banner: null,
  bannerType: 'info',
  releaseName: 'Current Release',
  specQuery: '',
  rationale: '',
  data: null,
};

function setBanner(msg, type = 'info') {
  state.banner = msg;
  state.bannerType = type;
  render();
}

async function loadDashboard() {
  state.loading = true;
  render();
  try {
    const res = await invoke('getDashboardData', {
      releaseName: state.releaseName,
      specQuery: state.specQuery,
    });
    if (res?.error) {
      setBanner(res.error, 'err');
      state.data = null;
    } else {
      state.data = res;
    }
  } catch (err) {
    setBanner(`Failed to load ShipGate audit: ${err.message || err}`, 'err');
  } finally {
    state.loading = false;
    render();
  }
}

async function handleSeedDemo() {
  state.busy = true;
  setBanner('Seeding realistic Jira blocker chain + Confluence Release PRD...', 'info');
  try {
    const res = await invoke('seedDemo', {});
    setBanner(
      `Seeded ${res.createdIssues.join(', ')}${res.confluencePageTitle ? ` + Confluence PRD "${res.confluencePageTitle}"` : ''}. Re-running live audit...`,
      'ok'
    );
    await loadDashboard();
  } catch (err) {
    setBanner(`Demo seed failed: ${err.message || err}`, 'err');
  } finally {
    state.busy = false;
    render();
  }
}

async function handleSealDecision() {
  state.busy = true;
  setBanner('Computing live release snapshot & sealing SHA-256 hash-chained sign-off...', 'info');
  try {
    const res = await invoke('sealRelease', {
      releaseName: state.releaseName,
      specQuery: state.specQuery,
      rationale: state.rationale,
    });
    state.rationale = '';
    setBanner(
      `Sealed ${res.record.receiptId} (${res.record.verdict}, Score ${res.record.confidenceScore}/100) — Chain Verified: ${res.ledgerVerification.chainValid ? 'PASS' : 'FAIL'}`,
      'ok'
    );
    await loadDashboard();
  } catch (err) {
    setBanner(`Seal failed: ${err.message || err}`, 'err');
  } finally {
    state.busy = false;
    render();
  }
}

async function handleSavePolicy(formPolicy) {
  state.busy = true;
  render();
  try {
    await invoke('savePolicy', { policy: formPolicy });
    setBanner('Release gate policy saved to Forge Storage. Re-evaluating live audit...', 'ok');
    await loadDashboard();
  } catch (err) {
    setBanner(`Save policy failed: ${err.message || err}`, 'err');
  } finally {
    state.busy = false;
    render();
  }
}

function renderBar(label, val) {
  return el('div', { className: 'bar-row' },
    el('div', { className: 'bar-meta' },
      el('span', {}, label),
      el('strong', {}, `${val}/100`)
    ),
    el('div', { className: 'bar-track' },
      el('div', { className: 'bar-fill', style: { width: `${Math.max(0, Math.min(100, val))}%`, background: scoreColor(val) } })
    )
  );
}

function render() {
  root.replaceChildren();
  const wrap = el('div', { className: 'wrap' });

  const versions = state.data?.versions || [];
  const versionSelect = el('select', {
    value: state.releaseName,
    onchange: (e) => {
      state.releaseName = e.target.value;
      loadDashboard();
    },
  },
    el('option', { value: 'Current Release' }, 'All Project Issues (Current Release)'),
    ...versions.map((v) => el('option', { value: v.name, selected: state.releaseName === v.name }, `Release: ${v.name}${v.released ? ' (Released)' : ''}`))
  );

  const specInput = el('input', {
    type: 'text',
    placeholder: 'Confluence spec filter (optional)',
    value: state.specQuery,
    oninput: (e) => { state.specQuery = e.target.value; },
  });

  wrap.appendChild(
    el('header', { className: 'topbar' },
      el('div', { className: 'title-row' },
        el('div', { className: 'brand-dot' }, 'SG'),
        el('div', {},
          el('h1', {}, `ShipGate Command Center${state.data?.projectKey ? ` · ${state.data.projectKey}` : ''}`),
          el('div', { className: 'sub' }, 'Context-Aware Release Readiness · Confluence Spec-to-Jira Drift · Blocker Blast Radius · Rovo & Atlassian MCP')
        )
      ),
      el('div', { className: 'controls' },
        versionSelect,
        specInput,
        el('button', { className: 'btn-primary', disabled: state.loading || state.busy, onclick: loadDashboard }, 'Run Live Audit'),
        el('button', { className: 'btn-secondary', disabled: state.loading || state.busy, onclick: handleSeedDemo }, '+ Seed Demo Release')
      )
    )
  );

  if (state.banner) {
    const cls = state.bannerType === 'err' ? 'banner banner-err' : state.bannerType === 'ok' ? 'banner banner-ok' : 'banner';
    wrap.appendChild(el('div', { className: cls }, state.banner));
  }

  if (state.loading && !state.data) {
    wrap.appendChild(el('div', { className: 'card' }, 'Scanning live Jira dependency graph and Confluence specs...'));
    root.appendChild(wrap);
    return;
  }

  const audit = state.data?.audit;
  if (!audit) {
    wrap.appendChild(el('div', { className: 'card' }, 'No audit data available yet. Click "+ Seed Demo Release" or "Run Live Audit".'));
    root.appendChild(wrap);
    return;
  }

  // Hero: Confidence Gauge + Breakdown & KPIs
  const hero = el('section', { className: 'grid-hero' },
    el('div', { className: 'card gauge-box' },
      buildGaugeSvg(audit.confidenceScore, 'SHIP SCORE'),
      el('span', { className: verdictClass(audit.verdict) }, `VERDICT: ${audit.verdict.replace('_', ' ')}`),
      el('div', { className: 'sub' }, `Evaluated ${new Date(audit.evaluatedAt).toLocaleString()}`)
    ),
    el('div', { className: 'card' },
      el('div', { className: 'kpi-strip' },
        el('div', { className: 'kpi' }, el('div', { className: 'kpi-label' }, 'Issues Scanned'), el('div', { className: 'kpi-val' }, `${audit.totals.doneIssues}/${audit.totals.totalIssues} Done`)),
        el('div', { className: 'kpi' }, el('div', { className: 'kpi-label' }, 'Active Blockers'), el('div', { className: 'kpi-val' }, String(audit.totals.activeBlockers))),
        el('div', { className: 'kpi' }, el('div', { className: 'kpi-label' }, 'Spec Coverage'), el('div', { className: 'kpi-val' }, `${audit.totals.specCoveragePct}%`)),
        el('div', { className: 'kpi' }, el('div', { className: 'kpi-label' }, 'Stale Spec Drift'), el('div', { className: 'kpi-val' }, String(audit.totals.staleSpecDrift)))
      ),
      renderBar('Blocker Graph Health (35%)', audit.breakdown.blockers),
      renderBar('Confluence Spec Alignment (30%)', audit.breakdown.specAlignment),
      renderBar('Bug & Owner Risk (20%)', audit.breakdown.bugRisk),
      renderBar('Ticket Acceptance Criteria Hygiene (15%)', audit.breakdown.ticketHygiene)
    )
  );
  wrap.appendChild(hero);

  // Row 2: Policy Violations + Recommended Actions
  wrap.appendChild(
    el('section', { className: 'grid-2' },
      el('div', { className: 'card' },
        el('h2', {}, `Gate Policy Violations (${audit.policyViolations.length})`),
        audit.policyViolations.length === 0
          ? el('div', { className: 'banner banner-ok' }, 'Zero gate violations — every deterministic policy check passes!')
          : el('ul', { className: 'list' },
              ...audit.policyViolations.map((v) =>
                el('li', {},
                  el('span', { className: v.severity === 'CRITICAL' ? 'pill pill-nogo' : 'pill pill-warn' }, v.severity),
                  ' ',
                  el('strong', {}, v.rule),
                  el('div', { style: { marginTop: '4px' } }, v.message),
                  v.items?.length ? el('div', { className: 'sub mono', style: { marginTop: '4px' } }, v.items.join(' · ')) : null
                )
              )
            )
      ),
      el('div', { className: 'card' },
        el('h2', {}, 'Prioritized Remediation Playbook'),
        el('ul', { className: 'list' },
          ...audit.recommendedActions.map((act, idx) =>
            el('li', {}, el('strong', {}, `Step ${idx + 1}: `), act)
          )
        )
      )
    )
  );

  // Row 3: Blocker Blast-Radius Table
  const blockers = audit.blockerGraph?.activeBlockers || [];
  wrap.appendChild(
    el('section', { className: 'card', style: { marginBottom: '16px' } },
      el('h2', {}, `Transitive Blocker Blast-Radius Graph (${blockers.length} Active Blockers)`),
      blockers.length === 0
        ? el('p', { className: 'sub' }, 'No open blocking chains detected across scanned issues.')
        : el('table', {},
            el('thead', {},
              el('tr', {},
                el('th', {}, 'Blocker Key'),
                el('th', {}, 'Summary'),
                el('th', {}, 'Status / Priority'),
                el('th', {}, 'Blast Radius'),
                el('th', {}, 'Critical Path')
              )
            ),
            el('tbody', {},
              ...blockers.map((b) =>
                el('tr', {},
                  el('td', { className: 'mono' }, el('strong', {}, b.key)),
                  el('td', {}, b.summary),
                  el('td', {}, `${b.status} · ${b.priority}`),
                  el('td', {}, el('span', { className: 'pill pill-nogo' }, `${b.transitiveBlockedCount} downstream`)),
                  el('td', { className: 'mono' }, b.criticalPath.join(' → '))
                )
              )
            )
          )
    )
  );

  // Row 4: Cross-Product Confluence Spec-to-Jira Drift Matrix
  const driftRows = audit.specDrift?.rows || [];
  wrap.appendChild(
    el('section', { className: 'card', style: { marginBottom: '16px' } },
      el('h2', {}, `Confluence Spec-to-Jira Drift Matrix (${audit.totals.specPagesScanned} Specs · ${driftRows.length} Requirements)`),
      driftRows.length === 0
        ? el('p', { className: 'sub' }, 'No Confluence PRD requirements extracted yet. Create a Confluence PRD or click "+ Seed Demo Release".')
        : el('table', {},
            el('thead', {},
              el('tr', {},
                el('th', {}, 'Req ID'),
                el('th', {}, 'Confluence Requirement'),
                el('th', {}, 'Status'),
                el('th', {}, 'Matched Jira Issue')
              )
            ),
            el('tbody', {},
              ...driftRows.slice(0, 15).map((r) =>
                el('tr', {},
                  el('td', { className: 'mono' }, r.reqId),
                  el('td', {},
                    el('div', {}, r.requirement),
                    el('div', { className: 'sub' }, `Spec: ${r.specTitle}`)
                  ),
                  el('td', {}, el('span', { className: verdictClass(r.status) }, r.status.replace(/_/g, ' '))),
                  el('td', {}, r.matchedIssueKey ? `${r.matchedIssueKey} (${r.matchedIssueStatus})` : '— Uncovered Gap —')
                )
              )
            )
          )
    )
  );

  // Row 5: Policy Editor + Tamper-Evident SHA-256 Sign-Off Ledger
  const pol = { ...audit.policy };
  const policyCard = el('div', { className: 'card' },
    el('h2', {}, 'Release Gate Policy (Forge KVS)'),
    el('div', { className: 'policy-grid' },
      el('label', { className: 'field' }, 'Max Open Blockers',
        el('input', { type: 'number', min: 0, max: 20, value: pol.maxOpenBlockers, oninput: (e) => { pol.maxOpenBlockers = Number(e.target.value); } })
      ),
      el('label', { className: 'field' }, 'Max Open High Bugs',
        el('input', { type: 'number', min: 0, max: 20, value: pol.maxOpenHighBugs, oninput: (e) => { pol.maxOpenHighBugs = Number(e.target.value); } })
      ),
      el('label', { className: 'field' }, 'Min Spec Coverage (%)',
        el('input', { type: 'number', min: 0, max: 100, value: pol.minSpecCoveragePct, oninput: (e) => { pol.minSpecCoveragePct = Number(e.target.value); } })
      ),
      el('label', { className: 'field' }, 'Min Ticket Hygiene (%)',
        el('input', { type: 'number', min: 0, max: 100, value: pol.minTicketHygienePct, oninput: (e) => { pol.minTicketHygienePct = Number(e.target.value); } })
      )
    ),
    el('label', { className: 'check', style: { marginBottom: '6px' } },
      el('input', { type: 'checkbox', checked: pol.blockOnStaleSpecDrift, onchange: (e) => { pol.blockOnStaleSpecDrift = e.target.checked; } }),
      'Flag stale Jira tickets modified before latest Confluence spec edit'
    ),
    el('label', { className: 'check', style: { marginBottom: '12px' } },
      el('input', { type: 'checkbox', checked: pol.requireAssigneeOnHighPriority, onchange: (e) => { pol.requireAssigneeOnHighPriority = e.target.checked; } }),
      'Require engineering owner on High/Highest priority issues'
    ),
    el('button', { className: 'btn-secondary', disabled: state.busy, onclick: () => handleSavePolicy(pol) }, 'Save Policy & Re-Audit')
  );

  const ledger = state.data?.ledger || [];
  const ver = state.data?.ledgerVerification || { chainValid: true, recordCount: 0 };
  const ledgerCard = el('div', { className: 'card' },
    el('h2', {}, 'SHA-256 Hash-Chained Release Sign-Off Ledger'),
    el('div', { style: { marginBottom: '10px', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
      el('span', { className: ver.chainValid ? 'pill pill-go' : 'pill pill-nogo' },
        ver.chainValid ? `✓ Chain Integrity Verified (${ver.recordCount} sealed)` : '✕ Tamper Detected'
      )
    ),
    el('div', { style: { display: 'flex', gap: '8px', marginBottom: '12px' } },
      el('input', {
        type: 'text',
        style: { flex: '1' },
        placeholder: 'Sign-off rationale (optional)',
        value: state.rationale,
        oninput: (e) => { state.rationale = e.target.value; },
      }),
      el('button', { className: 'btn-primary', disabled: state.busy, onclick: handleSealDecision }, 'Seal Release Gate')
    ),
    ledger.length === 0
      ? el('p', { className: 'sub' }, 'No sealed sign-offs yet. Click "Seal Release Gate" to record a tamper-evident SHA-256 receipt.')
      : el('ul', { className: 'list' },
          ...ledger.slice(-5).reverse().map((rec) =>
            el('li', {},
              el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } },
                el('strong', { className: 'mono' }, `#${rec.seq} ${rec.receiptId}`),
                el('span', { className: verdictClass(rec.verdict) }, `${rec.verdict} · ${rec.confidenceScore}/100`)
              ),
              el('div', { className: 'sub', style: { marginTop: '3px' } },
                `${rec.releaseName} · Sealed by ${rec.sealedBy} · ${new Date(rec.sealedAt).toLocaleString()}`
              ),
              rec.rationale ? el('div', { style: { marginTop: '3px' } }, rec.rationale) : null,
              el('div', { className: 'sub mono', style: { marginTop: '3px' } }, `SHA-256: ${rec.recordHash.slice(0, 24)}…`)
            )
          )
        )
  );

  wrap.appendChild(el('section', { className: 'grid-2' }, policyCard, ledgerCard));
  root.appendChild(wrap);
}

loadDashboard();
