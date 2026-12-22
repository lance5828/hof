// The driver (DESIGN.md section 14): one variable, scroll position, feeds every visual that
// carries the concept so they always agree:
//   hero progress  → fog uProgress, hero line width (112% → 125%)
//   current band   → rail marker, phone band label
//   floor          → rail and phone readout: 21F up top, counting down to G between the bands
//                    marked data-lift="start" and "end" (the footer when a page has no end)
//   band under the header → header tone (light/dark), so nav ink, Book style and focus follow
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { onPage, onScroll, emitScroll, isTouch, prefersReducedMotion, setFlag } from '../engine';
import { glSupported, mountFog, type Fog } from './fog';

gsap.registerPlugin(ScrollTrigger);

export function startAltitude() {
  onPage(() => {
    const header = document.querySelector<HTMLElement>('.site-header');
    const bandLabel = document.querySelector<HTMLElement>('[data-band-label]');
    const floorLabels = [...document.querySelectorAll<HTMLElement>('[data-floor]')];
    const topFloor = parseInt(floorLabels[0]?.textContent || '0', 10);
    const descent = document.querySelector<HTMLElement>('[data-lift="start"]');
    const landing = document.querySelector<HTMLElement>('[data-lift="end"]') ?? document.getElementById('footer');
    const rail = document.querySelector<HTMLElement>('.rail');
    const shaft = document.querySelector<HTMLElement>('[data-rail-shaft]');
    const sizeShaft = () => shaft?.style.setProperty('--rail-h', `${shaft.clientHeight}px`);
    sizeShaft();
    const bands = [...document.querySelectorAll<HTMLElement>('[data-band]')];
    const railLinks = new Map(
      [...document.querySelectorAll<HTMLAnchorElement>('.rail__link, .menu__list a')].map((a) => [a, a.getAttribute('href')?.split('#')[1] ?? '']),
    );
    const hero = document.querySelector<HTMLElement>('[data-hero]');
    const heroTitle = document.querySelector<HTMLElement>('[data-hero-title]');
    const fogCanvas = document.querySelector<HTMLCanvasElement>('[data-fog]');
    const pauseBtn = document.querySelector<HTMLButtonElement>('[data-fog-pause]');

    // ---- fog ----
    let fog: Fog | null = null;
    const reduced = prefersReducedMotion();
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (fogCanvas && !reduced && !saveData && glSupported()) {
      const density = parseFloat(fogCanvas.dataset.density || '1');
      fog = mountFog(fogCanvas, { density, progress: density > 1 ? 0 : 0 });
      if (fog) setFlag('gl-on', true);
    }
    if (pauseBtn) {
      pauseBtn.hidden = !fog;
      pauseBtn.addEventListener('click', () => {
        if (!fog) return;
        fog.pause(!fog.paused());
        pauseBtn.setAttribute('aria-pressed', String(fog.paused()));
        pauseBtn.querySelector('span')!.textContent = fog.paused() ? 'Play fog' : 'Pause fog';
      });
    }
    // Wind: the pointer pushes the fog a little (scroll velocity on touch).
    const touch = isTouch();
    const onMove = (e: PointerEvent) => fog?.setWind((e.clientX / innerWidth - 0.5) * 0.35);
    if (fog && !touch) addEventListener('pointermove', onMove, { passive: true });

    // ---- state ----
    let current = '';
    let tone = '';
    let floor = topFloor;
    const apply = () => {
      const vh = innerHeight;
      // Hero progress: 0 at the top, 1 when the sticky stage is about to release.
      if (hero) {
        const r = hero.getBoundingClientRect();
        const range = Math.max(1, r.height - vh);
        const p = gsap.utils.clamp(0, 1, -r.top / range);
        fog?.setProgress(p);
        if (heroTitle && !reduced) heroTitle.style.fontStretch = `${112 + 13 * p}%`;
      }
      // Current band: the one crossing the middle of the viewport.
      const headerLine = (header?.offsetHeight ?? 72) + 1;
      let mid = bands[0];
      let under = bands[0];
      for (const b of bands) {
        const r = b.getBoundingClientRect();
        if (r.top <= vh * 0.35 && r.bottom > vh * 0.35) mid = b;
        if (r.top <= headerLine && r.bottom > headerLine) under = b;
      }
      if (scrollY < 40) mid = bands[0];
      if (mid && mid.id !== current) {
        current = mid.id;
        railLinks.forEach((id, a) => (id === current ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
        if (bandLabel) bandLabel.textContent = mid.dataset.band || '';
      }
      // The lift ride: 21F until the start band arrives, then down a floor at a time to G.
      if (descent && landing && topFloor) {
        const line = vh * 0.35;
        const from = descent.getBoundingClientRect().top;
        const to = landing.getBoundingClientRect().top;
        const ride = gsap.utils.clamp(0, 1, (line - from) / Math.max(1, to - from));
        const next = Math.ceil(topFloor * (1 - ride));
        if (next !== floor) {
          floor = next;
          floorLabels.forEach((el) => { el.textContent = floor > 0 ? `${floor}F` : 'G'; });
        }
      }
      // A band edge just under the header: drop the hairline so the last few px of the band
      // read as part of the header, not as a stray strip.
      if (header && under) header.classList.toggle('at-edge', under.getBoundingClientRect().bottom - headerLine < 64);
      const t = under?.dataset.tone || 'light';
      if (t !== tone) {
        tone = t;
        header?.setAttribute('data-tone', t);
      }
      // While any hero photo is behind it the rail sits on a frosted strip (same fog as the band
      // below, so the strip has no visible end); elsewhere it inverts against the page.
      if (rail) rail.classList.toggle('on-hero', !!hero && hero.getBoundingClientRect().bottom > headerLine);
      // The lift car rides the shaft with page progress.
      if (shaft) {
        const max = document.documentElement.scrollHeight - vh;
        shaft.style.setProperty('--rail-p', String(max > 0 ? gsap.utils.clamp(0, 1, scrollY / max) : 0));
      }
      // Solid header once the hero top is passed, or anywhere on pages without a hero.
      header?.classList.toggle('is-solid', !hero || scrollY > (hero.offsetHeight - vh - 10));
      if (touch && fog) fog.setWind(gsap.utils.clamp(-0.3, 0.3, (window.scrollY - lastY) * 0.01));
      lastY = window.scrollY;
    };
    let lastY = scrollY;
    const off = onScroll(apply);
    const onResize = () => { sizeShaft(); apply(); };
    addEventListener('resize', onResize);
    apply();
    emitScroll();

    return () => {
      off();
      removeEventListener('resize', onResize);
      removeEventListener('pointermove', onMove);
      fog?.destroy();
      setFlag('gl-on', false);
    };
  });
}
