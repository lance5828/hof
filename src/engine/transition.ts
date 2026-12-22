// Page transition: the fog curtain. Mist rolls up and covers the page while the next one
// loads (in parallel), then clears upward off the new page.
import { gsap } from 'gsap';
import { ease, prefersReducedMotion } from './env';

const curtain = () => document.getElementById('curtain') as HTMLElement;
const panel = () => curtain().querySelector('.curtain__panel') as HTMLElement;

export function playLeave(label = '') {
  const c = curtain();
  const l = c.querySelector<HTMLElement>('[data-curtain-label]');
  if (l) l.textContent = label;
  if (prefersReducedMotion()) return Promise.resolve(gsap.timeline().set(c, { autoAlpha: 1 }).fromTo(c, { opacity: 0 }, { opacity: 1, duration: 0.2 }));
  return Promise.resolve(
    gsap.timeline()
      .set(c, { autoAlpha: 1, opacity: 1 })
      .fromTo(panel(), { yPercent: 100 }, { yPercent: 0, duration: 0.85, ease: ease.inOut }),
  );
}
export function playEnter() {
  const c = curtain();
  if (prefersReducedMotion()) return Promise.resolve(gsap.to(c, { autoAlpha: 0, duration: 0.2 }));
  return Promise.resolve(
    gsap.timeline()
      .to(panel(), { yPercent: -100, duration: 0.95, ease: ease.inOut })
      .set(c, { autoAlpha: 0 }),
  );
}
