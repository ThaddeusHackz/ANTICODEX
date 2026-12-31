import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

/**
 * Motion primitives for the ANTICODEX launch surface.
 *
 * Everything here degrades cleanly when:
 *  - the visitor prefers reduced motion (OS setting),
 *  - the visitor picks "Calm" in the nav motion toggle,
 *  - the environment has no matchMedia / IntersectionObserver / rAF (jsdom mount tests).
 *
 * Scroll updates write CSS custom properties directly to the DOM instead of
 * triggering React renders, so cinematic parallax costs no re-renders.
 */
const MotionCtx = createContext({ enabled: true, mode: 'cinematic', setMode: () => {}, toggleMode: () => {} });

export function useLandingMotion() {
  return useContext(MotionCtx);
}

export function MotionProvider({ children }) {
  const [osReduced, setOsReduced] = useState(false);
  const [mode, setMode] = useState(() => {
    try { return localStorage.getItem('acx_lp_motion') === 'calm' ? 'calm' : 'cinematic'; }
    catch { return 'cinematic'; }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setOsReduced(Boolean(mq.matches));
    const onChange = (e) => setOsReduced(Boolean(e.matches));
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  const chooseMode = (next) => {
    setMode(next);
    try { localStorage.setItem('acx_lp_motion', next); } catch { /* private mode */ }
  };
  const enabled = !osReduced && mode === 'cinematic';
  const toggleMode = () => chooseMode(mode === 'cinematic' ? 'calm' : 'cinematic');

  return (
    <MotionCtx.Provider value={{ enabled, mode: osReduced ? 'calm' : mode, osReduced, setMode: chooseMode, toggleMode }}>
      {children}
    </MotionCtx.Provider>
  );
}

/** Adds `.in` to `[data-reveal]` descendants as they enter the viewport. */
export function useReveal(rootRef, deps = []) {
  const { enabled } = useLandingMotion();
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const els = Array.from(root.querySelectorAll('[data-reveal]'));
    if (!els.length) return undefined;
    if (!enabled || typeof window.IntersectionObserver !== 'function') {
      els.forEach((el) => el.classList.add('in'));
      return undefined;
    }
    const io = new window.IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -5% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);
}

/**
 * One passive scroll listener for the whole page. Publishes:
 *   --lx-progress  0..1 page progress
 *   --lx-scroll    scrollY in px (for hero parallax)
 *   --lx-velocity  signed, clamped scroll velocity (for marquee speed)
 * Also toggles `.lx-active` on `[data-chapter]` elements.
 */
export function useScrollEngine() {
  const { enabled } = useLandingMotion();
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const root = document.documentElement;
    let ticking = false;
    let lastY = window.scrollY || 0;

    const update = () => {
      ticking = false;
      const y = window.scrollY || 0;
      const max = Math.max(1, (document.documentElement.scrollHeight || 0) - (window.innerHeight || 1));
      const progress = Math.min(1, Math.max(0, y / max));
      const velocity = Math.max(-3, Math.min(3, (y - lastY) / 90));
      lastY = y;
      root.style.setProperty('--lx-progress', String(progress));
      root.style.setProperty('--lx-scroll', `${y}px`);
      root.style.setProperty('--lx-velocity', String(enabled ? velocity : 0));

      const chapters = document.querySelectorAll('[data-chapter]');
      if (chapters.length && typeof window.innerHeight === 'number') {
        const marker = y + window.innerHeight * 0.38;
        let active = null;
        chapters.forEach((el) => {
          if (el.offsetTop <= marker) active = el.getAttribute('data-chapter');
        });
        document.querySelectorAll('[data-rail-for]').forEach((dot) => {
          dot.classList.toggle('lx-active', dot.getAttribute('data-rail-for') === active);
        });
      }
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(update);
      else update();
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [enabled]);
}

/** Pointer-tracking spotlight. Writes --mx / --my (in %) to the card element. */
export function SpotlightCard({ as: Tag = 'div', className = '', children, ...rest }) {
  const ref = useRef(null);
  const { enabled } = useLandingMotion();
  const move = (e) => {
    if (!enabled || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    if (!r.width || !r.height) return;
    ref.current.style.setProperty('--mx', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
    ref.current.style.setProperty('--my', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
    ref.current.classList.add('lx-lit');
  };
  const leave = () => ref.current?.classList.remove('lx-lit');
  return <Tag ref={ref} className={`lx-spot ${className}`.trim()} onPointerMove={move} onPointerLeave={leave} {...rest}>{children}</Tag>;
}

/** Magnetic pull on pointer hover. Uses CSS vars so inline styles stay token-safe. */
export function Magnetic({ as: Tag = 'a', className = '', children, ...rest }) {
  const ref = useRef(null);
  const { enabled } = useLandingMotion();
  const move = (e) => {
    if (!enabled || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dx = ((e.clientX - r.left) / r.width - 0.5) * 14;
    const dy = ((e.clientY - r.top) / r.height - 0.5) * 10;
    ref.current.style.setProperty('--tx', `${dx.toFixed(1)}px`);
    ref.current.style.setProperty('--ty', `${dy.toFixed(1)}px`);
  };
  const leave = () => {
    if (!ref.current) return;
    ref.current.style.setProperty('--tx', '0px');
    ref.current.style.setProperty('--ty', '0px');
  };
  return <Tag ref={ref} className={`lx-magnetic ${className}`.trim()} onPointerMove={move} onPointerLeave={leave} {...rest}>{children}</Tag>;
}

/** Count-up number that starts when scrolled into view. */
export function CountUp({ target, format = 'plain', suffix = '' }) {
  const ref = useRef(null);
  const { enabled } = useLandingMotion();
  const initial = format === 'comma' ? `${target.toLocaleString('en-US')}${suffix}` : `${target}${suffix}`;

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled || typeof window.IntersectionObserver !== 'function' || typeof window.requestAnimationFrame !== 'function') return undefined;
    const fmt = (n) => (format === 'comma' ? `${n.toLocaleString('en-US')}${suffix}` : `${n}${suffix}`);
    const io = new window.IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / 1250);
        const eased = 1 - Math.pow(1 - p, 4);
        el.textContent = fmt(Math.round(target * eased));
        if (p < 1) window.requestAnimationFrame(tick);
      };
      window.requestAnimationFrame(tick);
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [target, format, suffix, enabled]);

  return <b ref={ref} className="lx-tabular">{initial}</b>;
}

/** Global kinetic chrome: scroll progress, chapter rail, pointer aura. */
export function ChromeFX({ chapters }) {
  const { enabled } = useLandingMotion();
  const auraRef = useRef(null);
  const dotRef = useRef(null);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    if (!window.matchMedia('(pointer: fine)').matches) return undefined;
    let raf = 0;
    let x = -200; let y = -200; let ax = -200; let ay = -200;
    const onMove = (e) => {
      x = e.clientX; y = e.clientY;
      document.documentElement.classList.add('lx-pointer');
      if (!raf && typeof window.requestAnimationFrame === 'function') {
        raf = window.requestAnimationFrame(() => {
          raf = 0;
          ax += (x - ax) * 0.18;
          ay += (y - ay) * 0.18;
          if (auraRef.current) auraRef.current.style.transform = `translate3d(${ax.toFixed(1)}px, ${ay.toFixed(1)}px, 0) translate(-50%, -50%)`;
          if (dotRef.current) dotRef.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        });
      }
    };
    const onLeave = () => document.documentElement.classList.remove('lx-pointer');
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      if (raf && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf);
      document.documentElement.classList.remove('lx-pointer');
    };
  }, [enabled]);

  return (
    <>
      <div className="lx-progress" aria-hidden="true"><span /></div>
      <nav className="lx-rail" aria-label="Chapter navigation">
        {chapters.map(([id, label]) => (
          <a key={id} href={`#${id}`} data-rail-for={id} aria-label={label} title={label}>
            <i /><em>{label}</em>
          </a>
        ))}
      </nav>
      {enabled && (
        <div className="lx-aura" aria-hidden="true">
          <div className="lx-aura-glow" ref={auraRef} />
          <div className="lx-aura-dot" ref={dotRef} />
        </div>
      )}
    </>
  );
}

/** Copy-to-clipboard button with feedback. */
export function CopyBtn({ text, label = 'copy' }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
      else throw new Error('no clipboard');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      } catch { /* no-op */ }
    }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  };
  return (
    <button type="button" className={`lx-copy${done ? ' lx-done' : ''}`} onClick={copy} aria-label={`Copy ${text}`}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
      {label ? <em>{done ? 'copied' : label}</em> : null}
    </button>
  );
}
