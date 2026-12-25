# Edith

A video editor for people talking to a camera. An AI director makes the first cut, then you finish it by hand in a Premiere-style workspace: multi-track timeline, keyframes, colour, sound, and a library of over 160 transitions, graphics, animations and effects.

## Run it

You need Node 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000, choose **Try sample 2-min clip**, then **Create edit**. No keys are needed. The first export downloads a headless Chrome (about 140 MB), once.

## Bring your own model

Open **Settings** (the gear, top right) and pick who directs the edit.

| Provider | Needs |
| --- | --- |
| Anthropic, OpenAI, Google Gemini, OpenRouter, Groq, Mistral, xAI, DeepSeek | Your key. **Check key** lists the models it can use |
| Ollama | [Ollama](https://ollama.com/download) running, and a model: `ollama pull qwen3:8b` |
| Other server | The address of any OpenAI-style API, such as LM Studio or vLLM |
| None | Nothing. Fixed rules find spoken numbers, lists and names |

Keys stay in your browser. Each request carries the key to the Edith server, which passes it on and forgets it. You can also set keys for everyone in `.env.local`; see `.env.example`.

Add a **Deepgram** key under Settings, Transcription to use your own clips. Without it, uploads get the sample script's words and nothing is trimmed, and the app says so.

The default Claude model, `claude-opus-5-6`, needs 30-day data retention. With zero data retention, choose `claude-opus-5-5`. If a current Claude model declines a request, Anthropic may answer with another Claude model.

## What you can do by hand

- **Library.** Click to apply, or drag onto the timeline. Every thumbnail runs the same code as the export.
- **Graphics.** 48 templates across titles, name straps, charts, lists, callouts, social prompts and media, on three stacked tracks. Move, scale and rotate them on the picture.
- **Animation.** 20 entrances and exits, 9 loops, 8 easings. Keyframe position, scale, rotation and opacity.
- **Transitions.** 45 presets from 34 effects, with direction, length, easing, intensity and colour.
- **Clips.** Trim, split, reorder, change speed, reframe, flip, rotate, grade, add camera moves.
- **Captions.** 12 styles, plus size, height, colours and words at a time. Edit, split and join them.
- **Transcript.** Select words to cut them from the video, or bring cut words back.
- **Sound.** Voice level per clip, music that dips under speech, 12 effects, fades.
- **Export.** MP4 from 720p to 4K, a PNG of any frame, SRT subtitles, or the edit as JSON.

Press `?` in the editor for every shortcut.

## How it works

```
clip ─ transcribe ─ tighten ─ AI Director ─ sanitize ─ TimelineProject (JSON) ─ Remotion
        words        cuts       beats        guardrails                          + look
```

- **The model never writes code.** It returns typed beats pinned to word indexes. Near misses are repaired, anything else is dropped, and code works out the frames.
- **Content and style never mix.** Fonts, colours and springs live in the look, so switching looks re-skins the video without touching the edit or calling a model.
- **Guardrails are pure functions.** `sanitizeTimeline.ts` keeps generated graphics in bounds, four seconds apart and never overlapping. Work done by hand may sit closer.
- **Everything follows its words.** Cutting, speeding up or moving a clip carries its graphics, captions, sound effects and markers along by tracing them through the source footage.
- **One source for effects.** Transitions, animations and colour are plain functions in `src/remotion/fx`, shared by the preview, the export and the thumbnails.
- **The playhead is separate.** Scrubbing writes to the page directly and never re-renders the panels.

| Path | Contents |
| --- | --- |
| `src/types/timeline.ts` | Every Zod schema: timeline, looks, AI output, API contracts |
| `src/lib/edl/` | Pure edit logic: cuts, keyframes, speed, tracks, captions, sanitizer |
| `src/lib/library/` | The template catalogue |
| `src/lib/ai/`, `src/lib/server/llm.ts` | Providers and model calls |
| `src/remotion/` | Looks, graphics, effects and the composition |
| `src/components/` | Home, studio, library, properties, timeline, export, settings |
| `scripts/gallery.mjs` | Renders contact sheets of the whole library |

## Checks

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

## Before you deploy

- **Storage is local.** Uploads and exports go to `.data/` on the server's disk and are never cleaned up. Rendering runs in the same process, one export at a time. Serverless hosting needs object storage and a render service such as Remotion Lambda.
- **There are no accounts.** Anyone who can reach the server can upload and render. Projects are saved in each person's browser.
- **Local models are off in production** unless you set `EDITH_LOCAL_MODELS=1`, because they let the server call addresses on its own network.
- **Remotion licence.** Free for individuals and small teams. Larger companies need a [company licence](https://remotion.dev/license).
- **Sample voice.** The demo clip uses the macOS system voice Samantha, which Apple licenses for personal, non-commercial use. Replace `public/sample/maya-raw.mp4` before using it publicly or commercially. The sound effects are synthesised by `scripts/sfx.mjs` and are free to use.
