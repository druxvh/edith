/**
 * Settings of motion graphics that hold a picture's address. The server has to know, to check
 * where a picture comes from before it renders one, and it cannot load the graphics themselves.
 * A test keeps this in step with them.
 */
export const PICTURE_PARAMS: Readonly<Record<string, readonly string[]>> = {
  browser: ["image"],
  glass_name: ["image"],
  now_playing: ["image"],
  photo_pile: ["first", "second", "third", "fourth"],
  phone: ["image"],
  post: ["image"],
  quote: ["image"],
};
