import React, { useEffect, useRef, useState } from 'react';

// CodeEditor: Monaco (the engine VS Code uses) when a real browser can load
// the vendored AMD build from /monaco/vs; otherwise the plain textarea stays.
// The fallback is not cosmetic: jsdom mounts, offline-first paint and any
// environment without layout keep the exact textarea contract the tests assert.

const LANG = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript', json: 'json', md: 'markdown',
  css: 'css', scss: 'scss', less: 'less', html: 'html', xml: 'xml',
  py: 'python', sh: 'shell', bash: 'shell', yml: 'yaml', yaml: 'yaml',
  sql: 'sql', rs: 'rust', go: 'go', java: 'java', c: 'c', h: 'c',
  cpp: 'cpp', cc: 'cpp', cs: 'csharp', rb: 'ruby', php: 'php',
  swift: 'swift', kt: 'kotlin', lua: 'lua', r: 'r', toml: 'ini', ini: 'ini',
  dockerfile: 'dockerfile', graphql: 'graphql', txt: 'plaintext'
};

let monacoPromise = null;
function loadMonaco() {
  if (monacoPromise) return monacoPromise;
  monacoPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('monaco load timeout')), 8000);
    const s = document.createElement('script');
    s.src = '/monaco/vs/loader.js';
    s.onload = () => {
      try {
        window.require.config({ paths: { vs: '/monaco/vs' } });
        window.require(['vs/editor/editor.main'], () => {
          clearTimeout(timer);
          if (!window.monaco) { reject(new Error('monaco missing')); return; }
          window.MonacoEnvironment = {
            getWorkerUrl() {
              return 'data:text/javascript;charset=utf-8,' + encodeURIComponent(
                "self.MonacoEnvironment={baseUrl:'/monaco/'};importScripts('/monaco/vs/base/worker/workerMain.js');"
              );
            }
          };
          resolve(window.monaco);
        }, (err) => { clearTimeout(timer); reject(err || new Error('monaco require failed')); });
      } catch (e) { clearTimeout(timer); reject(e); }
    };
    s.onerror = () => { clearTimeout(timer); reject(new Error('monaco loader unreachable')); };
    document.head.appendChild(s);
  });
  return monacoPromise;
}

export default function CodeEditor({ value, path, readOnly, onChange, onSave, ariaLabel }) {
  const hostRef = useRef(null);
  const edRef = useRef(null);
  const [ready, setReady] = useState(false);
  const cbRef = useRef({ onChange, onSave });
  cbRef.current = { onChange, onSave };
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    let disposed = false;
    let editor = null;
    // A real browser gives the pane layout; jsdom does not. No layout, no upgrade.
    const pane = hostRef.current?.parentElement;
    if (!pane || typeof pane.getClientRects !== 'function' || !pane.getClientRects().length) return undefined;
    loadMonaco().then((monaco) => {
      if (disposed || !hostRef.current) return;
      const ext = String(path || '').split('.').pop().toLowerCase();
      editor = monaco.editor.create(hostRef.current, {
        value: valueRef.current,
        language: LANG[ext] || 'plaintext',
        theme: 'vs-dark',
        readOnly: !!readOnly,
        automaticLayout: true,
        minimap: { enabled: true },
        fontSize: 12.5,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        scrollBeyondLastLine: false,
        wordWrap: 'on',
        renderWhitespace: 'selection',
        padding: { top: 10 },
        tabSize: 2,
        fixedOverflowWidgets: true
      });
      editor.onDidChangeModelContent(() => {
        const v = editor.getValue();
        if (v !== valueRef.current) cbRef.current.onChange(v);
      });
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => cbRef.current.onSave());
      edRef.current = editor;
      setReady(true);
    }).catch(() => { /* textarea stays */ });
    return () => { disposed = true; edRef.current = null; if (editor) editor.dispose(); };
    // Mount once per file: the parent keys this component by path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // External updates (applied proposals, disk refreshes) reach an open editor.
  useEffect(() => {
    const ed = edRef.current;
    if (ed && ed.getValue() !== value) ed.setValue(value);
  }, [value]);

  useEffect(() => {
    const ed = edRef.current;
    if (ed) ed.updateOptions({ readOnly: !!readOnly });
  }, [readOnly]);

  return (
    <>
      <div
        ref={hostRef}
        className="monaco-host"
        style={ready ? { flex: '1 1 auto', minHeight: 0 } : { height: 0, overflow: 'hidden' }}
      />
      {!ready && (
        <textarea
          value={value}
          spellCheck={false}
          aria-label={ariaLabel}
          readOnly={!!readOnly}
          onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); onSave(); } }}
          onChange={(e) => onChange(e.target.value)}
          placeholder="empty file"
        />
      )}
    </>
  );
}