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

/** Mirrors the Remotion player into the store. Returns a cleanup function. */
export function attachPlayer(ref: PlayerRef): () => void {
  player = ref;
  const { setState } = usePlaybackStore;
  const onFrame = (event: { detail: { frame: number } }) => setState({ currentFrame: event.detail.frame });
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
  const target = Math.max(0, Math.round(frame));
  usePlaybackStore.setState({ currentFrame: target });
  player?.seekTo(target);
}

export const stepBy = (frames: number) => seekTo(usePlaybackStore.getState().currentFrame + frames);

/** Pass the click or key event: browsers only allow sound that starts from a user gesture. */
export const togglePlayback = (event?: React.SyntheticEvent | Event) =>
  player?.toggle(event as Parameters<PlayerRef["toggle"]>[0]);

export const pausePlayback = () => player?.pause();

export const currentFrame = () => usePlaybackStore.getState().currentFrame;
