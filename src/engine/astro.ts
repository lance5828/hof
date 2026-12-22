// Astro adapter (ClientRouter). The leave animation runs in parallel with fetching the next page.
import { boot, cleanup, enter, leave, syncFlags } from './index';

let navigating = false;
let skipTransition = false;

export function start(setup?: () => void) {
  document.addEventListener('astro:before-preparation', (e) => {
    navigating = true;
    // Back/forward and same-page hash links get no curtain.
    skipTransition = e.navigationType === 'traverse';
    if (skipTransition) return;
    const load = e.loader;
    const floors: Record<string, string> = { '/': '21F · Cloud line', '/suite/': '21F · The suite' };
    const label = floors[e.to.pathname] ?? '';
    e.loader = async () => { await Promise.all([leave(label), load()]); };
  });
  document.addEventListener('astro:before-swap', () => cleanup());
  document.addEventListener('astro:after-swap', () => syncFlags());
  document.addEventListener('astro:page-load', () => {
    if (!navigating) return void boot(setup);
    navigating = false;
    enter({ transition: !skipTransition, scrollTop: !skipTransition });
  });
  boot(setup);
}
