# Edith

A video editor for people talking to a camera: podcasts, interviews, lessons. It listens to the clip, makes the first cut and places the graphics. Then you finish it by hand, with named layers, keyframes and a library of over 750 transitions, motion graphics, effects, animations and caption styles. A brand template makes the next video look like the last one.

## Run it

You need Node 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000, press **Try it**, then **Use the sample** and **Create edit**. No keys are needed. Home also shows a finished video, which opens in the editor like any other. The first export downloads a headless Chrome (about 140 MB), once.

## Let it hear your clips

Captions, cuts and graphics all start from the words, so choose who listens under **Settings, Transcription**.

| Listener | What it needs | Good to know |
| --- | --- | --- |
| Parakeet v3 | A 488 MB download, once | Runs on your computer, 25 European languages, hears every um. 24 minutes of talk took 46 seconds on an M1 with 8 GB |
| Parakeet 110M | A 108 MB download, once | For older computers. English only, misses most ums |
| Deepgram Nova-3 | Your key | Runs online, tells speakers apart by itself |

With none of them a clip still opens in the editor, without captions or cuts.

## Bring your own model

Under **Settings, AI Director**, pick who directs the edit.

| Provider | Needs |
| --- | --- |
| Anthropic, OpenAI, Google Gemini, OpenRouter, Groq, Mistral, xAI, DeepSeek | Your key. **Check key** lists the models it can use |
| Ollama | [Ollama](https://ollama.com/download) running, and a model: `ollama pull qwen3:8b` |
| Other server | The address of any OpenAI-style API, such as LM Studio or vLLM |
| None | Nothing. Built-in rules find names, numbers, claims, questions, lists and comparisons |

Keys stay in your browser. Each request carries the key to the Edith server, which passes it on and forgets it. You can also set keys for everyone in `.env.local`; see `.env.example`. Every key is optional.

The default Claude model, `claude-opus-5-6`, needs 30-day data retention. With zero data retention, choose `claude-opus-5-5`. If a current Claude model declines a request, Anthropic may answer with another Claude model.

## Make it a show

- **Brand templates.** A template keeps the logo and its place, the intro, the outro, chapter cards, name straps, a topic or progress bar, colours, typefaces, captions, transitions between shots and music. Start from one of seven, or save a video you have made by hand as a template. Put it on when you start an edit, or on a finished one, and take it off again: your own work stays. Templates can be saved to a file and shared.
- **Chapters.** `Shift M` starts one at the playhead. Chapters travel with the words, name the topic bar, get a card of their own, and copy as the list YouTube makes chapters from.
- **A long recording, cut short.** Choose a length, from half a minute to 45 minutes, for recordings of up to five hours. Edith picks the parts that belong together, finds the chapters and the line to open with, and you decide which parts stay.
- **Who is talking.** Label a few sentences for each person and Edith finds the rest by voice, on your computer. Name straps then go under the right face, and a cropped picture follows the person who speaks.
- **Music that changes.** One music clip can hold several tracks. The next one takes over at every chapter, and all of them go quiet under speech.

## What you can do by hand

- **Move anything.** Click a graphic on the picture and drag it. Drag it along the timeline, or up and down to another layer.
- **Layers.** As many as you want, up to 80: graphics, text, pictures, effects, music, voice-over and sound. Name, colour, reorder, fold, merge, lock, hide and solo them, set how tall each one is, or put them behind the video.
- **See what happened.** Every change is named in the status bar and in History, where you can jump back to any step. New transitions and graphics play once when you add them, and if something is not on screen Edith says why and offers the fix.
- **Your layout.** Drag panels anywhere, make them tabs, switch between workspaces, save your own.
- **Graphics.** 365 templates, 291 of them motion graphics of 179 kinds: launch-film headlines, articles and contracts that are read along, picture walls and film strips, a board of clues, a journey through the years, liquid glass panels, glowing charts, a world map, foil balloons, chalk, stamps and torn paper, roadmaps, tickets, receipts, chats, calls and QR codes that scan, moving backdrops. Each has its own controls, its colours, and any of 18 typefaces.
- **Effects.** 108 ready-made from 68 kinds, stacked in any order on a clip, a graphic, a layer, or a part of the picture you draw. Blur, glow, halftone, dither, VHS, glitch, duotone, comic, night vision and more, each with a strength that can fade, pulse or follow the voice.
- **Animation.** 60 entrances and exits, 38 loops, 12 easings, with their own strength, side, wait and speed. Keyframes for position, scale, rotation and opacity.
- **Transitions.** 138 presets from 111 kinds, with direction, length, easing, intensity, colours, number of pieces, blur and where they open from.
- **Any shape.** Crop to 9:16, 1:1 or 4:5 and the picture follows whoever is talking, shot by shot. Drag it to frame a clip yourself.
- **Speaker layouts.** Slide the picture aside, frame it, or shrink it to a corner while a graphic is up.
- **Clips.** Trim, split, reorder, change speed, reframe, grade with 18 looks, add 17 camera moves.
- **Captions.** 36 ready-made styles from 23 effects. Set the typeface, weight, spacing, place, tilt, backing, outline, glow, how phrases arrive and leave, a colour per speaker, and emphasis on key words. Drag them on the picture.
- **Looks.** Ten: fonts, colours, card material and springs that go together, from Keynote and Liquid Glass to Paper, Gallery and Broadcast.
- **Transcript.** Select words to cut them from the video, bring cut words back, correct what was misheard, tidy sentences a cut has left open, remove repeats, choose the line that is heard first, say who is talking.
- **Sound.** Voice level per clip, five pieces of music that dip under speech, 12 effects, fades, and a recorder for voice-overs.
- **Finished styles.** Viral short, launch film, liquid glass, paper cut, podcast clip, documentary, two explainers and camcorder change the whole look in one click and leave your cuts alone.
- **Export.** MP4 from 720p to 4K, a PNG of any frame, SRT and VTT subtitles, chapters, a transcript, or the edit as JSON.

Press `/` for every command by name, and `?` for the shortcuts.

## Accessibility

**The editor.** Everything on the timeline works without a mouse: `G` goes to its items, arrow keys walk between them, `Enter` selects, `[` and `]` set where one starts and ends, `Alt` and the arrows move it in time or to another layer, `Shift F10` opens its menu. `F6` goes from panel to panel. Every shortcut can be given other keys, and single letters can be switched off for people who dictate. Under **Settings, Accessibility** there are four text sizes, higher contrast, larger buttons, less movement and a thick focus ring. Screen readers are told what changed, what is selected and where the playhead is, and `I` puts the current picture into words.

**The video.** The check on the export page looks for what shuts people out: speech without captions, captions that are too small, too quick or lost in the picture (measured on your footage), colours without enough contrast, more than three flashes a second, graphics that leave before they can be read, and music over speech. Most findings can be put right with one click. It cannot tell whether what is shown is also said, so that part stays with you.

## How it works

```
clip ─ listen ─ tighten ─ AI Director ─ sanitize ─ TimelineProject (JSON) ─ Remotion
       words     cuts       beats        guardrails                          + look
```

- **The model never writes code.** It returns typed beats pinned to word indexes. Near misses are repaired, anything else is dropped, and code works out the frames.
- **Content and style never mix.** Fonts, colours and springs live in the look, so switching looks re-skins the video without touching the edit or calling a model.
- **Guardrails are pure functions.** `sanitizeTimeline.ts` keeps generated graphics in bounds, four seconds apart and never overlapping. Work done by hand may sit closer.
- **Everything follows its words.** Cutting, speeding up or moving a clip carries its graphics, captions, sounds and markers along by tracing them through the source footage.
- **A graphic describes its own controls.** Each motion graphic declares its settings once. The editor builds the form from that, and the renderer never sees a value outside the limits. A test draws every graphic with every setting changed, and fails if one of them does nothing.
- **The preview is the export.** Both draw from the same components on the same canvas, which takes no styles from the page around it.
- **Framing without a face model.** `src/lib/subject.ts` groups shots by camera, then looks for skin that moves and is not cut off by the edge. It runs on tiny pictures while the clip is being transcribed.
- **One source for effects.** Transitions, animations and colour are plain functions in `src/remotion/fx`, and effects in `src/remotion/effects`, shared by the preview, the export and the thumbnails.
- **The playhead is separate.** Scrubbing writes to the page directly and never re-renders the panels.

| Path | Contents |
| --- | --- |
| `src/types/timeline.ts` | Every Zod schema: timeline, looks, AI output, API contracts |
| `src/lib/edl/` | Pure edit logic: cuts, layers, keyframes, captions, visibility, sanitizer |
| `src/lib/library/` | The library’s catalogue, finished styles and the accessibility check |
| `src/lib/template/` | Brand templates: what is in one, putting it on, taking it off, making one from a video |
| `src/lib/highlights/` | Choosing the best parts of a long recording |
| `src/lib/director/` | The prompt, the parser and the built-in rules |
| `src/lib/server/` | Speech, model calls, uploads, rendering |
| `scripts/speech-worker.mjs` | Speech recognition, in a process of its own so its memory is given back |
| `src/remotion/` | Looks, motion graphics, effects and the composition |
| `src/components/` | Landing page, Home, studio, library, properties, timeline, settings |
| `scripts/music.mjs`, `scripts/sfx.mjs` | Compose the music and the sound effects |
| `scripts/gallery.mjs`, `scripts/stills.mjs` | Render contact sheets of the library and of the sample |

To add a motion graphic, write one `define({ … })` in `src/remotion/graphics` and name it in `index.ts`. It appears in the library, the properties panel and exports by itself.

## Checks

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

## Before you deploy

- **Storage is local.** Uploads, speech models and exports go to `.data/` on the server's disk and are never cleaned up. Rendering runs in the same process, one export at a time. Serverless hosting needs object storage and a render service such as Remotion Lambda.
- **There are no accounts.** Anyone who can reach the server can upload and render. Projects are saved in each person's browser.
- **Local models are off in production** unless you set `EDITH_LOCAL_MODELS=1`. That covers Ollama and on-device speech, because they let visitors start large downloads and make the server call addresses on its own network.

## Credits and licences

- **Sample podcast.** [“Cross-origin fetches – HTTP 203”](https://commons.wikimedia.org/wiki/File:Cross-origin_fetches_-_HTTP_203_(vfAHa5GBLio).webm) by Chrome for Developers, with Jake Archibald and Surma, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Shortened and edited here. Keep the credit if you share anything made from it. It does not mean they endorse Edith.
- **Globe and world map.** Land outlines from [Natural Earth](https://www.naturalearthdata.com), public domain.
- **Speech models.** Parakeet TDT 0.6B v3 and Parakeet TDT-CTC 110M by NVIDIA, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), converted by the [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) project, whose runtime is Apache 2.0.
- **Remotion.** Free for individuals and small teams. Larger companies need a [company licence](https://remotion.dev/license).
- **Wordmark.** Drawn from Playfair Display Italic, SIL Open Font License.
- **Second demo.** “How India really pays” is cut from an episode of WTF by Nikhil Kamath. The recording belongs to its makers and is not part of this repository, so a fresh copy shows the first demo only.
- **Music and sound effects.** Composed and synthesised by `scripts/music.mjs` and `scripts/sfx.mjs`, free to use.
