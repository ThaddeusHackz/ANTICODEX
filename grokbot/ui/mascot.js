/* ANTICODEX GROK BOT mascot — "Grokkit", an original chip-bot character.
 *
 * A rounded-hexagon chip with a caret antenna (a nod to the ANTICODEX caret "A"),
 * LED visor eyes that track the pointer and blink, and a mouth that changes with
 * the bot's state. This is original ANTICODEX artwork: the openmausbot project's
 * SupaMaus is a trademark of Supamaus Software Pvt Ltd, so we borrow the
 * *technique* (generated inline SVG + a shared motion clock + role-aware states),
 * never the character. Reduced-motion is respected.
 *
 * Two entry points:
 *   mascotSVG({color,state,id})  → static SVG string (sidebar/avatar use)
 *   createMascot(el,{color})     → animated controller (head + welcome stage)
 */
(function () {
  'use strict';

  var REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Identity palette — each bot gets a stable color from its session id.
  var COLORS = ['#6c8cff', '#22d3ee', '#34d399', '#fbbf24', '#f87171', '#a78bfa',
                '#f472b6', '#38bdf8', '#4ade80', '#fb923c', '#c084fc', '#2dd4bf'];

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

  // Rounded-hexagon chip body, centered ~ (32,36) in a 64 viewBox.
  var BODY = 'M32 12 L48 21 Q52 23 52 28 L52 44 Q52 49 48 51 L32 60 Q32 60 32 60 L16 51 Q12 49 12 44 L12 28 Q12 23 16 21 Z';

  // Mouth geometry per state (a path in the lower face).
  var MOUTH = {
    idle:    'M26 46 Q32 49 38 46',
    happy:   'M25 45 Q32 52 39 45',
    thinking:'M27 47 L37 47',
    working: 'M26 46 Q32 50 38 46',
    error:   'M26 49 Q32 45 38 49',
    sleeping:'M28 47 Q32 49 36 47'
  };

  function eyeState(state) {
    if (state === 'sleeping') return { open: 0.08, dy: 1 };
    if (state === 'error') return { open: 1, dy: 0 };
    if (state === 'thinking') return { open: 1, dy: -1.5 };
    return { open: 1, dy: 0 };
  }

  /** Static SVG string. `pupil` is a {x,y} offset for gaze; `blink` scales eyes. */
  function mascotSVG(opts) {
    opts = opts || {};
    var color = opts.color || COLORS[0];
    var state = opts.state || 'idle';
    var id = opts.id || ('m' + Math.random().toString(36).slice(2, 8));
    var pupil = opts.pupil || { x: 0, y: 0 };
    var blink = opts.blink == null ? 1 : opts.blink;
    var es = eyeState(state);
    var open = es.open * blink;
    var dark = shade(color, -70);
    var light = shade(color, 40);
    var antennaGlow = (state === 'thinking' || state === 'working') ? 1 : 0.45;
    var cheek = state === 'happy' ? 1 : 0;
    var eyeH = 9 * open;
    var eyeY = 30 + es.dy + (9 - eyeH) / 2;
    var pz = state === 'sleeping' ? 0 : 1;

    return '' +
'<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Grokkit mascot">' +
  '<defs>' +
    '<linearGradient id="g' + id + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="' + light + '"/>' +
      '<stop offset="100%" stop-color="' + color + '"/>' +
    '</linearGradient>' +
  '</defs>' +
  // caret antenna
  '<path d="M27 12 L32 5 L37 12" fill="none" stroke="' + color + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="' + antennaGlow + '"/>' +
  '<circle cx="32" cy="5" r="2.1" fill="' + light + '" opacity="' + antennaGlow + '"/>' +
  // body
  '<path d="' + BODY + '" fill="url(#g' + id + ')" stroke="' + dark + '" stroke-width="1.4"/>' +
  '<path d="' + BODY + '" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="0.8" transform="translate(0,-0.6)"/>' +
  // visor plate
  '<rect x="18" y="26" width="28" height="16" rx="7" fill="' + dark + '" opacity="0.55"/>' +
  // eyes (LED)
  '<g>' +
    '<rect x="22" y="' + eyeY.toFixed(2) + '" width="6.5" height="' + eyeH.toFixed(2) + '" rx="3" fill="#eaf6ff"/>' +
    '<rect x="35.5" y="' + eyeY.toFixed(2) + '" width="6.5" height="' + eyeH.toFixed(2) + '" rx="3" fill="#eaf6ff"/>' +
    (pz ? '<circle cx="' + (25.2 + pupil.x).toFixed(2) + '" cy="' + (30.5 + es.dy + pupil.y).toFixed(2) + '" r="1.7" fill="' + dark + '"/>' +
          '<circle cx="' + (38.7 + pupil.x).toFixed(2) + '" cy="' + (30.5 + es.dy + pupil.y).toFixed(2) + '" r="1.7" fill="' + dark + '"/>' : '') +
  '</g>' +
  // cheeks
  (cheek ? '<circle cx="19" cy="42" r="2.4" fill="' + light + '" opacity="0.6"/><circle cx="45" cy="42" r="2.4" fill="' + light + '" opacity="0.6"/>' : '') +
  // mouth
  '<path d="' + (MOUTH[state] || MOUTH.idle) + '" fill="none" stroke="' + dark + '" stroke-width="2" stroke-linecap="round"/>' +
  // sleeping z
  (state === 'sleeping' ? '<text x="47" y="20" font-size="9" fill="' + light + '" font-family="sans-serif" opacity="0.8">z</text>' : '') +
'</svg>';
  }

  // --- shared motion clock -------------------------------------------------
  var subs = new Set();
  var running = false;
  function tick(t) {
    subs.forEach(function (fn) { try { fn(t); } catch (e) { /* keep the clock alive */ } });
    if (subs.size) requestAnimationFrame(tick); else running = false;
  }
  function subscribe(fn) {
    subs.add(fn);
    if (!running && !REDUCED) { running = true; requestAnimationFrame(tick); }
    return function () { subs.delete(fn); };
  }

  /** Animated controller for one mascot instance. */
  function createMascot(el, opts) {
    opts = opts || {};
    var color = opts.color || COLORS[0];
    var state = opts.state || 'idle';
    var id = 'm' + Math.random().toString(36).slice(2, 8);
    var pupil = { x: 0, y: 0 }, target = { x: 0, y: 0 };
    var blink = 1, nextBlink = performance.now() + 1800 + Math.random() * 2600;
    var bob = 0, born = performance.now();
    var pointer = null;

    function draw() { el.innerHTML = mascotSVG({ color: color, state: state, id: id, pupil: pupil, blink: blink }); }
    draw();

    if (REDUCED) {
      return { setState: function (s) { state = s; draw(); }, setColor: function (c) { color = c; draw(); }, destroy: function () {} };
    }

    function onMove(e) { pointer = { x: e.clientX, y: e.clientY }; }
    window.addEventListener('pointermove', onMove, { passive: true });

    var unsub = subscribe(function (t) {
      // gaze: ease pupils toward the pointer, clamped to a small travel
      if (pointer) {
        var r = el.getBoundingClientRect();
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var dx = (pointer.x - cx) / Math.max(1, r.width), dy = (pointer.y - cy) / Math.max(1, r.height);
        target.x = Math.max(-1.6, Math.min(1.6, dx * 3.2));
        target.y = Math.max(-1.2, Math.min(1.4, dy * 2.6));
      }
      pupil.x += (target.x - pupil.x) * 0.12;
      pupil.y += (target.y - pupil.y) * 0.12;
      // blink
      if (t > nextBlink) { blink = 0.1; if (t > nextBlink + 120) { blink = 1; nextBlink = t + 1800 + Math.random() * 3200; } }
      // gentle bob (only when idle/happy)
      bob = (state === 'idle' || state === 'happy') ? Math.sin((t - born) / 620) * 1.1 : 0;
      el.style.transform = 'translateY(' + bob.toFixed(2) + 'px)';
      draw();
    });

    return {
      setState: function (s) { state = s; draw(); },
      setColor: function (c) { color = c; draw(); },
      destroy: function () { unsub(); window.removeEventListener('pointermove', onMove); }
    };
  }

  window.Mascot = { svg: mascotSVG, create: createMascot, colorFor: colorFor, COLORS: COLORS };
})();
