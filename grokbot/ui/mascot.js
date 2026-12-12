/* ANTICODEX GROK BOT mascot - "Grokkit", original reactive flat-vector companion.
 * Inspired by interactive desktop companions (cursor tracking, multi-state behavior,
 * 3-poke annoyance quirk, notch/corner presence). Original ANTICODEX artwork -
 * SupaMaus is a trademark of Supamaus Software Pvt Ltd and is never copied here.
 * Honors prefers-reduced-motion.
 */
(function () {
  'use strict';
  var REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var COLORS = ['#d97706', '#0ea5e9', '#10b981', '#e11d48', '#6366f1', '#14b8a6', '#f59e0b', '#38bdf8'];

  function colorFor(id) {
    var h = 0, s = String(id || 'grok');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return COLORS[h % COLORS.length];
  }

  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = Math.max(0, Math.min(255, (n >> 16) + amt));
    var g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
    var b = Math.max(0, Math.min(255, (n & 0xff) + amt));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  var MOUTH = {
    idle: 'M25 46 Q32 49.5 39 46',
    greeting: 'M24 44.5 Q32 52.5 40 44.5',
    happy: 'M24 44.5 Q32 52.5 40 44.5',
    finished: 'M24 45 Q32 52 40 45',
    thinking: 'M27 47.5 L37 46.5',
    working: 'M26 47 Q32 49 38 47',
    upload: 'M28 48 Q32 45 36 48',
    annoyed: 'M25 49.5 Q32 44.5 39 49.5',
    error: 'M25 50 Q32 45 39 50',
    sleeping: 'M28 47.5 Q32 49 36 47.5'
  };

  function eyeGeom(state, blink) {
    if (state === 'sleeping') return { ry: 0.9, dy: 1.4, tilt: 0 };
    if (state === 'annoyed') return { ry: 2.2, dy: 0.4, tilt: 14 };
    if (state === 'greeting' || state === 'finished' || state === 'happy') return { ry: blink ? 0.8 : 3.2, dy: -0.6, tilt: 0 };
    if (state === 'thinking') return { ry: blink ? 0.8 : 3.0, dy: -1.4, tilt: 0 };
    return { ry: blink ? 0.7 : 3.4, dy: 0, tilt: 0 };
  }

  function mascotSVG(opts) {
    opts = opts || {};
    var color = opts.color || COLORS[0];
    var state = opts.state || 'idle';
    var pupil = opts.pupil || { x: 0, y: 0 };
    var blink = Boolean(opts.blink);
    var size = opts.size || 48;
    var uid = 'gk' + String(opts.id || '0').replace(/[^a-z0-9]/gi, '').slice(0, 8);
    var eg = eyeGeom(state, blink);
    var px = Math.max(-2.6, Math.min(2.6, Number(pupil.x) || 0));
    var py = Math.max(-2.2, Math.min(2.2, Number(pupil.y) || 0));
    var dark = shade(color, -45);
    var light = shade(color, 34);
    var mouth = MOUTH[state] || MOUTH.idle;
    var ringColor = state === 'error' || state === 'annoyed' ? '#f87171' : state === 'working' || state === 'thinking' ? '#fbbf24' : state === 'finished' || state === 'greeting' ? '#34d399' : color;
    var leftEye = '<g transform="translate(' + (24 + px).toFixed(2) + ',' + (34 + py + eg.dy).toFixed(2) + ') rotate(' + eg.tilt + ')"><ellipse rx="2.9" ry="' + eg.ry + '" fill="#f8fafc"/></g>';
    var rightEye = '<g transform="translate(' + (40 + px).toFixed(2) + ',' + (34 + py + eg.dy).toFixed(2) + ') rotate(' + (-eg.tilt) + ')"><ellipse rx="2.9" ry="' + eg.ry + '" fill="#f8fafc"/></g>';
    var badge = state === 'working' ? '<circle cx="51" cy="18" r="4" fill="#fbbf24"/>'
      : state === 'finished' ? '<circle cx="51" cy="18" r="4" fill="#34d399"/>'
      : state === 'error' || state === 'annoyed' ? '<circle cx="51" cy="18" r="4" fill="#f87171"/>'
      : '';

    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 64 64" role="img" aria-label="Grokkit mascot" class="grokkit-svg state-' + state + '">' +
      '<defs><linearGradient id="' + uid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="' + light + '"/><stop offset="100%" stop-color="' + dark + '"/></linearGradient></defs>' +
      '<path d="M32 6 L28 13 L36 13 Z" fill="' + ringColor + '"/>' +
      '<rect x="10" y="14" width="44" height="44" rx="15" fill="url(#' + uid + ')" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>' +
      '<rect x="15" y="24" width="34" height="19" rx="9" fill="#0c0e14" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>' +
      leftEye + rightEye +
      '<path d="' + mouth + '" fill="none" stroke="#f8fafc" stroke-width="2.1" stroke-linecap="round"/>' +
      badge +
      '</svg>';
  }

  function createMascot(el, opts) {
    opts = opts || {};
    var state = opts.state || 'idle';
    var color = opts.color || colorFor(opts.id || 'grok');
    var size = opts.size || 44;
    var pupil = { x: 0, y: 0 };
    var target = { x: 0, y: 0 };
    var blink = false;
    var pokes = 0;
    var pokeReset = null;
    var raf = null;

    function render() {
      if (!el) return;
      el.innerHTML = mascotSVG({ color: color, state: state, pupil: pupil, blink: blink, size: size, id: opts.id || 'ctrl' });
    }

    function onMove(e) {
      if (REDUCED || !el) return;
      var rect = el.getBoundingClientRect();
      if (!rect.width) return;
      var cx = rect.left + rect.width / 2;
      var cy = rect.top + rect.height / 2;
      var dx = (e.clientX - cx) / 140;
      var dy = (e.clientY - cy) / 140;
      target.x = Math.max(-2.6, Math.min(2.6, dx * 2.6));
      target.y = Math.max(-2.2, Math.min(2.2, dy * 2.2));
    }

    function onPoke() {
      pokes += 1;
      clearTimeout(pokeReset);
      if (pokes >= 3) {
        var prev = state;
        state = 'annoyed';
        render();
        if (typeof opts.onQuirk === 'function') opts.onQuirk('Hey - stop poking the visor, I am working here.');
        pokeReset = setTimeout(function () { pokes = 0; state = prev === 'annoyed' ? 'idle' : prev; render(); }, 2200);
      } else {
        state = 'greeting';
        render();
        pokeReset = setTimeout(function () { pokes = 0; if (state === 'greeting') { state = 'idle'; render(); } }, 1400);
      }
    }

    if (el) {
      el.style.cursor = 'pointer';
      el.title = 'Grokkit companion (click 3x to poke)';
      el.addEventListener('click', onPoke);
    }
    if (typeof window !== 'undefined' && !REDUCED) {
      window.addEventListener('pointermove', onMove, { passive: true });
      var tick = function () {
        var dx = target.x - pupil.x, dy = target.y - pupil.y;
        if (Math.abs(dx) > 0.04 || Math.abs(dy) > 0.04) {
          pupil.x += dx * 0.16;
          pupil.y += dy * 0.16;
          render();
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }

    var blinkTimer = REDUCED ? null : setInterval(function () {
      if (state === 'sleeping') return;
      blink = true; render();
      setTimeout(function () { blink = false; render(); }, 130);
    }, 4200);

    render();

    return {
      setState: function (next) { state = next || 'idle'; render(); },
      setColor: function (c) { color = c || color; render(); },
      destroy: function () {
        if (raf) cancelAnimationFrame(raf);
        if (blinkTimer) clearInterval(blinkTimer);
        if (typeof window !== 'undefined') window.removeEventListener('pointermove', onMove);
        if (el) el.removeEventListener('click', onPoke);
      }
    };
  }

  window.GrokkitMascot = { mascotSVG: mascotSVG, createMascot: createMascot, colorFor: colorFor };
  window.mascotSVG = mascotSVG;
  window.createMascot = createMascot;
  window.colorFor = colorFor;
})();
