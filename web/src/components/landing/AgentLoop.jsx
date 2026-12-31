import React, { useEffect, useState } from 'react';
import { useLandingMotion } from '../../landing-motion.jsx';

/**
 * Interactive walkthrough of the ANTICODEX command loop.
 * Every action shown is a real action name from api/bridge.js, and the copy
 * states plainly that this is a simulated walkthrough (not a live agent run).
 */
const SCENARIOS = [
  {
    id: 'egress',
    chip: 'Fix the failing egress test',
    prompt: 'Diagnose the failing egress suite, patch the proxy, then run the tests.',
    steps: [
      { kind: 'plan', tag: 'PLAN', text: 'Inspect egress failure → locate proxy → propose patch → verify suite' },
      { kind: 'tool', tag: 'workspace.read', text: 'lib/egress.js · tests/test-egress.mjs' },
      { kind: 'tool', tag: 'grep', text: '3 failures: proxy drops CONNECT after redirect' },
      { kind: 'diff', tag: 'PATCH ENVELOPE', add: '+ re-validate redirect target against allowlist', del: '- follow Location header blindly' },
      { kind: 'gate', tag: 'APPROVAL GATE', text: 'Per-action approval required before the file is written.' },
      { kind: 'outcome', approve: { tag: 'workspace.write', text: 'Applied 1 patch · 0 unapproved writes' }, deny: { tag: 'BLOCKED', text: 'Write denied · workspace unchanged' } },
      { kind: 'result', tag: 'RESULT', text: '43+ test suites checked · fix verified against the egress contract' }
    ]
  },
  {
    id: 'explain',
    chip: 'Explain this repo',
    prompt: 'Map the bridge contract and tell me where a chat request goes.',
    steps: [
      { kind: 'plan', tag: 'PLAN', text: 'Index entrypoints → trace action router → summarize data flow' },
      { kind: 'tool', tag: 'context.bridge', text: 'Semantic Index · 28 provider endpoints · 1 action router' },
      { kind: 'tool', tag: 'workspace.read', text: 'api/bridge.js → lib/catalog.js → lib/store.js' },
      { kind: 'gate', tag: 'APPROVAL GATE', text: 'Read-only actions need no approval; writes and runs always ask.' },
      { kind: 'outcome', approve: { tag: 'RESULT', text: 'Web, desktop, CLI and SDK share api/bridge.js as one action contract' }, deny: { tag: 'RESULT', text: 'Read-only trace complete · no writes requested' } },
      { kind: 'result', tag: 'SOURCES', text: 'api/bridge.js · lib/catalog.js · lib/keys.js · web/src/App.jsx' }
    ]
  },
  {
    id: 'release',
    chip: 'Draft a release note',
    prompt: 'Collect the changelog entries and prepare the next release note.',
    steps: [
      { kind: 'plan', tag: 'PLAN', text: 'Read changelog → group changes → draft note → ask before writing' },
      { kind: 'tool', tag: 'git.log', text: 'Commits since the previous tag collected' },
      { kind: 'diff', tag: 'DRAFT', add: '+ v3.2.1 · V3Code Context Bridge, Harness ADE, GROK BOT', del: '' },
      { kind: 'gate', tag: 'APPROVAL GATE', text: 'Per-action approval required before CHANGELOG.md is edited.' },
      { kind: 'outcome', approve: { tag: 'workspace.write', text: 'Changelog entry staged · approved by you' }, deny: { tag: 'BLOCKED', text: 'No file changed · draft kept in chat' } },
      { kind: 'result', tag: 'RESULT', text: 'Every claim sourced from the repo; nothing invented' }
    ]
  }
];

const PHASES = ['PLAN', 'TOOL', 'APPROVE', 'RESULT'];
const OUTCOME_CLASS = { approve: 'lx-out-approve', deny: 'lx-out-deny' };
const KIND_CLASS = { plan: 'lx-kind-plan', tool: 'lx-kind-tool', result: 'lx-kind-result' };

export default function AgentLoop() {
  const { enabled } = useLandingMotion();
  const [scenarioId, setScenarioId] = useState('egress');
  const [visible, setVisible] = useState(1);
  const [decision, setDecision] = useState(null);
  const scenario = SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0];

  useEffect(() => {
    setVisible(1);
    setDecision(null);
  }, [scenarioId]);

  useEffect(() => {
    if (!enabled) {
      // Calm mode: no timers, but the approval gate is still the visitor's call.
      const gateIdx = scenario.steps.findIndex((s) => s.kind === 'gate');
      setVisible(decision || gateIdx < 0 ? scenario.steps.length : gateIdx + 1);
      return undefined;
    }
    if (visible >= scenario.steps.length) return undefined;
    const next = scenario.steps[visible];
    // Reveal the approval gate, then wait for the visitor before any write/result.
    if ((next.kind === 'outcome' || next.kind === 'result') && !decision) return undefined;
    const delay = next.kind === 'tool' ? 620 : next.kind === 'gate' ? 420 : 760;
    const t = setTimeout(() => setVisible((v) => v + 1), delay);
    return () => clearTimeout(t);
  }, [visible, decision, enabled, scenario]);

  const shown = scenario.steps.slice(0, visible);
  const gateReached = shown.some((s) => s.kind === 'gate');
  const hasTools = shown.some((s) => s.kind === 'tool' || s.kind === 'diff');
  const phase = decision && visible >= scenario.steps.length ? 3 : gateReached ? 2 : hasTools ? 1 : 0;
  const replay = () => { setDecision(null); setVisible(1); };

  return (
    <div className="lx-loop">
      <div className="lx-loop-top">
        <div className="lx-loop-chips" role="tablist" aria-label="Walkthrough scenarios">
          {SCENARIOS.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={scenarioId === s.id}
              className={`lx-loop-chip${scenarioId === s.id ? ' lx-active' : ''}`} onClick={() => setScenarioId(s.id)}>
              {s.chip}
            </button>
          ))}
        </div>
        <span className="lx-loop-honest">Interactive walkthrough · simulated output</span>
      </div>

      <div className="lx-loop-shell">
        <div className="lx-loop-side" aria-hidden="true">
          <span className="lx-loop-brand">ACX / LOOP</span>
          <div className="lx-loop-phases">
            {PHASES.map((p, i) => (
              <div key={p} className={`lx-phase${i === phase ? ' lx-now' : ''}${i < phase ? ' lx-past' : ''}`}>
                <i /><span>{p}</span>
              </div>
            ))}
          </div>
          <button type="button" className="lx-replay" onClick={replay}>↺ Replay</button>
        </div>

        <div className="lx-loop-main">
          <div className="lx-loop-prompt">
            <span className="lx-prompt-avatar">A</span>
            <span>{scenario.prompt}</span>
            <em>you</em>
          </div>

          <div className="lx-loop-log" aria-live="polite">
            {shown.map((step, i) => {
              if (step.kind === 'outcome') {
                const out = decision === 'deny' ? step.deny : step.approve;
                return (
                  <div key={`out-${i}`} className={`lx-log-row ${OUTCOME_CLASS[decision || 'approve']}`}>
                    <span className="lx-log-tag">{out.tag}</span>
                    <span className="lx-log-text">{out.text}</span>
                  </div>
                );
              }
              if (step.kind === 'gate') {
                return (
                  <div key={`gate-${i}`} className={`lx-gate${decision ? ` lx-gate-state-${decision}` : ''}`}>
                    <div className="lx-gate-head">
                      <span className="lx-gate-lock" aria-hidden="true">◈</span>
                      <b>{step.tag}</b>
                      <span>{decision === 'approve' ? 'Approved by you' : decision === 'deny' ? 'Denied by you' : 'Waiting for you'}</span>
                    </div>
                    <p>{step.text}</p>
                    {!decision ? (
                      <div className="lx-gate-actions">
                        <button type="button" className="lx-gate-approve" onClick={() => setDecision('approve')}>Approve write ✓</button>
                        <button type="button" className="lx-gate-deny" onClick={() => setDecision('deny')}>Deny ✕</button>
                      </div>
                    ) : (
                      <div className="lx-gate-status">{decision === 'approve' ? 'write approved · policy satisfied' : 'no files changed · refusal logged'}</div>
                    )}
                  </div>
                );
              }
              if (step.kind === 'diff') {
                return (
                  <div key={`diff-${i}`} className="lx-log-diff">
                    <span className="lx-log-tag">{step.tag}</span>
                    {step.del ? <div className="lx-diff-del">- {step.del}</div> : null}
                    {step.add ? <div className="lx-diff-add">+ {step.add}</div> : null}
                  </div>
                );
              }
              return (
                <div key={`row-${i}`} className={`lx-log-row ${KIND_CLASS[step.kind] || ''}`}>
                  <span className="lx-log-tag">{step.tag}</span>
                  <span className="lx-log-text">{step.text}</span>
                </div>
              );
            })}
            {!gateReached || (decision && visible < scenario.steps.length) ? <div className="lx-caret" aria-hidden="true" /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
