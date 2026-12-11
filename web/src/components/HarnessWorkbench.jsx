import React, { useEffect, useState } from 'react';
import { v4 } from '../lib/v4-api.js';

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
      }
    } finally { setBusy(false); }
  }

  async function markPhase(taskId, phaseId, status) {
    const r = await v4.harness.advancePhase(taskId, phaseId, status).catch(() => null);
    if (r?.ok && r.task) setTasks((cur) => cur.map((t) => (t.id === r.task.id ? r.task : t)));
  }

  const active = tasks.find((t) => t.id === activeId) || tasks[0] || null;
  const ws = meta?.workspace;

  return (
    <section className="lg-panel" style={{ padding: 16, marginBottom: 16 }} aria-label="ANTICODEX Harness ADE">
      <div className="row wrap between" style={{ gap: 10, marginBottom: 12 }}>
        <div>
          <div className="eco-card-num">ANTICODEX HARNESS · AGENTIC DEVELOPMENT ENVIRONMENT</div>
          <h3 style={{ margin: '2px 0 0', fontSize: 17 }}>ZCode &amp; QwenWork-Grade Long-Horizon Orchestrator</h3>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          {ws?.git?.is_repo && <span className="lg-pill"><span className="toolbelt-dot" />{ws.name} · {ws.git.branch} ({ws.git.dirty_count} modified)</span>}
          <button type="button" className="btn tiny ghost" onClick={refresh}>Refresh host</button>
        </div>
      </div>

      <div className="section split" style={{ gridTemplateColumns: 'minmax(220px, 0.85fr) minmax(0, 1.7fr)', gap: 14 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="card" style={{ padding: 12 }}>
            <div className="eco-card-num" style={{ marginBottom: 6 }}>EXECUTION TARGET</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {(meta?.targets || [
                { id: 'local', label: 'Local Window Host' }, { id: 'daytona', label: 'Daytona Cloud Sandbox' },
                { id: 'ssh', label: 'Remote SSH / WSL Pool' }, { id: 'docker', label: 'Dedicated Docker Container' }
              ]).map((t) => (
                <button key={t.id} type="button" className={`eco-tab${target === t.id ? ' active' : ''}`} style={{ textAlign: 'left', borderRadius: 10, padding: '7px 10px' }} onClick={() => setTarget(t.id)}>{t.label}</button>
              ))}
            </div>
          </div>
          <div className="card" style={{ padding: 12 }}>
            <div className="eco-card-num" style={{ marginBottom: 6 }}>WORKSPACE TASKS ({tasks.length})</div>
            {!tasks.length && <div className="tiny" style={{ opacity: 0.7 }}>Create a /goal workflow to dispatch parallel subagents.</div>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {tasks.map((t) => {
                const done = (t.phases || []).filter((p) => p.status === 'done').length;
                return (
                  <button key={t.id} type="button" className={`eco-tab${active?.id === t.id ? ' active' : ''}`} style={{ textAlign: 'left', borderRadius: 10, padding: '8px 10px' }} onClick={() => setActiveId(t.id)}>
                    <div style={{ fontWeight: 600, fontSize: 12.5 }}>{t.goal.slice(0, 56)}</div>
                    <div className="tiny" style={{ opacity: 0.7 }}>{t.mode} · {t.target} · {done}/{t.phases?.length || 0} phases</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <form className="card" style={{ padding: 12 }} onSubmit={launchGoal}>
            <div className="row wrap" style={{ gap: 6, marginBottom: 8 }}>
              {(meta?.modes || [
                { id: 'workflow', label: 'Dynamic Workflow' }, { id: 'build', label: 'Build' },
                { id: 'plan', label: 'Plan' }, { id: 'review', label: 'Diff Review' }
              ]).map((m) => (
                <button key={m.id} type="button" className={`eco-tab${mode === m.id ? ' active' : ''}`} onClick={() => setMode(m.id)}>{m.label}</button>
              ))}
            </div>
            <div className="toolbelt-input-row">
              <input className="toolbelt-input" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="/goal Describe a multi-file, long-horizon engineering goal…" />
              <button type="submit" className="btn small primary" disabled={busy || !goal.trim()}>{busy ? 'Dispatching…' : 'Launch /goal'}</button>
            </div>
            <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
              <input className="toolbelt-input" style={{ flex: 1 }} value={previewUrl} onChange={(e) => setPreviewUrl(e.target.value)} placeholder="Preview URL" />
              <input className="toolbelt-input" style={{ flex: 1 }} value={selectorNote} onChange={(e) => setSelectorNote(e.target.value)} placeholder="Optional browser element selector (e.g. .composer)" />
            </div>
          </form>

          {active && (
            <div className="card" style={{ padding: 12 }}>
              <div className="row between" style={{ marginBottom: 10 }}>
                <div><div className="eco-card-num">ACTIVE ORCHESTRATION · {active.id}</div><div style={{ fontWeight: 650, fontSize: 14 }}>{active.goal}</div></div>
                <span className="lg-pill">{active.status}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8 }}>
                {(active.phases || []).map((p) => (
                  <div key={p.id} className="eco-card" style={{ padding: 10, gap: 6 }}>
                    <div className="row between">
                      <span className="eco-card-num">{p.kind.toUpperCase()}</span>
                      <span className="tiny" style={{ fontWeight: 600, color: p.status === 'done' ? 'var(--ok)' : p.status === 'ready' ? 'var(--cyan)' : 'var(--text-2)' }}>{p.status}</span>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{p.title}</div>
                    {(p.subagents || []).map((sa) => <div key={sa.id} className="tiny" style={{ opacity: 0.78 }}>· <b>{sa.role}:</b> {sa.scope}</div>)}
                    <div className="row" style={{ gap: 5, marginTop: 'auto', paddingTop: 4 }}>
                      {p.status !== 'done' && <button type="button" className="btn tiny primary" onClick={() => markPhase(active.id, p.id, 'done')}>Complete phase</button>}
                      {onSelectPrompt && <button type="button" className="btn tiny ghost" onClick={() => onSelectPrompt(`${active.goal} - focus on phase: ${p.title}`)}>Run in Agent</button>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
