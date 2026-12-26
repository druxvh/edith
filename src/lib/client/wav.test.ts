import { describe, expect, it } from "vitest";
import { encodeWav, level } from "./wav";

describe("recordings", () => {
  it("writes a WAV file that says what it holds", () => {
    const bytes = encodeWav(new Float32Array([0, 1, -1, 2]), 48000);
    const view = new DataView(bytes);
    const text = (at: number, length: number) => String.fromCharCode(...new Uint8Array(bytes, at, length));
    expect([text(0, 4), text(8, 4), text(36, 4)]).toEqual(["RIFF", "WAVE", "data"]);
    expect(view.getUint32(24, true)).toBe(48000);
    expect(view.getUint32(40, true)).toBe(8);
    expect([0, 1, 2, 3].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767]);
  });

  it("lifts a quiet take and leaves silence silent", () => {
    expect(Math.max(...level(new Float32Array([0.1, -0.4])).map(Math.abs))).toBeCloseTo(0.89, 2);
    expect(Math.max(...level(new Float32Array([0.05, 0])))).toBeCloseTo(0.2, 2);
    expect([...level(new Float32Array([0, 0]))]).toEqual([0, 0]);
  });
});
