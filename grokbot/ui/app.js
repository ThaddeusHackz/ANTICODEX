/* ANTICODEX GROK BOT - messenger client. A thin, dependency-free UI over the
   bridge's `grokbot` action. Sessions persist on disk (shared with the CLI). */
(function () {
  'use strict';

  // --- state ---------------------------------------------------------------
  var S = {
    sessions: [], activeId: null, messages: [], target: null,
    models: [], busy: false, panelOpen: true, persona: '', modelOverride: null
  };
  var headMascot = null, welcomeMascot = null;

  // --- dom -----------------------------------------------------------------
  var $ = function (id) { return document.getElementById(id); };

  // --- rendering -----------------------------------------------------------
  function renderBots() {
    var list = $('botList'); list.innerHTML = '';
    if (!S.sessions.length) {
      var empty = document.createElement('div');
      empty.style.cssText = 'padding:18px 12px;color:var(--ink-3);font-size:12.5px;text-align:center';
      empty.textContent = 'No bots yet. Create one to start talking.';
      list.appendChild(empty); return;
    }
    S.sessions.forEach(function (s) {
      var b = document.createElement('button');
      b.className = 'bot-item' + (s.id === S.activeId ? ' active' : '');
      b.setAttribute('role', 'listitem');
      var name = s.name || s.preview || 'New bot';
      b.innerHTML =
        '<span class="bot-avatar">' + window.Mascot.svg({ color: botColor(s.id), state: s.id === S.activeId ? 'idle' : 'sleeping', id: 'a' + s.id }) + '</span>' +
        '<span class="bot-text"><span class="bot-name">' + esc(name) + '</span>' +
        '<span class="bot-preview">' + esc(s.preview || (s.target || 'demo core')) + '</span></span>' +
        '<span class="bot-turns">' + (s.turns || 0) + '</span>';
      b.onclick = function () { selectBot(s.id); };
      list.appendChild(b);
    });
  }

  function renderHead() {
    var s = activeSession();
    var name = s ? (s.name || 'New bot') : 'ANTICODEX GROK BOT';
    $('headName').textContent = name;
    var t = S.target;
    $('headSub').textContent = t ? (t.source === 'demo' ? 'demo core · add a key for real answers' : t.ref) : 'your own team of AI bots';
    var chip = $('modelChip');
    chip.textContent = t ? (t.source === 'demo' ? 'demo core' : t.ref) : 'model';
    chip.classList.toggle('demo', !!t && t.source === 'demo');
    // head mascot
    var hm = $('headMascot');
    if (headMascot) headMascot.destroy();
    headMascot = window.Mascot.create(hm, { color: botColor(S.activeId || 'grok'), state: S.busy ? 'thinking' : 'idle' });
  }

  function bubbleRow(role, html, opts) {
    opts = opts || {};
    var row = document.createElement('div');
    row.className = 'msg-row ' + role;
    var av = '';
    if (role === 'bot') av = '<span class="msg-avatar">' + window.Mascot.svg({ color: botColor(S.activeId || 'grok'), state: opts.state || 'idle', id: 'b' + Math.random().toString(36).slice(2, 7) }) + '</span>';
    row.innerHTML = av + '<div class="bubble' + (opts.error ? ' error' : '') + '">' + html + '</div>';
    return row;
  }

  function renderMessages() {
    var box = $('messages'); box.innerHTML = '';
    if (welcomeMascot) { welcomeMascot.destroy(); welcomeMascot = null; }
    var visible = S.messages.filter(function (m) { return m.role !== 'system'; });
    if (!visible.length) { renderWelcome(box); return; }
    visible.forEach(function (m) {
      box.appendChild(bubbleRow(m.role === 'user' ? 'user' : 'bot', md(m.content)));
    });
    if (S.busy) {
      var t = bubbleRow('bot', '<span class="typing"><i></i><i></i><i></i></span>', { state: 'thinking' });
      t.id = 'typingRow'; box.appendChild(t);
    }
    box.scrollTop = box.scrollHeight;
  }

  function renderWelcome(box) {
    var w = document.createElement('div');
    w.className = 'welcome';
    w.innerHTML =
      '<div class="stage" id="welcomeStage"></div>' +
      '<h2>Your own AI bot, on your key</h2>' +
      '<p>Every bot here is a real model with its own memory. Add an xAI key for Grok, use any provider you have configured, or explore in demo mode.</p>' +
      '<div class="suggestions">' +
        '<button class="suggest">What can you do?</button>' +
        '<button class="suggest">Explain a rollout in one paragraph</button>' +
        '<button class="suggest">Write a haiku about compilers</button>' +
      '</div>';
    box.appendChild(w);
    welcomeMascot = window.Mascot.create($('welcomeStage'), { color: botColor(S.activeId || 'grok'), state: 'happy' });
    w.querySelectorAll('.suggest').forEach(function (b) {
      b.onclick = function () { $('input').value = b.textContent; send(); };
    });
  }

  function renderPanel() {
    var body = $('panelBody');
    var s = activeSession();
    var t = S.target;
    var modelOpts = S.models.map(function (m) {
      var sel = t && t.ref === m.ref ? ' selected' : '';
      return '<option value="' + esc(m.ref) + '"' + sel + '>' + esc(m.provider + ' · ' + m.label) + (m.configured ? '' : ' (needs key)') + '</option>';
    }).join('');
    body.innerHTML =
      '<div class="field"><label for="botName">Bot name</label>' +
        '<input id="botName" maxlength="80" placeholder="Name this bot" value="' + esc(s ? (s.name || '') : '') + '"' + (s ? '' : ' disabled') + ' />' +
        '<div class="hint">' + (s ? 'Saved with the session.' : 'Send a first message to create the bot.') + '</div></div>' +
      '<div class="field"><label for="modelSelect">Model</label>' +
        '<select id="modelSelect"><option value="">Auto (key routing)</option>' + modelOpts + '</select>' +
        '<div class="hint">Auto: your xAI key first, then any configured provider, then the demo core.</div></div>' +
      '<div class="panel-section">Connection</div>' +
      '<div class="fact"><span class="k">Routing</span><span class="v">' + esc(t ? t.source : '-') + '</span></div>' +
      '<div class="fact"><span class="k">Target</span><span class="v">' + esc(t ? t.ref : '-') + '</span></div>' +
      (s ? '<div class="fact"><span class="k">Session</span><span class="v">' + esc(s.id) + '</span></div>' +
           '<div class="fact"><span class="k">Turns</span><span class="v">' + (s.turns || 0) + '</span></div>' : '') +
      '<div class="panel-section">Add a key</div>' +
      '<div class="field"><label for="keyEnv">Provider key slot</label>' +
        '<select id="keyEnv">' +
          '<option value="XAI_API_KEY">xAI (Grok) - XAI_API_KEY</option>' +
          '<option value="NVIDIA_API_KEY">NVIDIA NIM - NVIDIA_API_KEY</option>' +
          '<option value="OPENAI_API_KEY">OpenAI - OPENAI_API_KEY</option>' +
          '<option value="ANTHROPIC_API_KEY">Anthropic - ANTHROPIC_API_KEY</option>' +
          '<option value="GEMINI_API_KEY">Gemini - GEMINI_API_KEY</option>' +
          '<option value="DEEPSEEK_API_KEY">DeepSeek - DEEPSEEK_API_KEY</option>' +
        '</select></div>' +
      '<div class="field"><label for="keyVal">API key</label>' +
        '<input id="keyVal" type="password" placeholder="paste key - write-only, never echoed" autocomplete="off" />' +
        '<div class="hint">Stored on this machine only. The next message proves it works.</div></div>' +
      '<button class="btn primary block" id="saveKey">Save key</button>' +
      (s ? '<div class="panel-section">This bot</div>' +
        '<button class="btn block" id="renameBot" style="margin-bottom:8px">Save name</button>' +
        '<button class="btn block" id="clearBot" style="margin-bottom:8px">Clear conversation</button>' +
        '<button class="btn danger block" id="deleteBot">Delete bot</button>' : '') +
      '<div class="panel-section">Persona</div>' +
      '<div style="font-size:12px;color:var(--ink-2);line-height:1.5">' + esc(S.persona || '') + '</div>';

    var ms = $('modelSelect');
    if (ms) ms.onchange = function () { setModel(ms.value || null); };
    var sk = $('saveKey');
    if (sk) sk.onclick = function () {
      var env = $('keyEnv').value, val = $('keyVal').value;
      if (!val.trim()) { toast('Paste a key first'); return; }
      sk.disabled = true; sk.textContent = 'Saving…';
      api('key', { key_env: env, value: val }).then(function (r) {
        sk.disabled = false; sk.textContent = 'Save key';
        if (r.ok) { $('keyVal').value = ''; toast(r.message || 'Key saved'); refreshState(); }
        else toast(r.error || 'Could not save key');
      }).catch(function () { sk.disabled = false; sk.textContent = 'Save key'; toast('Save failed'); });
    };
    var rn = $('renameBot');
    if (rn) rn.onclick = function () {
      var name = $('botName').value.trim();
      if (!name) { toast('Give the bot a name'); return; }
      api('rename', { session_id: S.activeId, name: name }).then(function (r) {
        if (r.ok) { toast('Renamed'); refreshState(); } else toast(r.error || 'Rename failed');
      });
    };
    var cl = $('clearBot');
    if (cl) cl.onclick = function () {
      api('clear', { session_id: S.activeId }).then(function (r) {
        if (r.ok) { S.messages = [{ role: 'system', content: S.persona }]; renderMessages(); toast('Conversation cleared'); refreshState(); }
        else toast(r.error || 'Clear failed');
      });
    };
    var del = $('deleteBot');
    if (del) del.onclick = function () {
      if (!confirm('Delete this bot and its conversation? This cannot be undone.')) return;
      api('delete', { session_id: S.activeId }).then(function () {
        S.activeId = null; S.messages = []; toast('Bot deleted');
        refreshState().then(function () { if (S.sessions.length) selectBot(S.sessions[0].id); else renderAll(); });
      });
    };
  }

  function renderAll() { renderBots(); renderHead(); renderMessages(); renderPanel(); }

  // --- actions -------------------------------------------------------------
  function refreshState() {
    return api('state', { model: S.modelOverride || null }).then(function (r) {
      if (r.ok) {
        S.sessions = r.sessions || []; S.target = r.target; S.persona = r.persona || '';
        $('connDot').className = 'dot ok'; $('connLabel').textContent = 'local · v' + (r.version || '');
      } else {
        $('connDot').className = 'dot err'; $('connLabel').textContent = r.error || 'offline';
      }
      renderBots(); renderHead(); renderPanel();
      return r;
    }).catch(function () {
      $('connDot').className = 'dot err'; $('connLabel').textContent = 'bridge offline';
    });
  }

  function selectBot(id) {
    S.activeId = id;
    api('load', { session_id: id }).then(function (r) {
      S.messages = (r.ok && r.session && r.session.messages) ? r.session.messages : [{ role: 'system', content: S.persona }];
      renderAll();
      if (window.innerWidth <= 820) $('app').classList.add('side-collapsed');
    }).catch(function () { S.messages = []; renderAll(); });
  }

  function newBot() {
    S.activeId = null;
    S.messages = [{ role: 'system', content: S.persona }];
    renderAll();
    $('input').focus();
    if (window.innerWidth <= 820) $('app').classList.add('side-collapsed');
  }

  function setModel(ref) {
    S.modelOverride = ref || null;
    refreshState().then(function () { toast(ref ? 'Model set to ' + ref : 'Auto key routing'); });
  }

  function send() {
    var input = $('input');
    var text = input.value.trim();
    if (!text || S.busy) return;
    input.value = ''; input.style.height = 'auto';
    S.messages.push({ role: 'user', content: text });
    S.busy = true; renderMessages(); renderHead();
    $('send').disabled = true;
    api('chat', { message: text, session_id: S.activeId, model: S.modelOverride || null }).then(function (r) {
      S.busy = false; $('send').disabled = false;
      if (r.ok) {
        S.activeId = r.session_id;
        S.messages.push({ role: 'assistant', content: r.text });
        if (r.demo) $('composerHint').textContent = 'Demo core answer - add a key in the bot panel for real model output.';
        else $('composerHint').textContent = '';
        renderMessages();
        refreshState().then(function () { renderHead(); });
        if (headMascot) { headMascot.setState('happy'); setTimeout(function () { if (headMascot) headMascot.setState('idle'); }, 1400); }
      } else {
        S.messages.push({ role: 'assistant', content: '⚠ ' + (r.error || 'The model did not answer.') + (r.fix ? '\n' + r.fix : ''), _error: true });
        renderMessages();
        var rows = $('messages').querySelectorAll('.msg-row.bot .bubble');
        if (rows.length) rows[rows.length - 1].classList.add('error');
        if (headMascot) { headMascot.setState('error'); setTimeout(function () { if (headMascot) headMascot.setState('idle'); }, 1600); }
        refreshState();
      }
    }).catch(function (e) {
      S.busy = false; $('send').disabled = false;
      S.messages.push({ role: 'assistant', content: '⚠ Could not reach the bridge: ' + e.message, _error: true });
      renderMessages();
    });
  }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // Markdown-lite: escape first, then fenced code (linear split, no regex
  // backtracking), inline code, bold. No raw HTML.
  function md(s) {
    var parts = esc(s).split('```');
    for (var i = 0; i < parts.length; i++) {
      if (i % 2 === 1 && i < parts.length - 1) {
        var block = parts[i];
        var nl = block.indexOf('\n');
        var code = nl >= 0 ? block.slice(nl + 1) : block;
        parts[i] = '<pre><button type="button" class="code-copy" data-copy="1">Copy</button><code>' + code + '</code></pre>';
      } else {
        parts[i] = parts[i]
          .replace(/`([^`\n]+)`/g, '<code>$1</code>')
          .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
      }
    }
    return parts.join('');
  }
  function fmtTime(iso) {
    if (!iso) return '';
    var d = new Date(iso), now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  function activeSession() { return S.sessions.find(function (s) { return s.id === S.activeId; }) || null; }
  function botColor(id) { return window.Mascot.colorFor(id); }

  // --- bridge --------------------------------------------------------------
  function api(op, extra) {
    var body = Object.assign({ action: 'grokbot', op: op }, extra || {});
    return fetch('/api/bridge', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); });
  }
  function loadModels() {
    return fetch('/api/bridge', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'models' })
    }).then(function (r) { return r.json(); }).then(function (r) {
      var list = [];
      (r.providers || []).forEach(function (p) {
        (p.models || []).forEach(function (m) {
          list.push({ ref: p.id + '::' + (m.id || m), label: (m.label || m.id || m), provider: p.name || p.id, configured: p.configured });
        });
      });
      S.models = list;
      return list;
    }).catch(function () { S.models = []; return []; });
  }

  // --- export --------------------------------------------------------------
  function exportChat() {
    var turns = S.messages.filter(function (m) { return m.role !== 'system'; });
    if (!turns.length) return;
    var s = activeSession();
    var text = '# ' + ((s && s.name) || 'GROK BOT chat') + '\n\n' + turns.map(function (m) {
      return (m.role === 'user' ? '**You:** ' : '**Bot:** ') + m.content;
    }).join('\n\n');
    var url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    var a = document.createElement('a'); a.href = url; a.download = 'grokbot-chat.md'; a.click();
    URL.revokeObjectURL(url);
  }

  // --- init ----------------------------------------------------------------
  function init() {
    // brand mark = the v4 ANTICODEX "a·c" squircle mark (the Grokkit mascot
    // stays where the personality belongs: the chat header and empty states)
    $('brandMark').innerHTML = '<img src="/acx-mark.svg" alt="ANTICODEX" draggable="false" />';

    $('newBot').onclick = newBot;
    $('exportChat').onclick = exportChat;
    $('botSearch').addEventListener('input', function () {
      var q = this.value.trim().toLowerCase();
      Array.prototype.forEach.call($('botList').children, function (el) { el.hidden = !!q && el.textContent.toLowerCase().indexOf(q) < 0; });
    });
    $('send').onclick = send;
    $('togglePanel').onclick = function () { $('app').classList.toggle('panel-closed'); };
    $('closePanel').onclick = function () { $('app').classList.add('panel-closed'); };
    $('collapseSide').onclick = function () { $('app').classList.add('side-collapsed'); };
    $('openSide').onclick = function () { $('app').classList.remove('side-collapsed'); };
    $('modelChip').onclick = function () { $('app').classList.remove('panel-closed'); var ms = $('modelSelect'); if (ms) ms.focus(); };

    var input = $('input');
    input.addEventListener('input', function () {
      input.style.height = 'auto';
      input.style.height = Math.min(160, input.scrollHeight) + 'px';
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });

    // File → New Bot from the Electron menu
    if (window.anticodexGrokBot && window.anticodexGrokBot.onNewBot) window.anticodexGrokBot.onNewBot(newBot);

    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest && e.target.closest('.code-copy');
      if (!btn) return;
      var code = btn.parentElement && btn.parentElement.querySelector('code');
      if (!code || !navigator.clipboard) return;
      navigator.clipboard.writeText(code.textContent || '').then(function () {
        btn.textContent = 'Copied';
        setTimeout(function () { btn.textContent = 'Copy'; }, 1400);
      });
    });

    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); newBot(); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') { e.preventDefault(); exportChat(); }
      else if ((e.metaKey || e.ctrlKey) && e.key === ',') { e.preventDefault(); $('app').classList.toggle('panel-closed'); }
      else if (e.key === 'Escape' && window.innerWidth <= 1080) { $('app').classList.add('panel-closed'); }
    });

    // start collapsed-panel on small screens
    if (window.innerWidth <= 1080) $('app').classList.add('panel-closed');
    if (window.innerWidth <= 820) $('app').classList.add('side-collapsed');

    loadModels().then(refreshState).then(function () {
      if (S.sessions.length) selectBot(S.sessions[0].id);
      else { S.messages = [{ role: 'system', content: S.persona }]; renderAll(); }
    });
  }

  window.addEventListener('DOMContentLoaded', init);
})();
