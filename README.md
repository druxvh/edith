# Edith

A video editor for people talking to a camera: podcasts, interviews, lessons. It listens to the clip, makes the first cut and places the graphics. Then you finish it by talking to it, or by hand, with named layers, keyframes and a library of over 750 transitions, motion graphics, maps, effects, animations and caption styles. Show it a video you like and it edits in that direction. A brand template makes the next video look like the last one.

## Run it

You need Node 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000, press **Try it**, then **Use the sample** and **Create edit**. No keys are needed. Home also shows a finished video, which opens in the editor like any other. The first export downloads a headless Chrome (about 140 MB), once.

## Bring your own keys

Everything a model can do for you is one of seven jobs, under **Settings, Keys and models**. Each says what it is for, which model does it best, what that costs, and what happens without one. Three ready-made setups choose for you: *Best results*, *One key* (Google Gemini) and *Free and private* (this computer only).

| Job | Best | Also good | Free | Without any |
| --- | --- | --- | --- | --- |
| **Listen**: words and who says them | ElevenLabs Scribe v3 | Grok Voice Transcribe 2, Deepgram Nova-3 | Parakeet, on your computer | The clip opens without captions |
| **Direct**: where graphics go | Claude Opus 5.6 | GPT-6.2 Sol, Gemini Helium | Bonsai 2 with Ollama | Built-in rules find numbers, names, lists |
| **Chat**: editing by talking | Claude Opus 5.6 | GPT-6.2 Sol, Claude Sonnet 5.6 | Bonsai 2 with Ollama | Plain requests, such as “cut 1:20 to 1:45” |
| **Look**: studying videos you like | Gemini 4 Neon, which watches the whole video | Gemini Helium, Claude Opus 5.6 | Muse Glimmer 1.5 with Ollama | Edith measures colours, rhythm and sound |
| **Pictures** | GPT Image 2.6 Sunburst | Nano Banana 3 | | You add your own |
| **Speak**: voice-overs and sounds | Eleven v4 | Voxtral TTS 3.1, Gemini 3.8 Flash TTS | | You record your own voice |
| **Maps**: ground and street photos | MapTiler, Mapillary | | Open maps, no key | The open maps |

The suggestions were checked in December 2026. Any other model of these providers works too, as do Groq, Mistral, xAI, DeepSeek, OpenRouter and any OpenAI-style server such as LM Studio or vLLM. The suggestions live in one file, `src/lib/ai/jobs.ts`.

Keys stay in your browser. Each request carries the key to the Edith server, which passes it on and forgets it. You can also set keys for everyone in `.env.local`; see `.env.example`. Every key is optional.

Claude Opus 5.6 needs 30-day data retention. With zero data retention, choose `claude-sonnet-5-6` or `claude-opus-5-5`. If a current Claude model declines a request, Anthropic may answer with another Claude model.

**Listening on your own computer.** Parakeet v3 is a 488 MB download, once: 25 European languages, and it hears every um. 24 minutes of talk took 46 seconds on an M1 with 8 GB. Parakeet 110M (108 MB, English only) is for older computers.

## Edit by talking

Press **Chat** at the top of the editor. The timeline and the panels step aside, the video stays on the right, and on the left you say what should change.

- **Point at things.** Drag across the strip under the video to mark a stretch, click something in the picture, or type `@` for a moment, a person or a graphic.
- **It does it while you read.** Every change shows up as a step with its time, and playing it is one click. *Before* and *After* compare, *Take back* undoes the whole answer.
- **It remembers.** “No emoji from now on” is kept with the project, and so is the conversation.
- **It cannot break the edit.** A model only ever sends changes from a fixed list of 36, each checked before it is made. When one does not fit, it is told why and puts it right.

## Edit like a video you like

Drop in videos and pictures, or a YouTube link, and Edith studies them: rhythm, cuts, captions, graphics, colour, sound. What it finds becomes a **direction**: a board you can read, change and save. A new edit can follow it, and so can one that is open, all of it or only parts such as the captions. The chat and the AI Director read it as well. A direction describes how something feels. It never copies a picture, a logo or a sentence.

## Maps and streets

- **Map journeys.** Fly from space to a city, a street or a single building, and on to the next place. Satellite, night lights, your own colours, light, dark or drawn. Real terrain, 3D buildings, countries that stand out, roads that are really there, a plane or a train on the way. In the map studio you search for places, drag the map to frame them, and tilt and turn it by hand.
- **Look around.** Your own 360° photo, or one that someone has shared of a street. It opens as a little planet and unfolds. Photos that lean are straightened by themselves.
- In the chat, “fly from Mumbai to Dubai at 0:40” is enough.

The credit of the map makers stays in the picture, because their licences ask for it. Google Maps and Street View are not in here: their terms do not allow published videos.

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
- **Smooth cuts.** Shots pass softly into each other, flashes of less than a second are skipped, and the camera moves very slowly while someone talks. How soft is up to you, for the whole video or for one cut. *Take back small cuts* undoes the ones that saved next to nothing.
- **Graphics.** 373 templates, 299 of them motion graphics of 181 kinds: launch-film headlines, articles and contracts that are read along, picture walls and film strips, a board of clues, a journey through the years, liquid glass panels, glowing charts, foil balloons, chalk, stamps and torn paper, roadmaps, tickets, receipts, chats, calls and QR codes that scan, moving backdrops. Each has its own controls, its colours, and any of 18 typefaces.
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
- **Export.** MP4 from 720p to 4K, a PNG of any frame, SRT and VTT subtitles, chapters, a transcript, or the edit as JSON. An export goes on while you edit, and says when it is ready.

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
| `src/lib/ai/` | Providers, the seven jobs and the models suggested for them |
| `src/lib/director/` | The prompt, the parser and the built-in rules |
| `src/lib/chat/` | Editing by talking: what a model is told, the changes it may ask for, carrying them out, and the rules without a model |
| `src/lib/direction/` | Studying references, and making an edit follow what was found |
| `src/lib/map/`, `src/remotion/maps/` | Places, levelling a 360° photo, the camera of a journey and the ground it flies over |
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
- **Keys on the server are shared.** Whatever is in `.env.local` is spent by everyone who can reach the app. For the public, leave it empty and let people bring their own.
- **Local models are off in production** unless you set `EDITH_LOCAL_MODELS=1`. That covers Ollama and on-device speech, because they let visitors start large downloads and make the server call addresses on its own network.
- **Tell the server its name.** Set `EDITH_HOST` to the address people use, such as `edith.example.com`. Under any other public name it refuses to work, so that no other website can use it through somebody's browser. `localhost` and addresses on your own network always work.
- **Requests from other websites are refused,** and pages carry a content security policy, so that keys kept in a browser cannot be sent anywhere. If you add a service that pages talk to directly, name it in `next.config.ts`.
- **Maps need a graphics card, or patience.** They are drawn by a real one on a Mac, and in software on Linux. `EDITH_GL` chooses another way. The open map servers are run by volunteers and foundations: for a busy site, host your own tiles or use MapTiler.

## Credits and licences

- **Sample podcast.** [“Cross-origin fetches – HTTP 203”](https://commons.wikimedia.org/wiki/File:Cross-origin_fetches_-_HTTP_203_(vfAHa5GBLio).webm) by Chrome for Developers, with Jake Archibald and Surma, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Shortened and edited here. Keep the credit if you share anything made from it. It does not mean they endorse Edith.
- **Maps.** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, through [OpenFreeMap](https://openfreemap.org) and © [OpenMapTiles](https://openmaptiles.org). Satellite pictures from [VersaTiles](https://versatiles.org), with Copernicus Sentinel data, or from [MapTiler](https://www.maptiler.com) with your key. Night lights: NASA Earth Observatory. Terrain: © [Mapterhorn](https://mapterhorn.com). Shapes of countries: [Natural Earth](https://www.naturalearthdata.com), public domain. Roads are found by [FOSSGIS](https://routing.openstreetmap.de), places by VersaTiles. Drawn with [MapLibre](https://maplibre.org), BSD licence.
- **Street photos.** Shared by their makers on [Panoramax](https://panoramax.fr) and [Mapillary](https://www.mapillary.com), mostly under CC BY-SA 4.0. Edith writes the credit into the video, and it has to stay there.
- **Speech models.** Parakeet TDT 0.6B v3 and Parakeet TDT-CTC 110M by NVIDIA, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), converted by the [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) project, whose runtime is Apache 2.0.
- **Remotion.** Free for individuals and small teams. Larger companies need a [company licence](https://remotion.dev/license).
- **Wordmark.** Drawn from Playfair Display Italic, SIL Open Font License.
- **Second demo.** “How India really pays” is cut from an episode of WTF by Nikhil Kamath. The recording belongs to its makers and is not part of this repository, so a fresh copy shows the first demo only.
- **Music and sound effects.** Composed and synthesised by `scripts/music.mjs` and `scripts/sfx.mjs`, free to use.
