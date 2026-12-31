import type { Param } from "../../types/timeline";
import * as accents from "./accents";
import * as atmosphere from "./atmosphere";
import * as audience from "./audience";
import * as backdrops from "./backdrops";
import * as brand from "./brand";
import * as camera from "./camera";
import * as charts from "./charts";
import * as data from "./data";
import { resolveParams, type GraphicDef } from "./define";
import * as extras from "./extras";
import * as gatherings from "./gatherings";
import * as glass from "./glass";
import * as grounds from "./grounds";
import * as interfaces from "./interface";
import * as kinetic from "./kinetic";
import * as lettering from "./lettering";
import * as light from "./light";
import * as maps from "./maps";
import * as mockups from "./mockups";
import * as objects from "./objects";
import * as pictures from "./pictures";
import * as pieces from "./pieces";
import * as reading from "./reading";
import * as scenes from "./scenes";
import * as sketch from "./sketch";
import * as social from "./social";
import * as sound from "./sound";
import * as story from "./story";
import * as text from "./text";

/** Every motion graphic by the name stored in a project. Names are written to be read: "word_reveal" shows as "Word reveal". */
export const MOTION_GRAPHICS: Record<string, GraphicDef> = {
  ...reading.GRAPHICS, ...pictures.GRAPHICS, ...gatherings.GRAPHICS, ...brand.GRAPHICS, ...pieces.GRAPHICS, ...extras.GRAPHICS, ...maps.GRAPHICS,
  keynote_headline: kinetic.headline, editorial_headline: kinetic.editorialHeadline, video_in_type: kinetic.videoText, slab_title: kinetic.slabs, flap_board: kinetic.flapBoard, deep_type: kinetic.deepType, turning_badge: kinetic.roundBadge, designer_cursor: kinetic.selection, fading_lines: kinetic.lineByLine,
  glass_panel: glass.glassPanel, live_pill: glass.liveIsland, glass_name: glass.glassName, voice_note: glass.voiceNote, now_playing: glass.nowPlaying, ai_prompt: glass.aiPrompt,
  glowing_chart: data.areaChart, activity_rings: data.activityRings, bento_stats: data.bento, bar_race: data.barRace, dot_matrix: data.dotMatrix, to_scale: data.bubbles, activity_grid: data.activityGrid, globe: data.globe, connected: data.connected,
  scribble: sketch.scribble, torn_paper: sketch.paperStrips, cutout_letters: sketch.cutoutLetters, sticky_note: sketch.stickyNote, hand_list: sketch.handList, photo_pile: sketch.photoPile,
  keyboard_keys: interfaces.keyboardKeys, article: interfaces.article, calendar_page: interfaces.calendarPage, price_drop: interfaces.priceDrop, review: interfaces.review, live_reactions: interfaces.reactions,
  glowing_edges: light.glowFrame, lens_flare: light.lensFlare, light_sweep: light.lightBeam,
  word_reveal: text.wordReveal, highlighter: text.highlighter, scramble: text.scramble, sliced_title: text.slicedTitle, text_rows: text.ticker, wave_text: text.waveText,
  shine_text: text.shineText, outline_fill: text.outlineFill, echo_text: text.echoText, word_swap: text.wordSwap, stacked_type: text.bigType, neon_sign: text.neonSign, sticker_text: text.stickerText,
  burst: accents.burst, confetti: accents.confetti, spotlight: accents.spotlight, speed_lines: accents.speedLines, moving_arrows: accents.arrows, pulse_rings: accents.rings, icon_badge: accents.iconBadge, twinkles: accents.sparkles,
  timeline: story.timelineGraphic, gauge: story.gauge, ranking: story.ranking, people_count: story.peopleGrid, versus: story.versus, quote: story.quoteCard, definition: story.definition, feature_table: story.featureTable, rolling_number: story.odometer, flow: story.flow,
  browser: mockups.browser, code: mockups.code, terminal: mockups.terminal, search_bar: mockups.searchBar, notifications: mockups.notifications, chat: mockups.chat, click: mockups.cursorClick, phone: mockups.phone, post: mockups.post,
  viewfinder: camera.viewfinder, cinema_bars: camera.letterbox, camcorder: camera.camcorder, progress_bar: camera.progressBar, news_bar: camera.newsTicker, border: camera.borderFrame,
  voice_visualiser: sound.visualizer,
  subscribe: social.subscribe, poll: social.poll, where_to_follow: social.handles, end_screen: social.endScreen,
  radar: charts.radarChart, funnel: charts.funnel, hundred_squares: charts.waffle, solid_columns: charts.solidColumns, price_candles: charts.candles, pyramid: charts.pyramid, overlap: charts.venn, world_map: charts.worldMap,
  podium: scenes.podium, roadmap: scenes.roadmap, for_and_against: scenes.prosCons, myth_and_fact: scenes.mythFact, before_and_after: scenes.beforeAfter, task_board: scenes.kanban, credits: scenes.credits, chapter: scenes.chapter, magazine_cover: scenes.magazineCover,
  email: objects.email, video_player: objects.videoPlayer, incoming_call: objects.incomingCall, spreadsheet: objects.spreadsheet, qr_code: objects.qrCode, ticket: objects.ticket, receipt: objects.receipt, route: objects.routeMap, weather: objects.weather, record_player: objects.vinyl,
  falling: atmosphere.falling, fireworks: atmosphere.fireworks, targeting: atmosphere.hud, pointer_label: atmosphere.pointerLabel, film_countdown: atmosphere.filmLeader,
  letter_tiles: lettering.letterTiles, balloon_letters: lettering.balloons, chalkboard: lettering.chalkboard, rubber_stamp: lettering.rubberStamp, glitch_title: lettering.glitchTitle,
  milestone: audience.milestone, comment: audience.comment,
  backdrop_waves: grounds.waves, backdrop_lava: grounds.lava, backdrop_contours: grounds.contours, backdrop_tiles: grounds.tileWall, backdrop_tunnel: grounds.wireTunnel,
  backdrop_mesh: light.meshBackdrop, backdrop_beams: light.beamsBackdrop, backdrop_stars: light.starfield, backdrop_silk: light.silkBackdrop,
  backdrop_aurora: backdrops.aurora, backdrop_grid: backdrops.gridFloor, backdrop_dots: backdrops.dotWave, backdrop_dither: backdrops.ditherHills, backdrop_shapes: backdrops.floatingShapes, backdrop_sunburst: backdrops.sunburst,
};

/** A project from a newer version may name a graphic this one does not have. */
export const graphicDef = (kind: string): GraphicDef | undefined => (Object.hasOwn(MOTION_GRAPHICS, kind) ? MOTION_GRAPHICS[kind] : undefined);
export const graphicParams = (kind: string, params: Record<string, Param>): Record<string, Param> => {
  const def = graphicDef(kind);
  return def ? resolveParams(def, params) : {};
};
