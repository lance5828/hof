// Same-page anchors (rail, menu, "See the suite") scroll smoothly through the engine.
// Capture phase: this must run before Astro's router, which would otherwise jump there at once
// and leave Lenis animating from a stale position. The router skips prevented clicks.
import { onPage, scrollToTarget } from '../engine';

export function startAnchors() {
  onPage(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href*="#"]');
      if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const url = new URL(a.href, location.href);
      if (url.pathname !== location.pathname || !url.hash) return;
      const el = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!el) return;
      e.preventDefault();
      scrollToTarget(el);
      history.replaceState(null, '', url.hash);
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      setTimeout(() => el.focus({ preventScroll: true }), 900);
    };
    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  });
}
