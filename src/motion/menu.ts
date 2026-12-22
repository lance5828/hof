// Phone menu: a full-screen fog overlay. Focus is trapped, Escape closes, aria-expanded tracks it.
import { onPage, stopScroll, startScroll } from '../engine';

export function startMenu() {
  onPage(() => {
    const btn = document.querySelector<HTMLButtonElement>('[data-menu-open]');
    const menu = document.getElementById('menu');
    if (!btn || !menu) return;
    const close = menu.querySelector<HTMLButtonElement>('[data-menu-close]')!;
    const links = () => [...menu.querySelectorAll<HTMLElement>('a[href], button')];
    const open = () => {
      menu.hidden = false;
      requestAnimationFrame(() => menu.classList.add('is-open'));
      btn.setAttribute('aria-expanded', 'true');
      stopScroll();
      document.body.style.overflow = 'hidden';
      close.focus();
    };
    const shut = (focusBtn = true) => {
      menu.classList.remove('is-open');
      btn.setAttribute('aria-expanded', 'false');
      startScroll();
      document.body.style.overflow = '';
      setTimeout(() => { if (!menu.classList.contains('is-open')) menu.hidden = true; }, 400);
      if (focusBtn) btn.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!menu.classList.contains('is-open')) return;
      if (e.key === 'Escape') { e.preventDefault(); shut(); return; }
      if (e.key !== 'Tab') return;
      const f = links();
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    btn.addEventListener('click', open);
    close.addEventListener('click', () => shut());
    menu.querySelectorAll('a, [data-book]').forEach((a) => a.addEventListener('click', () => shut(false)));
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
}
