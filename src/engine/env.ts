export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isTouch = () => matchMedia('(hover: none), (pointer: coarse)').matches;
export const isMobile = () => matchMedia('(max-width: 767px)').matches;

// One easing family: "rise and clear" (DESIGN.md section 12). Registered as a CustomEase in index.ts.
export const ease = {
  rise: 'rise', // everything that enters
  inOut: 'expo.inOut', // page transitions
  soft: 'power3.out', // small UI
} as const;
