/** Motion graphics that are drawn by the graphics card, which the browser that makes a video has to be told about. */
export const DRAWN_BY_CARD: ReadonlySet<string> = new Set(["map_journey", "look_around"]);

/**
 * Settings of motion graphics that hold a picture's address. The server has to know, to check
 * where a picture comes from before it renders one, and it cannot load the graphics themselves.
 * A test keeps this in step with them.
 */
export const PICTURE_PARAMS: Readonly<Record<string, readonly string[]>> = {
  before_and_after: ["first", "second"],
  browser: ["image"],
  comment: ["image"],
  evidence_board: ["pictures"],
  glass_name: ["image"],
  headline_cuts: ["pictures"],
  incoming_call: ["image"],
  intro_card: ["image", "picture"],
  logo_bug: ["image"],
  look_around: ["photo"],
  logo_reveal: ["image"],
  meet: ["image"],
  now_playing: ["image"],
  outro_card: ["image"],
  phone: ["image"],
  photo_flash: ["pictures"],
  photo_pile: ["first", "second", "third", "fourth"],
  picture_cards: ["pictures"],
  picture_reel: ["pictures"],
  picture_wall: ["pictures"],
  picture_years: ["pictures"],
  post: ["image"],
  quote: ["image"],
  read_along: ["image"],
  record_player: ["image"],
  time_journey: ["pictures"],
  topic_bar: ["image"],
  video_player: ["image"],
  word_collage: ["pictures"],
};
