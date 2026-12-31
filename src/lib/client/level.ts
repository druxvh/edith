import { findLean, type Lean } from "@/lib/map/level";

/** Enough to see walls and posts, and quick to go through. */
const [WIDTH, HEIGHT] = [1024, 512];

/** How far a 360° photo leans, by what stands upright in it. Null when that cannot be told, also because it does not go all the way round. */
export async function leanOfPhoto(src: string): Promise<Lean | null> {
  const response = await fetch(src);
  if (!response.ok) return null;
  const whole = await createImageBitmap(await response.blob());
  if (Math.abs(whole.width / whole.height - 2) > 0.06) return null;
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: WIDTH, height: HEIGHT });
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  // In two steps, because one large one leaves out most of the pixels.
  const half = await createImageBitmap(whole, { resizeWidth: WIDTH, resizeHeight: HEIGHT, resizeQuality: "high" });
  context.drawImage(half, 0, 0);
  const { data } = context.getImageData(0, 0, WIDTH, HEIGHT);
  const grey = new Float32Array(WIDTH * HEIGHT);
  for (let i = 0; i < grey.length; i++) grey[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
  whole.close();
  half.close();
  return findLean(grey, WIDTH, HEIGHT);
}
