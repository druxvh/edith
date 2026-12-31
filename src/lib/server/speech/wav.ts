import "server-only";

/** Leaves out what a recording says about itself. A title goes in front of the sound in a WAV file, and could be taken for it. */
export const NO_TAGS = ["-map_metadata", "-1", "-fflags", "+bitexact"];

/**
 * Where the sound begins in a WAV file, going from part to part the way the format says. Looking for the word "data"
 * would find it in a title as well. Null when it is not in these bytes.
 */
export function soundStart(head: Buffer): number | null {
  if (head.toString("latin1", 0, 4) !== "RIFF" || head.toString("latin1", 8, 12) !== "WAVE") return null;
  for (let at = 12; at + 8 <= head.length; ) {
    if (head.toString("latin1", at, at + 4) === "data") return at + 8;
    const size = head.readUInt32LE(at + 4);
    at += 8 + size + (size % 2);
  }
  return null;
}
