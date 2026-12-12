// Chat history already has a dedicated search control in the sidebar.
// Mount the tools disclosure inside the active (lazy-loaded) chat composer.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';

function ToolDisclosure() {
  const [expanded, setExpanded] = useState(false);
  return <button type="button" className="workbench-tools" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 7h8m5 0h5M3 17h3m5 0h10"/><circle cx="13.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/></svg>Tools</button>;
}

export default function ComposerControls() {
  const {pathname} = useLocation();
  const [bar, setBar] = useState(null);
  useEffect(() => {
    if (!['/', '/chat'].includes(pathname)) { setBar(null); return; }
    const root = document.getElementById('root');
    const sync = () => setBar(root.querySelector('.chat-wrap .composer-bar'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, {childList:true, subtree:true});
    return () => observer.disconnect();
  }, [pathname]);
  return bar ? createPortal(<ToolDisclosure />, bar) : null;
}
