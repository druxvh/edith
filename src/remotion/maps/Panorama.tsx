import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useBufferState, useDelayRender, useRemotionEnvironment } from "remotion";
import { QuietContext } from "./RealMap";

/** Which way someone looks who stands in the middle of a 360° photo. */
export interface Gaze {
  /** Degrees to the right. */
  turn: number;
  /** Degrees up. */
  tilt: number;
  /** Angle of view from the top of the picture to the bottom, in degrees. */
  fov: number;
  /** 1 wraps the ground into a little planet, 0 is how eyes see. */
  planet: number;
  /** How far the photo itself leans, to the side and to the front. Taken out, so that walls stand upright. */
  lean?: number;
  nod?: number;
}

const VERTEX = `#version 300 es
in vec2 a; out vec2 p; void main() { p = a; gl_Position = vec4(a, 0.0, 1.0); }`;
/** Finds the way each pixel looks, turns it with the head, and reads the photo there. Without a photo it stands in a drawn town. */
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 p; out vec4 color;
uniform sampler2D photo; uniform float has, aspect, covers, tall, planet;
uniform vec2 look, level; uniform float fov; uniform vec3 low, high, paint;
const float PI = 3.14159265359;
float rand(float n) { return fract(sin(n * 91.17) * 43758.5453); }
vec3 town(vec3 d) {
  float up = asin(clamp(d.y, -1.0, 1.0)), way = atan(d.x, -d.z);
  vec3 sky = mix(mix(paint, vec3(1.0), 0.55), high, smoothstep(0.0, 0.9, up));
  sky += paint * 0.55 * exp(-pow(distance(vec2(way, up), vec2(0.5, 0.16)) * 6.0, 2.0));
  for (int i = 0; i < 3; i++) {
    float f = float(i), n = 26.0 + f * 17.0, cell = floor((way / PI * 0.5 + 0.5) * n), edge = fract((way / PI * 0.5 + 0.5) * n);
    float roof = (0.05 + rand(cell + f * 77.0) * (0.36 - f * 0.08)) * step(0.06, edge);
    if (up < roof && up > -0.02) { float w = step(0.5, fract(edge * 5.0)) * step(0.5, fract(up * 46.0)) * step(0.55, rand(cell * 7.0 + floor(edge * 5.0) + floor(up * 46.0) * 13.0)); sky = mix(mix(sky, low, 0.42 + f * 0.24), paint * 1.15, w * 0.5 * (0.4 + f * 0.3)); }
  }
  if (up < 0.0) { vec2 g = d.xz / max(0.02, -d.y); vec2 l = abs(fract(g * 0.5) - 0.5); vec2 s = fwidth(g * 0.5); float line = max(smoothstep(0.5 - s.x * 1.6, 0.5, l.x), smoothstep(0.5 - s.y * 1.6, 0.5, l.y)); sky = mix(mix(low, high, 0.12), paint, line * 0.55 * exp(-length(g) * 0.09)); }
  return sky;
}
void main() {
  vec2 q = vec2(p.x * aspect, p.y); float r = length(q);
  float straight = atan(r * tan(fov * 0.5)), round = 2.0 * atan(r * tan(fov * 0.25));
  float away = mix(straight, round, planet); vec2 u = r > 0.0 ? q / r : vec2(0.0);
  vec3 d = vec3(sin(away) * u, -cos(away));
  float ct = cos(look.y), st = sin(look.y); d = vec3(d.x, d.y * ct - d.z * st, d.y * st + d.z * ct);
  float cy = cos(look.x), sy = sin(look.x); d = vec3(d.x * cy - d.z * sy, d.y, d.x * sy + d.z * cy);
  if (has < 0.5) { color = vec4(town(d), 1.0); return; }
  float ca = cos(level.x), sa = sin(level.x), cb = cos(level.y), sb = sin(level.y);
  d = vec3(d.x * ca + d.y * sa, d.y * ca - d.x * sa, d.z); d = vec3(d.x, d.y * cb - d.z * sb, d.y * sb + d.z * cb);
  vec2 at = vec2(atan(d.x, -d.z) / covers + 0.5, 0.5 - asin(clamp(d.y, -1.0, 1.0)) / tall);
  vec2 gx = dFdx(at), gy = dFdy(at); float full = 2.0 * PI / covers; gx.x -= roundEven(gx.x / full) * full; gy.x -= roundEven(gy.x / full) * full;
  vec2 inside = smoothstep(vec2(-0.002), vec2(0.002), at) * smoothstep(vec2(-0.002), vec2(0.002), 1.0 - at);
  float shown = covers > 6.28 ? 1.0 : inside.x; shown *= tall > 3.14 ? 1.0 : inside.y;
  color = vec4(mix(low, textureGrad(photo, clamp(at, 0.0, 1.0), gx, gy).rgb, shown), 1.0);
}`;

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;

interface Scene { gl: WebGL2RenderingContext; at: (name: string) => WebGLUniformLocation | null; width: number }
function build(canvas: HTMLCanvasElement): Scene | null {
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false, alpha: false });
  if (!gl) return null;
  const part = (type: number, source: string) => { const shader = gl.createShader(type)!; gl.shaderSource(shader, source); gl.compileShader(shader); if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "The 360° photo could not be drawn."); return shader; };
  const program = gl.createProgram()!;
  gl.attachShader(program, part(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, part(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  return { gl, at: (name) => gl.getUniformLocation(program, name), width: 0 };
}

const pictures = new Map<string, Promise<ImageBitmap>>();
/** Reads a photo once, no larger than a graphics card takes. */
function read(src: string): Promise<ImageBitmap> {
  const known = pictures.get(src);
  if (known) return known;
  const asked = fetch(src).then(async (response) => {
    if (!response.ok) throw new Error("The 360° photo is no longer there.");
    const whole = await createImageBitmap(await response.blob());
    if (whole.width <= 8192) return whole;
    return createImageBitmap(whole, { resizeWidth: 8192, resizeHeight: Math.round((whole.height * 8192) / whole.width), resizeQuality: "high" });
  });
  asked.catch(() => pictures.delete(src));
  if (pictures.size > 6) pictures.clear();
  pictures.set(src, asked);
  return asked;
}

/** Keeps a player waiting. Where there is no player, as in the studio, there is nobody to keep waiting. */
export function hold(delayPlayback: () => { unblock: () => void }): { unblock: () => void } | null {
  try { return delayPlayback(); } catch { return null; }
}

export function Panorama({ src, gaze, covers = 360, size, colors, style }: { src: string; gaze: Gaze; /** How far round the photo goes, in degrees. */ covers?: number; size: { width: number; height: number }; /** For the drawn town that stands in until there is a photo: ground, sky, light. */ colors: [string, string, string]; style?: CSSProperties }) {
  const quiet = useContext(QuietContext);
  const { isRendering } = useRemotionEnvironment();
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const { delayPlayback } = useBufferState();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const scene = useRef<Scene | null>(null);
  /** Counts up with every new canvas, which knows nothing of the photo yet. */
  const [alive, setAlive] = useState(0);
  const [photo, setPhoto] = useState<{ src: string; ratio: number; on: number } | null>(null);
  const fine = isRendering ? 1.5 * window.devicePixelRatio : quiet ? 0.25 : 1;

  useLayoutEffect(() => {
    if (!box.current) return;
    // Made here and not in the page, because a canvas that has once given its graphics card back never gets it again.
    const made = document.createElement("canvas");
    Object.assign(made.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
    box.current.append(made);
    canvas.current = made;
    try { scene.current = build(made); } catch (error) { console.warn("The 360° photo could not be drawn", error); }
    setAlive((n) => n + 1);
    const own = scene.current;
    return () => { own?.gl.getExtension("WEBGL_lose_context")?.loseContext(); made.remove(); scene.current = null; canvas.current = null; };
  }, []);

  useEffect(() => {
    if (!src || alive === 0) return;
    let live = true;
    const handle = isRendering ? delayRender("Loading a 360° photo", { timeoutInMilliseconds: 120_000 }) : null;
    const held = isRendering ? null : hold(delayPlayback);
    const done = () => { if (handle !== null) continueRender(handle); held?.unblock(); };
    read(src).then((picture) => {
      const made = scene.current;
      if (!live || !made) return;
      const { gl } = made;
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const sharper = gl.getExtension("EXT_texture_filter_anisotropic");
      if (sharper) gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      setPhoto({ src, ratio: picture.width / picture.height, on: alive });
    }).catch((error: unknown) => { if (isRendering) cancelRender(error instanceof Error ? error : new Error("The 360° photo could not be read.")); }).finally(done);
    return () => { live = false; done(); };
  }, [src, alive, isRendering, delayRender, continueRender, cancelRender, delayPlayback]);

  const [low, high, paint] = colors;
  const { turn, tilt, fov, planet, lean = 0, nod = 0 } = gaze;
  const has = Boolean(src) && photo?.src === src && photo.on === alive;
  const [across, down] = [Math.max(2, Math.round(size.width * fine)), Math.max(2, Math.round(size.height * fine))];
  useLayoutEffect(() => {
    const made = scene.current;
    if (!made || !canvas.current) return;
    const { gl, at } = made;
    if (canvas.current.width !== across || canvas.current.height !== down) Object.assign(canvas.current, { width: across, height: down });
    const around = (covers * Math.PI) / 180;
    gl.viewport(0, 0, canvas.current.width, canvas.current.height);
    gl.uniform1f(at("has"), has ? 1 : 0);
    gl.uniform1f(at("aspect"), size.width / size.height);
    gl.uniform1f(at("covers"), around);
    gl.uniform1f(at("tall"), Math.min(Math.PI, around / (photo?.ratio ?? 2)) + (covers >= 360 ? 0.001 : 0));
    gl.uniform1f(at("planet"), planet);
    gl.uniform2f(at("look"), (turn * Math.PI) / 180, (tilt * Math.PI) / 180);
    gl.uniform2f(at("level"), (lean * Math.PI) / 180, (nod * Math.PI) / 180);
    gl.uniform1f(at("fov"), (fov * Math.PI) / 180);
    gl.uniform3f(at("low"), ...rgb(low));
    gl.uniform3f(at("high"), ...rgb(high));
    gl.uniform3f(at("paint"), ...rgb(paint));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }, [turn, tilt, fov, planet, lean, nod, covers, size.width, size.height, has, photo, low, high, paint, across, down, alive]);

  return <div ref={box} data-panorama={JSON.stringify({ src, ...gaze, covers, colors })} style={{ position: "absolute", inset: 0, ...style }} />;
}
