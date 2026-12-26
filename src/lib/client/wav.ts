/** One channel of sound as a 16-bit WAV file, which every browser and the renderer can read. */
export function encodeWav(samples: Float32Array, rate: number): ArrayBuffer {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const text = (at: number, letters: string) => [...letters].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytes;
}

/** Loud enough to sit beside the recorded voice, without lifting an almost silent take into noise. */
export function level(samples: Float32Array): Float32Array {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const gain = peak > 0.001 ? Math.min(4, 0.89 / peak) : 1;
  return samples.map((s) => s * gain);
}

/**
 * Turns a browser recording into a file with a length that can be read. `skip` seconds are left
 * out at the start: the time between the microphone opening and the picture moving.
 */
export async function recordingToWav(recording: Blob, name: string, skip = 0): Promise<{ file: File; seconds: number }> {
  const context = new AudioContext();
  try {
    const sound = await context.decodeAudioData(await recording.arrayBuffer());
    const first = Math.min(sound.length, Math.max(0, Math.round(skip * sound.sampleRate)));
    const mixed = new Float32Array(sound.length - first);
    for (let c = 0; c < sound.numberOfChannels; c++) {
      const channel = sound.getChannelData(c);
      for (let i = 0; i < mixed.length; i++) mixed[i] += channel[i + first] / sound.numberOfChannels;
    }
    return { file: new File([encodeWav(level(mixed), sound.sampleRate)], `${name}.wav`, { type: "audio/wav" }), seconds: mixed.length / sound.sampleRate };
  } finally {
    void context.close();
  }
}
