/* ANTICODEX GROK BOT Companion Bar: Live States, ElevenLabs Voice Mode,
 * Compact Peek Mode & Universal API Tools (/api/v4). */
(function () {
  'use strict';

  function initCompanionBar() {
    var host = document.getElementById('companionBar');
    if (!host) return;
    var stateRow = host.querySelector('#statePills');
    var voiceBtn = host.querySelector('#voiceSpeakBtn');
    var peekBtn = host.querySelector('#peekToggleBtn');
    var toolSelect = host.querySelector('#gbToolSelect');
    var toolInput = host.querySelector('#gbToolInput');
    var toolRun = host.querySelector('#gbToolRun');
    var toolOut = host.querySelector('#gbToolOut');
    var audioSlot = host.querySelector('#gbAudioSlot');

    if (stateRow) {
      stateRow.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-state]');
        if (!btn) return;
        var st = btn.getAttribute('data-state');
        stateRow.querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        var head = document.getElementById('headMascot');
        if (head && window.mascotSVG) {
          head.innerHTML = window.mascotSVG({ state: st, size: 38, id: 'head' });
        }
      });
    }

    if (peekBtn) {
      peekBtn.addEventListener('click', function () {
        document.body.classList.toggle('peek-mode');
        peekBtn.classList.toggle('active', document.body.classList.contains('peek-mode'));
      });
    }

    if (voiceBtn) {
      voiceBtn.addEventListener('click', async function () {
        var msgs = document.querySelectorAll('#messages .msg.assistant, #messages .bubble');
        var last = msgs.length ? msgs[msgs.length - 1].textContent.trim() : 'Grokkit companion is online and ready.';
        voiceBtn.disabled = true;
        voiceBtn.textContent = 'Speaking…';
        try {
          var res = await fetch('/api/v4', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'universal_tools', op: 'run', name: 'voice_tts_elevenlabs', args: { text: last.slice(0, 600) } })
          });
          var data = await res.json();
          if (data && data.ok && data.audio_url && audioSlot) {
            audioSlot.innerHTML = '<audio controls autoplay src="' + data.audio_url + '"></audio>';
          } else if (toolOut) {
            toolOut.hidden = false;
            toolOut.textContent = (data && data.error) || 'Voice synthesis unavailable';
          }
        } catch (err) {
          if (toolOut) { toolOut.hidden = false; toolOut.textContent = String(err.message || err); }
        } finally {
          voiceBtn.disabled = false;
          voiceBtn.textContent = 'Voice';
        }
      });
    }

    if (toolRun && toolSelect) {
      toolRun.addEventListener('click', async function () {
        var name = toolSelect.value;
        var q = (toolInput && toolInput.value.trim()) || '';
        var args = name === 'finance_quote_finnhub' ? { symbol: (q || 'NVDA').toUpperCase() }
          : name === 'weather_current_openweather' ? { city: q || 'Accra', units: 'metric' }
          : name === 'fires_satellite_nasa_firms' ? { area: q || 'world', day_range: 1, limit: 6 }
          : { query: q || 'AI news 2026', max_results: 4 };
        toolRun.disabled = true;
        try {
          var res = await fetch('/api/v4', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'universal_tools', op: 'run', name: name, args: args })
          });
          var data = await res.json();
          if (toolOut) {
            toolOut.hidden = false;
            toolOut.textContent = JSON.stringify(data, null, 2).slice(0, 2000);
          }
        } catch (err) {
          if (toolOut) { toolOut.hidden = false; toolOut.textContent = String(err.message || err); }
        } finally {
          toolRun.disabled = false;
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initCompanionBar);
  else initCompanionBar();
})();
