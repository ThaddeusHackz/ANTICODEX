import React, { createContext, useContext, useEffect, useState } from 'react';
import Icon from './Icon.jsx';

/**
 * Motion layer for the signed-in workspace.
 *
 * The public landing gets its cinema from `landing-motion.jsx`; this is the same
 * idea for the app shell, scoped so the workspace stays fast and legible:
 *
 *  - one provider decides whether motion is on (OS setting wins, then the
 *    visitor's persisted Cinematic/Calm choice),
 *  - scroll and pointer effects write DOM classes instead of React state,
 *  - every animation is decorative: with motion off, nothing is lost but the
 *    movement, and no content depends on an animation finishing.
 */
const MotionCtx = createContext({ enabled: true, mode: 'cinematic', toggle: () => {} });

export const useAppMotion = () => useContext(MotionCtx);

const STORE = 'acx_app_motion';

export function AppMotionProvider({ children }) {
  const [osReduced, setOsReduced] = useState(false);
  const [mode, setMode] = useState(() => {
    try { return localStorage.getItem(STORE) === 'calm' ? 'calm' : 'cinematic'; } catch { return 'cinematic'; }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setOsReduced(Boolean(mq.matches));
    const onChange = (e) => setOsReduced(Boolean(e.matches));
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  const toggle = () => {
    const next = mode === 'cinematic' ? 'calm' : 'cinematic';
    setMode(next);
    try { localStorage.setItem(STORE, next); } catch { /* private mode */ }
  };

  const enabled = !osReduced && mode === 'cinematic';
  return (
    <MotionCtx.Provider value={{ enabled, mode: osReduced ? 'calm' : mode, osReduced, toggle }}>
      {children}
    </MotionCtx.Provider>
  );
}

/** Ambient field behind the whole workspace: two slow auroras, a fading grid, grain. */
export function AppAmbient() {
  return (
    <div className="app-ambient" aria-hidden="true">
      <div className="ambient-grid" />
      <div className="ambient-aurora ambient-aurora-1" />
      <div className="ambient-aurora ambient-aurora-2" />
      <div className="ambient-grain" />
    </div>
  );
}

/**
 * The route transition surface. Mount it with `key={pathname}` so React remounts
 * it per destination; the CSS entrance then plays once, and the sweep line tells
 * you the workspace actually changed when a page renders instantly from cache.
 */
export function RouteStage({ children }) {
  return (
    <div className="route-stage">
      <span className="route-sweep" aria-hidden="true" />
      {children}
    </div>
  );
}

/** Cinematic / Calm switch for the app shell. Same contract as the landing's. */
export function MotionToggle() {
  const { mode, toggle, osReduced } = useAppMotion();
  const label = osReduced ? 'Motion: reduced by your OS' : `Motion: ${mode === 'cinematic' ? 'Cinematic' : 'Calm'}`;
  return (
    <button
      type="button"
      className={`motion-toggle${mode === 'calm' || osReduced ? ' is-calm' : ''}`}
      onClick={toggle}
      disabled={osReduced}
      aria-label={`${label}. Switch to ${mode === 'cinematic' ? 'Calm' : 'Cinematic'}`}
      title={osReduced ? 'Your OS asks for reduced motion, so the workspace stays still.' : label}
    >
      <span className="motion-dot" aria-hidden="true" />
      <span className="motion-text">{mode === 'cinematic' && !osReduced ? 'Cinematic' : 'Calm'}</span>
    </button>
  );
}

/**
 * Honest status chip: it repeats configuration the bridge actually returned, and
 * says "Demo" when no provider key is configured rather than inventing a health
 * signal we did not measure.
 */
export function StatusChip({ cfg, model }) {
  const endpoints = Number(cfg?.provider_count) || 0;
  const configured = Boolean(cfg) && Number(cfg?.configured_count || 0) > 0;
  const demo = /demo/i.test(String(model || ''));
  const text = demo ? 'Demo core' : configured ? `${endpoints} endpoints` : cfg ? 'Local bridge' : 'Connecting…';
  return (
    <span className={`status-chip${demo || !configured ? ' is-quiet' : ''}`} title={demo ? 'No provider key yet: the local demo core answers.' : text}>
      <span className="status-dot" aria-hidden="true" />
      <span className="status-text">{text}</span>
    </span>
  );
}

/** Shimmer placeholder for a lazily loaded route chunk. */
export function RouteSkeleton() {
  return (
    <div className="route-skeleton" role="status" aria-label="Loading page">
      <span className="skeleton-line w-40" />
      <span className="skeleton-line w-60" />
      <span className="skeleton-block" />
      <span className="skeleton-line w-75" />
    </div>
  );
}

/** A ⌘K affordance that looks like the search field people expect it to be. */
export function PaletteTrigger({ onClick }) {
  return (
    <button type="button" className="palette-trigger" aria-label="Command palette" title="Command palette (⌘K)" onClick={onClick}>
      <Icon name="search" size={14} strokeWidth={1.5} />
      <span className="palette-text">Jump to…</span>
      <kbd className="palette-kbd">⌘K</kbd>
    </button>
  );
}
