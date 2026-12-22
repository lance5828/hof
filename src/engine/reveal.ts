// "Rise and clear": things lift a few px and come into focus, like fog burning off.
//   data-reveal              block reveal on scroll (fires early: no blank bands)
//   data-reveal="lines"      each direct child rises in sequence
//   data-intro               first-screen text: animated by CSS (base.css), not here, so the
//                            LCP element never waits for this bundle. Delay via style="--d:.2s"
//   data-delay="0.2"         extra delay in seconds
// Skipped under reduced motion; CSS keeps everything visible without JS.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ease, isMobile, prefersReducedMotion } from './env';

gsap.registerPlugin(ScrollTrigger);

export function initReveals(root: ParentNode = document) {
  const intro = gsap.timeline({ paused: true });
  if (prefersReducedMotion()) return intro;
  const blur = !isMobile(); // blur is costly on phones: they get rise + fade only

  root.querySelectorAll<HTMLElement>('[data-reveal]:not([data-intro])').forEach((el) => {
    const isIntro = false;
    const delay = parseFloat(el.dataset.delay || '0');
    const lines = el.dataset.reveal === 'lines';
    const targets = lines ? [...el.children] : [el];
    const soft = blur && !el.querySelector('img'); // blurring large photos drops frames
    gsap.set(el, { visibility: 'visible' });
    const from: gsap.TweenVars = { y: lines ? '0.35em' : 16, autoAlpha: 0, ...(soft ? { filter: 'blur(6px)' } : {}) };
    const tween = gsap.fromTo(targets, from, {
      y: 0, autoAlpha: 1, ...(soft ? { filter: 'blur(0px)' } : {}),
      duration: lines ? 1.1 : 1.2, stagger: lines ? 0.07 : 0, ease: ease.rise, delay,
      clearProps: 'filter',
      paused: isIntro,
      scrollTrigger: isIntro ? undefined : { trigger: el, start: 'top 98%', once: true },
    });
    if (isIntro) intro.add(() => { tween.play(); }, 0);
  });
  return intro;
}
