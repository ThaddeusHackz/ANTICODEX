// Only an authenticated *origin* is trusted to display web content. This window
// has no native preload; the two workspace modes intentionally do not share data.
export function accountDestination(site, intent) {
  const u = new URL(site);
  if (u.protocol !== 'https:' || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw new Error('Expected an HTTPS site origin');
  if (!['login','signup'].includes(intent)) throw new Error('Unknown intent');
  return new URL(intent === 'login' ? '/' : '/signup', u).href;
}
export function allowAccountNavigation(raw, origin) {
  try { const u = new URL(raw); return u.protocol === 'https:' && u.origin === origin && !u.username && !u.password; } catch { return false; }
}
export function createAccountWindow({BrowserWindow, owner, localOrigin, site}) {
  let panel = null;
  return async (event, intent) => {
    const parent = owner(); const local = localOrigin();
    let allowed = false;
    try { allowed = !!(parent && local && event.sender === parent.webContents && event.senderFrame && event.senderFrame === parent.webContents.mainFrame && new URL(event.senderFrame.url).origin === new URL(local).origin); } catch { /* deny */ }
    if (!allowed) return {ok:false,error:'Use the account button in the bundled desktop app.'};
    let dest; try { dest = accountDestination(site,intent); } catch { return {ok:false,error:'The account site is not configured correctly.'}; }
    const origin = new URL(dest).origin;
    if (!panel || panel.isDestroyed()) {
      const w = new BrowserWindow({parent, width:1120, height:800, title:'ANTICODEX · Online workspace', autoHideMenuBar:true, webPreferences:{partition:'persist:anticodex-online-v1',sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,webviewTag:false}});
      panel = w;
      const wc=w.webContents; const guard=(e,url)=>{if(!allowAccountNavigation(url,origin))e.preventDefault();};
      wc.on('will-navigate',guard); wc.on('will-redirect',guard); wc.setWindowOpenHandler(()=>({action:'deny'}));
      wc.session.setPermissionRequestHandler((_a,_b,cb)=>cb(false)); wc.session.setPermissionCheckHandler(()=>false);
      w.once('closed',()=>{if(panel===w)panel=null;});
    }
    const w=panel;
    try { await w.loadURL(dest); if(!w.isDestroyed())w.focus(); return {ok:true}; }
    catch { if(!w.isDestroyed())w.close(); return {ok:false,error:'Online workspace unavailable. Try again when online, or choose the device-only account.'}; }
  };
}
