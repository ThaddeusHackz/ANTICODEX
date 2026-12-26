import React, { useEffect, useState } from 'react';
import { v4 } from '../lib/v4-api.js';
import './harness.css';

export default function HarnessWorkbench({ onSelectPrompt }) {
  const [meta, setMeta] = useState(null);
  const [goal, setGoal] = useState('');
  const [mode, setMode] = useState('workflow');
  const [target, setTarget] = useState('local');
  const [tasks, setTasks] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('https://anticodex.vercel.app');
  const [selectorNote, setSelectorNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');

  async function refresh() {
    const r = await v4.harness.status().catch(() => null);
    if (r?.ok) {
      setMeta(r);
      setTasks(r.tasks || []);
      if (!activeId && r.tasks?.[0]?.id) setActiveId(r.tasks[0].id);
    }
  }

  useEffect(() => { refresh(); }, []);

  async function launchGoal(e) {
    e?.preventDefault();
    const g = goal.trim();
    if (!g || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await v4.harness.createGoal({
        goal: g, mode, target,
        browserElement: selectorNote.trim() ? { url: previewUrl, selector: selectorNote.trim() } : null
      });
      if (r?.ok && r.task) {
        setTasks((cur) => [r.task, ...cur]);
        setActiveId(r.task.id);
        setGoal('');
        onSelectPrompt?.(`/goal [${mode} · ${target}] ${r.task.goal}`);
      } else setError(r?.error || 'The harness could not create that goal.');
    } catch (err) {
      setError(err?.message || 'The harness did not answer.');
    } finally { setBusy(false); }
  }

  async function markPhase(taskId, phaseId, status) {
    const r = await v4.harness.advancePhase(taskId, phaseId, status).catch(() => null);
    if (r?.ok && r.task) setTasks((cur) => cur.map((t) => (t.id === r.task.id ? r.task : t)));
  }

  const active = tasks.find((t) => t.id === activeId) || tasks[0] || null;
  const ws = meta?.workspace;

  const targets = meta?.targets || [
    { id: 'local', label: 'Local Window Host' }, { id: 'daytona', label: 'Daytona Cloud Sandbox' },
    { id: 'ssh', label: 'Remote SSH / WSL Pool' }, { id: 'docker', label: 'Dedicated Docker Container' }
  ];
  const modes = meta?.modes || [
    { id: 'workflow', label: 'Dynamic Workflow' }, { id: 'build', label: 'Build' },
    { id: 'plan', label: 'Plan' }, { id: 'review', label: 'Diff Review' }
  ];
  const shown = tasks.filter((t) => t.goal.toLowerCase().includes(filter.trim().toLowerCase()));
  const phases = active?.phases || [];
  const done = phases.filter((p) => p.status === 'done').length;

  function exportTask() {
    const text = [`# ${active.goal}`, `${active.mode} on ${active.target}`, ...phases.map((p) => `- [${p.status === 'done' ? 'x' : ' '}] ${p.title}`)].join('\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    Object.assign(document.createElement('a'), { href: url, download: `${active.id}.md` }).click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="hx" aria-label="ANTICODEX Harness">
      <header className="hx-top">
        <strong>ANTICODEX <span>Harness</span></strong>
        <span className="hx-meta">{ws?.git?.is_repo ? `${ws.name} · ${ws.git.branch} · ${ws.git.dirty_count} modified` : 'no repository attached'}</span>
        <button type="button" className="btn tiny ghost" onClick={refresh}>Refresh host</button>
      </header>

      <div className="hx-body">
        <nav className="hx-rail" aria-label="Harness sessions">
          <input className="hx-field" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search sessions" aria-label="Search sessions" />
          {shown.map((t) => (
            <button key={t.id} type="button" className="hx-session" aria-current={active?.id === t.id ? 'true' : undefined} onClick={() => setActiveId(t.id)}>
              <b>{t.goal}</b>
              <small>{t.mode} · {(t.phases || []).filter((p) => p.status === 'done').length}/{t.phases?.length || 0}</small>
            </button>
          ))}
          {!shown.length && <p className="hx-empty">{tasks.length ? 'No match.' : 'No sessions yet.'}</p>}
        </nav>

        <div className="hx-main">
          <div className="hx-stream">
            {!active && <p className="hx-empty">Describe a goal below. The harness splits it into phases with their own subagents.</p>}
            {active && (
              <>
                <div className="hx-goal">{active.goal}</div>
                <progress max={phases.length || 1} value={done} aria-label="Phases complete" />
                <ol className="hx-steps">
                  {phases.map((p) => (
                    <li key={p.id} data-status={p.status}>
                      <div className="hx-step-head"><b>{p.title}</b><small>{p.kind} · {p.status}</small></div>
                      {(p.subagents || []).map((sa) => <div key={sa.id} className="hx-agent"><b>{sa.role}</b> {sa.scope}</div>)}
                      <div className="hx-actions">
                        {p.status !== 'done' && <button type="button" className="btn tiny primary" onClick={() => markPhase(active.id, p.id, 'done')}>Complete phase</button>}
                        {onSelectPrompt && <button type="button" className="btn tiny ghost" onClick={() => onSelectPrompt(`${active.goal} - focus on phase: ${p.title}`)}>Run in Agent</button>}
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </div>

          <form className="hx-composer" onSubmit={launchGoal}>
            {error && <p className="hx-error" role="alert">{error}</p>}
            <textarea className="hx-field" rows={2} value={goal} aria-label="Goal" placeholder="Describe the goal. Ctrl+Enter to launch."
              onChange={(e) => setGoal(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) launchGoal(e); }} />
            <div className="hx-controls">
              <select className="hx-field" value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Mode">
                {modes.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <select className="hx-field" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Execution target">
                {targets.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <button type="submit" className="btn small primary" disabled={busy || !goal.trim()}>{busy ? 'Dispatching…' : 'Launch goal'}</button>
            </div>
          </form>
        </div>

        <aside className="hx-inspect" aria-label="Inspector">
          <h4>Session</h4>
          {active ? (
            <dl>
              <dt>Status</dt><dd>{active.status}</dd>
              <dt>Target</dt><dd>{active.target}</dd>
              <dt>Phases</dt><dd>{done} of {phases.length}</dd>
              <dt>Subagents</dt><dd>{phases.reduce((n, p) => n + (p.subagents?.length || 0), 0)}</dd>
            </dl>
          ) : <p className="hx-empty">Nothing selected.</p>}
          {active && <button type="button" className="btn tiny ghost" onClick={exportTask}>Export plan</button>}
          <h4>Browser context</h4>
          <input className="hx-field" value={previewUrl} onChange={(e) => setPreviewUrl(e.target.value)} aria-label="Preview URL" placeholder="Preview URL" />
          <input className="hx-field" value={selectorNote} onChange={(e) => setSelectorNote(e.target.value)} aria-label="Element selector" placeholder="Element selector (optional)" />
        </aside>
      </div>
    </section>
  );
}
