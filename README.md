# Edith

Turn a raw talking-head clip into an edited video with motion graphics you can still change.

Add a one to two minute clip and pick a look. Edith cuts the pauses and filler words, then places charts, stats, lower thirds, titles, zooms and transitions on the words they belong to. Everything opens in a studio where each number, word and cut stays editable.

## Run it

You need Node 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000 and choose **Try sample 2-min clip**. No keys are needed.

The first MP4 export downloads a headless Chrome (about 140 MB), once.

## Keys

No key is required. Copy `.env.example` to `.env.local` to add any of these, then restart.

| Variable | What it turns on | Without it |
| --- | --- | --- |
| `DEEPGRAM_API_KEY` | Real word timings for your own uploads (Nova-3, filler words on) | Your upload gets the demo script's words, nothing is trimmed, and the studio says so |
| `ANTHROPIC_API_KEY` | The AI Director reads the transcript and plans the edit | Built-in rules find the numbers, lists and names |
| `AI_DIRECTOR_MODEL` | A different Claude model | `claude-opus-5-6` |

The default model needs 30-day data retention. Organisations with zero data retention should set `AI_DIRECTOR_MODEL=claude-opus-5-5`. If the model declines a request, Anthropic's server-side fallback may answer with another Claude model.

## How it works

```
clip ─ transcribe ─ tighten ─ AI Director ─ sanitize ─ TimelineProject (JSON) ─ Remotion
        words        cuts       beats        guardrails                          + preset
```

- **The model never writes code.** It returns typed beats pinned to word indexes (`AiEditPlanSchema`). Code works out the frames.
- **Content and style never mix.** A project stores beats and an `activePresetId`. Fonts, colours and springs live in the preset, so switching looks re-skins the video without touching the edit or calling a model.
- **Guardrails are pure functions.** `sanitizeTimeline.ts` keeps graphics in bounds, four seconds apart and never overlapping. Hand edits may sit closer, but cannot overlap.
- **Graphics follow their words.** Trimming or deleting a clip moves every later graphic and caption by tracing it through the source footage.
- **The playhead is separate.** `playback-store.ts` holds the current frame, and the UI follows it by writing to the DOM. Scrubbing does not re-render the inspector.

| Path | Contents |
| --- | --- |
| `src/types/timeline.ts` | Every Zod schema: timeline, presets, AI output, API contracts |
| `src/lib/edl/` | Pure edit logic: tightening, captions, sanitizer, trims, transitions |
| `src/lib/director/` | Prompt, model call and the rule-based fallback |
| `src/remotion/` | Presets, motion components, `MainComposition` |
| `src/store/` | Document with undo, playback, UI selection |
| `src/components/` | Landing page and studio |
| `src/app/api/` | Upload, media, transcribe, AI edit, render |
| `scripts/sample/` | Rebuilds the sample clip (macOS only) |

## Shortcuts

| Key | Action |
| --- | --- |
| Space | Play or pause |
| ← → | Step one frame, ten with Shift |
| Alt + ← → | Nudge the selected graphic or caption |
| S | Split at the playhead |
| Delete | Delete the selection |
| ⌘Z, ⇧⌘Z | Undo, redo |
| Home, End | Jump to the start or end |
| Ctrl or ⌘ + scroll | Zoom the timeline |
| Alt while dragging | Turn snapping off |

## Checks

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

## Before you deploy

- **Storage is local.** Uploads and exports go to `.data/` on the server's disk and are never cleaned up. Rendering runs in the same process, one export at a time. Serverless hosting needs object storage and a render service such as Remotion Lambda.
- **There are no accounts.** Anyone who can reach the server can upload and render. The current edit is saved in the browser.
- **Remotion licence.** Free for individuals and small teams. Larger companies need a [company licence](https://remotion.dev/license).
- **Sample voice.** The demo clip uses the macOS system voice Samantha, which Apple licenses for personal, non-commercial use. Replace `public/sample/maya-raw.mp4` before using it publicly or commercially.
