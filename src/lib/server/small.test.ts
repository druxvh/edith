import { describe, expect, it } from "vitest";
import { withoutKeys } from "./quiet-log";
import { partSeconds, partsOf } from "./render-jobs";
import { soundStart } from "./speech/wav";

describe("what is written into the log", () => {
  it("has no key in it, wherever the address stands", () => {
    expect(withoutKeys('Failed to load https://api.maptiler.com/tiles/1/2/3.jpg?key=abcDEF123&x=1 (403)')).toBe("Failed to load https://api.maptiler.com/tiles/1/2/3.jpg?key=…&x=1 (403)");
    expect(withoutKeys('"https://a.b/c?x=1&access_token=s3cret"')).toBe('"https://a.b/c?x=1&access_token=…"');
    expect(withoutKeys("no address, and the word key=value stays")).toBe("no address, and the word key=value stays");
  });
});

describe("the parts of an export", () => {
  it("cover every frame once", () => {
    for (const frames of [1, 90, 1801, 9504, 108_000]) {
      const parts = partsOf(frames, 30);
      expect(parts[0][0]).toBe(0);
      expect(parts.at(-1)![1]).toBe(frames - 1);
      parts.slice(1).forEach(([first], i) => expect(first).toBe(parts[i][1] + 1));
    }
  });
  it("are fewer when the recording is large, because each of them makes a copy of it", () => {
    const hour = 3600;
    const usual = partsOf(hour * 30, 30, partSeconds(hour, 200e6)).length;
    const large = partsOf(hour * 30, 30, partSeconds(hour, 5e9)).length;
    expect(usual).toBeGreaterThan(large);
    expect(large * 5e9).toBeLessThanOrEqual(20e9);
    expect(partsOf(hour * 30, 30, partSeconds(hour, 60e9))).toHaveLength(1);
  });
});

describe("a WAV file", () => {
  const chunk = (name: string, body: Buffer) => { const head = Buffer.alloc(8); head.write(name, 0, "latin1"); head.writeUInt32LE(body.length, 4); return Buffer.concat([head, body, Buffer.alloc(body.length % 2)]); };
  const wav = (...chunks: Buffer[]) => Buffer.concat([Buffer.from("RIFF0000WAVE", "latin1"), ...chunks]);
  it("is heard from where its sound begins, not from the word “data” in its title", () => {
    const title = chunk("LIST", Buffer.from("INFOINAMa talk about data and more", "latin1"));
    const format = chunk("fmt ", Buffer.alloc(16));
    const sound = Buffer.from([1, 2, 3, 4]);
    const file = wav(format, title, chunk("data", sound));
    const at = soundStart(file)!;
    expect([...file.subarray(at, at + 4)]).toEqual([1, 2, 3, 4]);
    expect(soundStart(wav(format, title))).toBeNull();
    expect(soundStart(Buffer.from("not a recording at all"))).toBeNull();
  });
});
