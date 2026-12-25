import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Compare } from "@/components/landing/compare";
import { DitherMark, Reveal } from "@/components/landing/dithered";
import { Hero, TryIt, type Line } from "@/components/landing/hero";
import { WallLoader } from "@/components/landing/wall-loader";
import { Walk, type Step } from "@/components/landing/walk";
import { SAMPLE_CLIP, SAMPLE_CREDIT, SAMPLE_LOUDNESS, SAMPLE_TRANSCRIPT } from "@/data/sample";

export const metadata: Metadata = {
  title: { absolute: "Edith: you talk, it cuts" },
  description: "A video editor for podcasts, interviews and lessons. It takes out the pauses, captions every word and adds motion graphics, then leaves every piece for you to change.",
};

/** What is being said, a sentence at a time, for the line that runs under the headline. */
const LINES: Line[] = (() => {
  const lines: Line[] = [];
  let open = false;
  for (const word of SAMPLE_TRANSCRIPT) {
    if (word.isFiller) continue;
    if (open) lines[lines.length - 1][1] += ` ${word.word}`;
    else lines.push([word.start, word.word]);
    open = !/[.?!”]$/.test(word.word) && lines[lines.length - 1][1].length < 74;
  }
  return lines;
})();

const STEPS: Step[] = [
  { id: "hears", name: "Hears every word", image: "/landing/transcript.webp", width: 2000, height: 928, alt: "The transcript panel, with each speaker named and every pause marked", text: "Speech recognition runs on your computer. A 24-minute episode took 46 seconds on an M1 with 8 GB of memory. Name the speakers, and captions can take each one’s colour." },
  { id: "cuts", name: "Cuts what drags", image: "/landing/timeline.webp", width: 2000, height: 836, alt: "The timeline, with named layers, transitions between clips and the voice drawn on the video", text: "Long pauses and ums go in the first pass. Delete a sentence in the transcript and the video closes up behind it. Anything that was cut can come back." },
  { id: "dresses", name: "Dresses the talk", image: "/landing/graphics.webp", width: 1600, height: 906, alt: "Four moments of the sample edit: a rolling year, a quote, a comparison and a flow diagram", text: "A date rolls into place. A claim becomes a quote, and two rivals get a face-off. Graphics use only what was said, at the moment it is said." },
  { id: "obeys", name: "Does as you say", image: "/landing/properties.webp", width: 1560, height: 836, alt: "A selected graphic on the picture with its controls beside it", text: "Drag things on the picture or on the timeline. Rename layers, set keyframes, move the panels to where you like them. If you can’t see what you added, Edith tells you why." },
];

const FACTS: [name: string, value: string][] = [
  ["Speech", "Parakeet v3 on your computer, in 25 languages. Or Deepgram, with your key."],
  ["AI director", "Claude, GPT, Gemini, Mistral, Grok, DeepSeek, anything on OpenRouter or Groq. Or a local model through Ollama."],
  ["Without AI", "Built-in rules place the graphics. Nothing to sign up for."],
  ["Your keys", "Kept in your browser, and sent only to the service they belong to."],
  ["Your footage", "Stays in the app’s own folder. MP4, MOV or WebM, up to 30 minutes."],
  ["Shapes", "16:9, 9:16, 1:1 and 4:5, switched at any time. A cropped picture follows whoever is talking."],
  ["Export", "MP4 up to 4K, rendered on your computer."],
];

const Heading = ({ children, id }: { children: React.ReactNode; id?: string }) => <h2 id={id} className="max-w-[17ch] scroll-mt-24 text-[clamp(2.1rem,5.4vw,4rem)] leading-[1] font-semibold tracking-[-0.045em] text-balance text-white">{children}</h2>;

export default function LandingPage() {
  return (
    <div className="overflow-x-clip bg-app text-[15px]">
      <header className="absolute inset-x-0 top-0 z-20 mx-auto grid max-w-[1320px] grid-cols-[1fr_auto_1fr] items-center px-6 pt-6">
        <span />
        <Link href="/" aria-label="Edith" className="rounded-md text-white outline-none focus-visible:ring-2 focus-visible:ring-ring"><Logo className="h-[30px]" /></Link>
        <Link href="/home" className="justify-self-end rounded-full px-3 py-1.5 text-[#c4c8d4] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring">Open</Link>
      </header>

      <main>
        <Hero levels={SAMPLE_LOUDNESS} seconds={SAMPLE_CLIP.durationInSeconds} lines={LINES} />

        <section aria-label="The editor" className="relative z-10 mx-auto -mt-[clamp(3rem,9svh,6rem)] max-w-[1320px] px-4 sm:px-6">
          <Image src="/landing/editor.webp" alt="The Edith editor with a podcast open: the library, the picture, the properties of a graphic and a timeline with named layers" width={3024} height={1800} sizes="(min-width: 1320px) 1280px, 100vw" priority className="h-auto w-full rounded-xl shadow-[0_-30px_120px_rgba(0,0,0,0.75)] ring-1 ring-white/15 sm:rounded-2xl" />
          <p className="mt-5 text-center text-pretty text-[#aab0c2]">The hills up there are the voices in this edit. Each ridge is how loud they were.</p>
        </section>

        <section className="mx-auto mt-32 max-w-[1320px] px-6 sm:mt-44">
          <Reveal className="mb-10 flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
            <Heading id="before-and-after">Twelve seconds, before and after</Heading>
            <p className="max-w-[25rem] text-[17px] leading-[1.5] text-pretty text-[#c4c8d4]">A real podcast, and what Edith made of it. Pull the playhead across.</p>
          </Reveal>
          <Compare before="/landing/footage.mp4" after="/landing/edit.mp4" poster="/landing/edit.webp" posterBefore="/landing/footage.webp" label="Two podcast hosts, with a confidence dial, a quote, a name tag and a sticker added as they talk" />
        </section>

        <section aria-label="How it works" className="mx-auto mt-32 max-w-[1320px] px-6 sm:mt-48">
          <Walk steps={STEPS} />
        </section>

        <section className="mx-auto mt-32 max-w-[1320px] px-6 sm:mt-48">
          <Reveal className="mb-10"><Heading>Prebuilt, then yours</Heading></Reveal>
          <WallLoader />
        </section>

        <section className="mx-auto mt-32 grid max-w-[1320px] gap-x-14 gap-y-10 px-6 sm:mt-44 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <Reveal><Heading>It lives on your computer</Heading></Reveal>
          <dl>
            {FACTS.map(([name, value]) => (
              <div key={name} className="grid gap-x-8 gap-y-1 border-t border-white/12 py-4 last:border-b sm:grid-cols-[9rem_1fr]">
                <dt className="text-[#aab0c2]">{name}</dt>
                <dd className="text-[17px] leading-[1.45] text-pretty text-white">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-40 flex flex-col items-center px-6 text-center sm:mt-56">
          <Heading>Say something</Heading>
          <p className="mt-5 max-w-[27rem] text-[17px] leading-[1.5] text-pretty text-[#c4c8d4]">Bring a clip, or open the podcast from this page and take it apart.</p>
          <div className="mt-8"><TryIt /></div>
        </section>
      </main>

      <footer className="relative mt-28 overflow-hidden">
        <div className="relative z-10 mx-auto flex max-w-[1320px] flex-wrap justify-between gap-x-10 gap-y-2 px-6 text-[13px] text-[#9298a8]">
          <p className="text-pretty">Footage: “Cross-origin fetches” by <a href={SAMPLE_CREDIT.url} target="_blank" rel="noreferrer" className="underline decoration-white/30 underline-offset-2 hover:text-white">{SAMPLE_CREDIT.author}</a>, <a href={SAMPLE_CREDIT.licenceUrl} target="_blank" rel="noreferrer" className="underline decoration-white/30 underline-offset-2 hover:text-white">{SAMPLE_CREDIT.licence}</a>, shortened and edited.</p>
          <p>Drawn and rendered with Remotion.</p>
        </div>
        <div className="mt-10 -mb-[7.5%] px-[3vw]"><DitherMark /></div>
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-b from-transparent to-app" />
      </footer>
    </div>
  );
}
