// Smooth scroll on ONE clock: Lenis is driven by gsap.ticker, ScrollTrigger reads Lenis.
// Reduced motion and touch: native scroll, no Lenis.
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { isTouch, prefersReducedMotion } from './env';

gsap.registerPlugin(ScrollTrigger);

let lenis: Lenis | null = null;
let nativeOn = false;
const listeners = new Set<(s: ScrollState) => void>();

export type ScrollState = { y: number; velocity: number; progress: number };
const state: ScrollState = { y: 0, velocity: 0, progress: 0 };

export function initScroll() {
  if (lenis || nativeOn) return;
  if (prefersReducedMotion() || isTouch()) {
    nativeOn = true;
    addEventListener('scroll', nativeTick, { passive: true });
    return;
  }
  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1 });
  lenis.on('scroll', (l: Lenis) => {
    state.y = l.scroll;
    state.velocity = l.velocity;
    state.progress = l.limit > 0 ? l.scroll / l.limit : 0;
    ScrollTrigger.update();
    listeners.forEach((fn) => fn(state));
  });
  // Keyboard, scrollbar drag and scripted scrolls move the page natively without a Lenis
  // 'scroll' event; pass those through so the rail, header tone and fog stay in sync.
  addEventListener('scroll', () => { if (lenis?.isScrolling !== 'smooth') nativeTick(); }, { passive: true });
  gsap.ticker.add((time) => lenis?.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}

function nativeTick() {
  const max = document.documentElement.scrollHeight - innerHeight;
  state.velocity = scrollY - state.y;
  state.y = scrollY;
  state.progress = max > 0 ? scrollY / max : 0;
  listeners.forEach((fn) => fn(state));
}

export const onScroll = (fn: (s: ScrollState) => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const scrollState = () => state;
export const stopScroll = () => lenis?.stop();
export const startScroll = () => lenis?.start();
/** After a page change: the section named in the URL (/suite/#rules), or the top. */
export function resetScroll() {
  const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const y = el ? Math.max(0, el.getBoundingClientRect().top + scrollY - pad) : 0;
  lenis?.resize(); // the new page has its own height
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
  else scrollTo(0, y);
  state.y = y;
  state.velocity = 0;
}
export function scrollToTarget(target: string | HTMLElement) {
  if (lenis) lenis.scrollTo(target, { duration: 1.4, easing: (t) => 1 - Math.pow(1 - t, 4) });
  else (typeof target === 'string' ? document.querySelector(target) : target)?.scrollIntoView();
}
export const emitScroll = () => (lenis ? listeners.forEach((fn) => fn(state)) : nativeTick());
