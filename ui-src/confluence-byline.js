import { invoke } from '@forge/bridge';
import { buildGaugeSvg, el, verdictClass } from './dom.js';

const root = document.getElementById('root');
const state = { loading: true, projectKey: '', error: null, data: null };

async function load(projectKey = '') {
  state.loading = true;
  state.error = null;
  render();
  try {
    const res = await invoke('getConfluenceCoverageData', { projectKey });
    if (res?.error) state.error = res.error;
    else {
      state.data = res;
      state.projectKey = res.selectedProjectKey || '';
    }
  } catch (err) {
    state.error = err.message || String(err);
  } finally {
    state.loading = false;
    render();
  }
}

function render() {
  root.replaceChildren();
  const wrap = el('div', { className: 'compact' });

  if (state.error) {
    wrap.appendChild(el('div', { className: 'banner banner-err' }, state.error));
    root.appendChild(wrap);
    return;
  }

  if (state.loading && !state.data) {
    wrap.appendChild(el('div', { className: 'sub' }, 'Comparing Confluence requirements against live Jira execution...'));
    root.appendChild(wrap);
    return;
  }

  const { page, projects, drift } = state.data;

  wrap.appendChild(
    el('div', { className: 'topbar', style: { marginBottom: '12px' } },
      el('div', {},
        el('h1', { style: { fontSize: '17px' } }, `ShipGate Spec Coverage · ${page.title}`),
        el('div', { className: 'sub' }, `Page v${page.versionNumber} · ${drift.coveredCount}/${drift.totalRequirements} requirements tracked in Jira`)
      ),
      projects?.length
        ? el('select', {
            value: state.projectKey,
            onchange: (e) => load(e.target.value),
          },
            ...projects.map((p) => el('option', { value: p.key, selected: p.key === state.projectKey }, `${p.key} — ${p.name}`))
          )
        : null
    )
  );

  wrap.appendChild(
    el('div', { style: { display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '14px', flexWrap: 'wrap' } },
      buildGaugeSvg(drift.coveragePct, 'COVERAGE %'),
      el('div', { className: 'kpi-strip', style: { flex: '1', marginBottom: '0' } },
        el('div', { className: 'kpi' }, el('div', { className: 'kpi-label' }, 'Requirements'), el('div', { className: 'kpi-val' }, String(drift.totalRequirements))),
        el('div', { className: 'kpi' }, el('div', { className: 'kpi-label' }, 'Tracked'), el('div', { className: 'kpi-val' }, String(drift.coveredCount))),
        el('div', { className: 'kpi' }, el('div', { className: 'kpi-label' }, 'Uncovered Gaps'), el('div', { className: 'kpi-val' }, String(drift.uncoveredCount))),
        el('div', { className: 'kpi' }, el('div', { className: 'kpi-label' }, 'Stale After Edit'), el('div', { className: 'kpi-val' }, String(drift.staleCount)))
      )
    )
  );

  if (drift.rows.length === 0) {
    wrap.appendChild(el('div', { className: 'banner' }, 'No requirement bullets detected on this page yet. Add bullet points or MUST/SHALL clauses to track Jira coverage automatically.'));
  } else {
    wrap.appendChild(
      el('table', {},
        el('thead', {},
          el('tr', {},
            el('th', {}, 'ID'),
            el('th', {}, 'Requirement'),
            el('th', {}, 'Coverage Status'),
            el('th', {}, 'Jira Ticket')
          )
        ),
        el('tbody', {},
          ...drift.rows.map((r) =>
            el('tr', {},
              el('td', { className: 'mono' }, r.reqId),
              el('td', {}, r.requirement),
              el('td', {}, el('span', { className: verdictClass(r.status) }, r.status.replace(/_/g, ' '))),
              el('td', { className: 'mono' }, r.matchedIssueKey ? `${r.matchedIssueKey} (${r.matchedIssueStatus})` : 'Missing Ticket')
            )
          )
        )
      )
    );
  }

  root.appendChild(wrap);
}

load();
