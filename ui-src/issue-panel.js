import { invoke } from '@forge/bridge';
import { buildGaugeSvg, el, verdictClass } from './dom.js';

const root = document.getElementById('root');
const state = { loading: true, busy: false, msg: null, msgType: 'info', data: null };

async function load() {
  state.loading = true;
  render();
  try {
    state.data = await invoke('getIssuePanelData', {});
    if (state.data?.error) {
      state.msg = state.data.error;
      state.msgType = 'err';
    }
  } catch (err) {
    state.msg = `Readiness check failed: ${err.message || err}`;
    state.msgType = 'err';
  } finally {
    state.loading = false;
    render();
  }
}

async function handlePostComment() {
  state.busy = true;
  state.msg = 'Posting ShipGate audit summary to this Jira issue...';
  state.msgType = 'info';
  render();
  try {
    const res = await invoke('postIssueComment', {});
    state.msg = `Posted ShipGate readiness comment (#${res.commentId}) to Jira.`;
    state.msgType = 'ok';
  } catch (err) {
    state.msg = `Failed to post comment: ${err.message || err}`;
    state.msgType = 'err';
  } finally {
    state.busy = false;
    render();
  }
}

function render() {
  root.replaceChildren();
  const wrap = el('div', { className: 'compact' });

  if (state.msg) {
    wrap.appendChild(el('div', { className: state.msgType === 'err' ? 'banner banner-err' : state.msgType === 'ok' ? 'banner banner-ok' : 'banner' }, state.msg));
  }

  if (state.loading) {
    wrap.appendChild(el('div', { className: 'sub' }, 'Running ShipGate ticket hygiene, blocker blast-radius, and Confluence spec drift audit...'));
    root.appendChild(wrap);
    return;
  }

  const audit = state.data?.issueAudit;
  if (!audit) {
    root.appendChild(wrap);
    return;
  }

  wrap.appendChild(
    el('div', { style: { display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap', marginBottom: '12px' } },
      buildGaugeSvg(audit.score, 'ISSUE SCORE'),
      el('div', { style: { flex: '1', minWidth: '220px' } },
        el('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' } },
          el('strong', { className: 'mono' }, audit.issueKey),
          el('span', { className: verdictClass(audit.readinessStatus) }, audit.readinessStatus.replace('_', ' '))
        ),
        el('div', { className: 'sub' },
          `Upstream Open Blockers: ${audit.openUpstreamBlockers.length > 0 ? audit.openUpstreamBlockers.join(', ') : 'None'} · Downstream Blast Radius: ${audit.downstreamBlastRadius} issue(s)`
        ),
        audit.criticalPath?.length > 1
          ? el('div', { className: 'sub mono', style: { marginTop: '4px' } }, `Impact Path: ${audit.criticalPath.join(' → ')}`)
          : null,
        el('div', { style: { display: 'flex', gap: '8px', marginTop: '10px' } },
          el('button', { className: 'btn-primary', disabled: state.busy, onclick: handlePostComment }, 'Post Audit Comment'),
          el('button', { className: 'btn-secondary', disabled: state.busy, onclick: load }, 'Refresh')
        )
      )
    )
  );

  wrap.appendChild(el('h2', {}, `Readiness Findings (${audit.findings.length})`));
  if (audit.findings.length === 0) {
    wrap.appendChild(el('div', { className: 'banner banner-ok' }, 'Ticket has acceptance criteria, owner, zero open blockers, and no Confluence spec drift.'));
  } else {
    wrap.appendChild(
      el('ul', { className: 'list', style: { marginBottom: '12px' } },
        ...audit.findings.map((f) =>
          el('li', {},
            el('span', { className: f.severity === 'CRITICAL' ? 'pill pill-nogo' : 'pill pill-warn' }, f.severity),
            ' ',
            f.message
          )
        )
      )
    );
  }

  if (audit.matchedSpecRequirements?.length > 0) {
    wrap.appendChild(el('h2', { style: { marginTop: '12px' } }, `Matched Confluence Spec Requirements (${audit.matchedSpecRequirements.length})`));
    wrap.appendChild(
      el('ul', { className: 'list' },
        ...audit.matchedSpecRequirements.map((r) =>
          el('li', {},
            el('span', { className: verdictClass(r.status) }, r.status.replace(/_/g, ' ')),
            ' ',
            el('strong', { className: 'mono' }, r.reqId),
            ': ',
            r.requirement,
            el('div', { className: 'sub' }, `Spec: ${r.specTitle}`)
          )
        )
      )
    );
  }

  root.appendChild(wrap);
}

load();
