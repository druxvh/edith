/**
 * A colour, and nothing that could be anything else. Colours are written into styles and into drawings the way they
 * are, and they come from files people share and from models, so a longer string that only begins like one is refused.
 */
const COLOUR = /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgb|hsl)a?\([-+\d.,%/\s]{3,60}\)|[a-z]{3,24})$/i;
export const isColour = (value: string): boolean => COLOUR.test(value);
