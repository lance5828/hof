// The cloud break (DESIGN.md section 14). An OGL canvas over the hero <img>: two layers of
// domain-warped fbm fog that open sideways from the lake line as uProgress goes 0 → 1.
// Half resolution, DPR capped, paused off screen and when the tab is hidden, driven by gsap.ticker.
import { Renderer, Program, Mesh, Triangle } from 'ogl';
import { gsap } from 'gsap';

const vertex = /* glsl */ `
attribute vec2 uv;
attribute vec2 position;
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position, 0.0, 1.0); }`;

const fragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime, uProgress, uDensity, uAspect;
uniform vec2 uWind;
uniform vec3 uFog, uShade;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
float layer(vec2 p, float speed, float seed) {
  vec2 q = vec2(fbm(p + vec2(0.0, seed) + uTime * speed * 0.6), fbm(p + vec2(5.2, 1.3 + seed) - uTime * speed * 0.4));
  return fbm(p + 1.6 * q + vec2(uTime * speed, 0.0));
}
void main() {
  vec2 uv = vUv;
  vec2 p = vec2(uv.x * uAspect, uv.y) * 2.2 + uWind;
  float near = layer(p, 0.045, 0.0);
  float far = layer(p * 0.6 + 3.0, 0.025, 4.0);
  float n = mix(far, near, 0.6);

  // The break: a clearing around the lake line whose edge is carved by the cloud noise itself,
  // so it reads as fog thinning, not a cut-out. It widens as uProgress rises.
  float lake = 0.45;
  float open = uProgress;
  float warp = fbm(p * 0.7 + vec2(uTime * 0.015, 2.0)) - 0.5;
  float d = abs(uv.y - lake + warp * 0.18) * 1.5 + abs(uv.x - 0.55) * 0.45;
  float clearR = 0.06 + open * 0.95;
  float gap = smoothstep(clearR - 0.1, clearR + 0.38, d + (n - 0.5) * 0.55);
  // Wisps stay at the top even when the clouds have cleared.
  float top = smoothstep(0.62, 1.0, uv.y);
  float cover = mix(gap, 1.0, top * 0.55);
  float a = smoothstep(0.32, 0.78, n * cover * (1.35 - open * 0.85) * uDensity + top * 0.18 * (1.0 - open * 0.4));
  a = clamp(a + (uDensity - 1.0) * 0.6, 0.0, 0.97);

  vec3 col = mix(uShade, uFog, smoothstep(0.25, 0.85, n + uv.y * 0.25));
  col += (hash(uv * 913.0 + fract(uTime)) - 0.5) * 0.012; // fine grain, avoids banding
  gl_FragColor = vec4(col * a, a);
}`;

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export type Fog = { setProgress: (p: number) => void; setWind: (x: number) => void; pause: (on: boolean) => void; destroy: () => void; paused: () => boolean };

export function glSupported() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

export function mountFog(canvas: HTMLCanvasElement, opts: { density?: number; progress?: number } = {}): Fog | null {
  let renderer: Renderer;
  try {
    renderer = new Renderer({ canvas, alpha: true, premultipliedAlpha: true, antialias: false, dpr: Math.min(devicePixelRatio, 1.5) * 0.5 });
  } catch { return null; }
  const gl = renderer.gl;
  gl.clearColor(0, 0, 0, 0);
  const program = new Program(gl, {
    vertex, fragment, transparent: true,
    uniforms: {
      uTime: { value: 0 }, uProgress: { value: opts.progress ?? 0 }, uDensity: { value: opts.density ?? 1 },
      uAspect: { value: 1 }, uWind: { value: [0, 0] },
      uFog: { value: hex('#e9edef') }, uShade: { value: hex('#b9c4cf') },
    },
  });
  const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    program.uniforms.uAspect.value = r.width / r.height;
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  let visible = true;
  let userPaused = false;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
  io.observe(canvas);

  let t = 0;
  let wind = 0;
  let windAim = 0;
  const tick = (_time: number, delta: number) => {
    if (!visible || document.hidden) return;
    if (!userPaused) t += delta / 1000;
    wind += (windAim - wind) * 0.04;
    program.uniforms.uTime.value = t;
    program.uniforms.uWind.value = [wind, 0];
    renderer.render({ scene: mesh });
  };
  gsap.ticker.add(tick);
  renderer.render({ scene: mesh });

  return {
    setProgress: (p) => { program.uniforms.uProgress.value = p; if (userPaused || !visible) renderer.render({ scene: mesh }); },
    setWind: (x) => { windAim = x; },
    pause: (on) => { userPaused = on; },
    paused: () => userPaused,
    destroy: () => {
      gsap.ticker.remove(tick);
      ro.disconnect();
      io.disconnect();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
