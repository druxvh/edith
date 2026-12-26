import type { PlayerRef } from "@remotion/player";
import { create } from "zustand";

interface PlaybackState {
  currentFrame: number;
  playing: boolean;
}

/**
 * High-frequency state, kept apart from the document on purpose. Only the playhead, the
 * timecode and the scrubber subscribe here, and they write to the DOM without re-rendering.
 */
export const usePlaybackStore = create<PlaybackState>()(() => ({ currentFrame: 0, playing: false }));

let player: PlayerRef | null = null;
/** A stretch being shown on its own, and where the playhead comes to rest afterwards. */
let range: { to: number; rest: number } | null = null;

/** Mirrors the Remotion player into the store. Returns a cleanup function. */
export function attachPlayer(ref: PlayerRef): () => void {
  player = ref;
  const { setState } = usePlaybackStore;
  const onFrame = (event: { detail: { frame: number } }) => {
    const { frame } = event.detail;
    setState({ currentFrame: frame });
    if (!range || frame < range.to) return;
    const { rest } = range;
    range = null;
    ref.pause();
    setState({ currentFrame: rest });
    ref.seekTo(rest);
  };
  const onPlay = () => setState({ playing: true });
  const onPause = () => setState({ playing: false });
  ref.addEventListener("frameupdate", onFrame);
  ref.addEventListener("seeked", onFrame);
  ref.addEventListener("play", onPlay);
  ref.addEventListener("pause", onPause);
  ref.addEventListener("ended", onPause);
  setState({ currentFrame: ref.getCurrentFrame(), playing: ref.isPlaying() });
  return () => {
    ref.removeEventListener("frameupdate", onFrame);
    ref.removeEventListener("seeked", onFrame);
    ref.removeEventListener("play", onPlay);
    ref.removeEventListener("pause", onPause);
    ref.removeEventListener("ended", onPause);
    if (player === ref) player = null;
    // A page left with the back button stays mounted but hidden. It must not keep talking.
    ref.pause();
    setState({ playing: false });
  };
}

export function seekTo(frame: number): void {
  range = null;
  const target = Math.max(0, Math.round(frame));
  usePlaybackStore.setState({ currentFrame: target });
  player?.seekTo(target);
}

export const stepBy = (frames: number) => seekTo(usePlaybackStore.getState().currentFrame + frames);

/** Pass the click or key event: browsers only allow sound that starts from a user gesture. */
export const togglePlayback = (event?: React.SyntheticEvent | Event) => {
  range = null;
  player?.toggle(event as Parameters<PlayerRef["toggle"]>[0]);
};

export const pausePlayback = () => {
  range = null;
  player?.pause();
};

/** Silences the preview for a while, as during a recording. Returns what gives the sound back. */
export function hushPlayback(): () => void {
  const quiet = player;
  if (!quiet || quiet.isMuted()) return () => {};
  quiet.mute();
  return () => quiet.unmute();
}

/** Plays a stretch once, with sound, then rests on a frame that shows the result. Anything the person does in between wins. */
export function playRange(from: number, to: number, rest: number): void {
  if (!player) return;
  seekTo(from);
  range = { to: Math.round(to), rest: Math.round(rest) };
  player.play();
}

export const currentFrame = () => usePlaybackStore.getState().currentFrame;
