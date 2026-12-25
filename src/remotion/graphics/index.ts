import type { Param } from "../../types/timeline";
import * as accents from "./accents";
import * as backdrops from "./backdrops";
import * as camera from "./camera";
import { resolveParams, type GraphicDef } from "./define";
import * as mockups from "./mockups";
import * as social from "./social";
import * as sound from "./sound";
import * as story from "./story";
import * as text from "./text";

/** Every motion graphic by the name stored in a project. Names are written to be read: "word_reveal" shows as "Word reveal". */
export const MOTION_GRAPHICS: Record<string, GraphicDef> = {
  word_reveal: text.wordReveal, highlighter: text.highlighter, scramble: text.scramble, sliced_title: text.slicedTitle, text_rows: text.ticker, wave_text: text.waveText,
  shine_text: text.shineText, outline_fill: text.outlineFill, echo_text: text.echoText, word_swap: text.wordSwap, stacked_type: text.bigType, neon_sign: text.neonSign, sticker_text: text.stickerText,
  burst: accents.burst, confetti: accents.confetti, spotlight: accents.spotlight, speed_lines: accents.speedLines, moving_arrows: accents.arrows, pulse_rings: accents.rings, icon_badge: accents.iconBadge, twinkles: accents.sparkles,
  timeline: story.timelineGraphic, gauge: story.gauge, ranking: story.ranking, people_count: story.peopleGrid, versus: story.versus, quote: story.quoteCard, definition: story.definition, feature_table: story.featureTable, rolling_number: story.odometer, flow: story.flow,
  browser: mockups.browser, code: mockups.code, terminal: mockups.terminal, search_bar: mockups.searchBar, notifications: mockups.notifications, chat: mockups.chat, click: mockups.cursorClick, phone: mockups.phone, post: mockups.post,
  viewfinder: camera.viewfinder, cinema_bars: camera.letterbox, camcorder: camera.camcorder, progress_bar: camera.progressBar, news_bar: camera.newsTicker, border: camera.borderFrame,
  voice_visualiser: sound.visualizer,
  subscribe: social.subscribe, poll: social.poll, where_to_follow: social.handles, end_screen: social.endScreen,
  backdrop_aurora: backdrops.aurora, backdrop_grid: backdrops.gridFloor, backdrop_dots: backdrops.dotWave, backdrop_dither: backdrops.ditherHills, backdrop_shapes: backdrops.floatingShapes, backdrop_sunburst: backdrops.sunburst,
};

/** A project from a newer version may name a graphic this one does not have. */
export const graphicDef = (kind: string): GraphicDef | undefined => (Object.hasOwn(MOTION_GRAPHICS, kind) ? MOTION_GRAPHICS[kind] : undefined);
export const graphicParams = (kind: string, params: Record<string, Param>): Record<string, Param> => {
  const def = graphicDef(kind);
  return def ? resolveParams(def, params) : {};
};
