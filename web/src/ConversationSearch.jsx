import React, { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { loadThreads } from './lib/state.jsx';

export default function ConversationSearch() {
  const route = useLocation();
  const navigate = useNavigate();
  const dialog = useRef(null);
  const [query, setQuery] = useState('');
  const [threads, setThreads] = useState([]);
  if (!['/', '/chat'].includes(route.pathname)) return null;
  const term = query.trim().toLocaleLowerCase();
  const matches = threads.filter(t => t?.id && ([t.title, ...(t.messages || []).map(m => m?.content)].some(s => typeof s === 'string' && s.toLocaleLowerCase().includes(term))));
  return <aside className="history-search" aria-label="Conversation history">
    <button type="button" onClick={() => { setThreads(loadThreads() || []); setQuery(''); dialog.current.showModal(); }}>Search chats</button>
    <dialog ref={dialog} aria-labelledby="history-title">
      <header><h2 id="history-title">Search chats</h2><form method="dialog"><button>Close</button></form></header>
      <label>Search conversations on this device<input autoFocus type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <ul>{matches.slice(0, 50).map(t => <li key={t.id}><button onClick={() => { dialog.current.close(); navigate('/chat?thread=' + encodeURIComponent(t.id)); }}>{t.title || 'Untitled chat'}</button></li>)}</ul>
      {!matches.length && <p role="status">{threads.length ? 'No matching conversations.' : 'No saved conversations on this device.'}</p>}
    </dialog>
  </aside>;
}
