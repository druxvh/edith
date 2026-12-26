/**
 * Settings of motion graphics that hold a picture's address. The server has to know, to check
 * where a picture comes from before it renders one, and it cannot load the graphics themselves.
 * A test keeps this in step with them.
 */
export const PICTURE_PARAMS: Readonly<Record<string, readonly string[]>> = {
  before_and_after: ["first", "second"],
  browser: ["image"],
  comment: ["image"],
  glass_name: ["image"],
  incoming_call: ["image"],
  now_playing: ["image"],
  photo_pile: ["first", "second", "third", "fourth"],
  phone: ["image"],
  post: ["image"],
  quote: ["image"],
  record_player: ["image"],
  video_player: ["image"],
};
