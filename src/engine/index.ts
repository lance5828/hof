// Engine core: page lifecycle. No DOM access at import time.
//   boot(setup)          once, on first load: setup, page init, intro (no loader on this site)
//   leave() / cleanup()  before the route swaps (leave runs in parallel with the fetch)
//   enter()              after the new page is in the DOM
// onPage(fn) runs on every page inside a gsap.context, so its tweens and triggers revert.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CustomEase } from 'gsap/CustomEase';
import { initScroll, resetScroll, startScroll, stopScroll } from './scroll';
import { initReveals } from './reveal';
import { playEnter, playLeave } from './transition';
import { prefersReducedMotion } from './env';

gsap.registerPlugin(ScrollTrigger, CustomEase);
CustomEase.create('rise', 'M0,0 C0.2,0.6 0.3,1 1,1');

export { onScroll, scrollState, scrollToTarget, stopScroll, startScroll, emitScroll } from './scroll';
export { ease, isTouch, isMobile, prefersReducedMotion } from './env';

export type PageFn = (page: { intro: gsap.core.Timeline; path: string }) => void | (() => void);
const pageFns = new Set<PageFn>();
const cleanups: (() => void)[] = [];
let ctx: gsap.Context | null = null;
let intro: gsap.core.Timeline | null = null;
let ready = false;
let booted = false;

export function onPage(fn: PageFn) {
  pageFns.add(fn);
  if (ready) runPageFn(fn);
  return () => { pageFns.delete(fn); };
}

function runPageFn(fn: PageFn) {
  ctx?.add(() => {
    const c = fn({ intro: intro!, path: location.pathname });
    if (typeof c === 'function') cleanups.push(c);
  });
}

const extraFlags = new Set<string>();
export const setFlag = (name: string, on: boolean) => {
  if (on) extraFlags.add(name); else extraFlags.delete(name);
  document.documentElement.classList.toggle(name, on);
};

// Flags on <html>, re-applied on every page because Astro swaps root attributes.
export function syncFlags() {
  const h = document.documentElement.classList;
  h.add('js', 'is-booted');
  h.toggle('motion', !prefersReducedMotion());
  extraFlags.forEach((f) => h.add(f));
}

function initPage() {
  syncFlags();
  ctx = gsap.context(() => { intro = initReveals(document); });
  ready = true;
  pageFns.forEach(runPageFn);
  requestAnimationFrame(() => ScrollTrigger.refresh());
}

export async function boot(setup?: () => void) {
  if (booted) return;
  booted = true;
  syncFlags();
  initScroll();
  setup?.();
  initPage();
  document.documentElement.classList.add('is-loaded');
  startScroll();
  intro?.play();
}

export async function leave(label = '') {
  stopScroll();
  await playLeave(label);
}

export function cleanup() {
  if (!ready) return;
  ready = false;
  cleanups.splice(0).forEach((c) => c());
  ctx?.revert();
  ctx = null;
}

export async function enter({ transition = true, scrollTop = true } = {}) {
  if (!booted) return;
  cleanup();
  if (scrollTop) resetScroll();
  initPage();
  if (transition) await playEnter();
  startScroll();
  intro?.play();
}
