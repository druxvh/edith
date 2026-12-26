/**
 * Where there is land, as dots on rows 2.5 degrees apart from 56 south to 80 north. Rows near
 * the poles have fewer dots, so they are evenly spread on a globe. One bit a dot, six to a letter.
 * Worked out from Natural Earth, which is in the public domain.
 */
const PACKED =
  "AAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAMAAAAAAAAAAAAAADAAAAAAAAAAAAAAABgAAAAAAAAAAgAAAADgAAAAAAAAAAAAAAAAMAAAAAAAAAAIAAAAAAD4AAAAAAAAAAACAAAAAD4AAAAAAAAAA8BAAAAAAPwAAA" +
  "MAAAADj8AAAAAAAH8AAAHgAAAA__gAAAAAAAf4AAAPgAAAA__wAAAAAAAH-AAAH8AAAAH_-AAAAAAAAf8AAAP4QAAAP_8AAAAAAAAf_AAAP-MAAAB_-AAAAAAAAD_8AAA_4wAAAB_4AAAAAAAAP_8AAB_8wAAAA-" +
  "QAAAAAAAAP_8AAA_-IAAAADAAAAAAAAAD__wAAH_wAAAAAAAAAAAAAAA___AAAf-AAAACUFAAAAAAAAD__8AAB_4AAAAgBfQAAAAAAAH__wAAD_4AAADFB4AAAAAAAAH_-AAAH_8AAACdiAAAAAAAAAD_8AAAH_-" +
  "AAAEeQAAAAAAAAAB_4AAAH__gAAKGAAAAAAAAAAD_AAAf___gAAAEgAAAAAAAAAP8AAD___-AAAgAAAAAAAAAAEIAAAf___IAQBwAAAAAAAAADgAAAH___8AGA8MAAAAAAAAHgAAAD___ngHB8AAAAAAAAA5AgAA" +
  "H___fgeHgAAAAAAAAHAQAAA___3-P5_AAAAAAAADwAAAAP___8P__4AAAAAAAXgAAAAf__fP___gAAAAAAH8IAAAD___f___wAAAAAAP_wAAAH-a_____IAAAAAD_-AAAB8Af___-MAAAAAf_8AAAJwH____kwAA" +
  "AAP_-AAAMBf3__-QgAAAB__4AADi6Z___4AAAAB__8AAD3jf___2AAAA__-AAD_ff___AAAAP__YAD_____-AAAB_9-AB______AAAH__4AM_____BAAH_nAABf___wwGP-MAAF____ED__EEAb____YP_1mIP__" +
  "__7_-zEOe__8f-54HH__wDc-AL_4AQPAA4AA3gAQAB5AA";
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const RAD = Math.PI / 180;

export type Vector = [x: number, y: number, z: number];
export const onGlobe = (lat: number, lon: number): Vector => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];

let dots: Vector[] | undefined;
export function landDots(): Vector[] {
  if (dots) return dots;
  dots = [];
  let bit = 0;
  for (let lat = -56; lat <= 80; lat += 2.5) {
    const count = Math.round(144 * Math.cos(lat * RAD));
    for (let i = 0; i < count; i++, bit++) {
      if ((ABC.indexOf(PACKED[Math.floor(bit / 6)]) >> (5 - (bit % 6))) & 1) dots.push(onGlobe(lat, (i / count) * 360 - 180));
    }
  }
  return dots;
}

/** Cities by name, so a place can be typed the way people say it. */
const CITIES: Record<string, [number, number]> = {
  "london": [51.5, -0.1], "paris": [48.9, 2.4], "berlin": [52.5, 13.4], "madrid": [40.4, -3.7], "rome": [41.9, 12.5], "lisbon": [38.7, -9.1], "amsterdam": [52.4, 4.9], "dublin": [53.3, -6.3],
  "stockholm": [59.3, 18.1], "oslo": [59.9, 10.8], "copenhagen": [55.7, 12.6], "warsaw": [52.2, 21], "vienna": [48.2, 16.4], "athens": [38, 23.7], "istanbul": [41, 29], "kyiv": [50.5, 30.5], "moscow": [55.8, 37.6],
  "new york": [40.7, -74], "san francisco": [37.8, -122.4], "los angeles": [34.1, -118.2], "seattle": [47.6, -122.3], "austin": [30.3, -97.7], "chicago": [41.9, -87.6], "miami": [25.8, -80.2], "boston": [42.4, -71.1], "denver": [39.7, -105], "washington": [38.9, -77],
  "toronto": [43.7, -79.4], "vancouver": [49.3, -123.1], "montreal": [45.5, -73.6], "mexico city": [19.4, -99.1], "bogota": [4.7, -74.1], "lima": [-12, -77], "santiago": [-33.4, -70.7], "buenos aires": [-34.6, -58.4], "sao paulo": [-23.5, -46.6], "rio de janeiro": [-22.9, -43.2],
  "cairo": [30, 31.2], "lagos": [6.5, 3.4], "accra": [5.6, -0.2], "nairobi": [-1.3, 36.8], "cape town": [-33.9, 18.4], "johannesburg": [-26.2, 28], "casablanca": [33.6, -7.6], "addis ababa": [9, 38.8],
  "dubai": [25.2, 55.3], "riyadh": [24.7, 46.7], "tel aviv": [32.1, 34.8], "tehran": [35.7, 51.4], "karachi": [24.9, 67], "mumbai": [19.1, 72.9], "delhi": [28.6, 77.2], "bangalore": [13, 77.6], "dhaka": [23.8, 90.4],
  "singapore": [1.35, 103.8], "bangkok": [13.8, 100.5], "jakarta": [-6.2, 106.8], "kuala lumpur": [3.1, 101.7], "manila": [14.6, 121], "hanoi": [21, 105.8], "hong kong": [22.3, 114.2], "shanghai": [31.2, 121.5], "beijing": [39.9, 116.4], "taipei": [25, 121.5],
  "seoul": [37.6, 127], "tokyo": [35.7, 139.7], "osaka": [34.7, 135.5], "sydney": [-33.9, 151.2], "melbourne": [-37.8, 145], "auckland": [-36.8, 174.8], "honolulu": [21.3, -157.9],
};
/** "Tokyo" or "The studio: 48.2, 16.4". Null when the place is not known. */
export function placeFrom(line: string): { name: string; lat: number; lon: number } | null {
  const own = /^(.*?):\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(line);
  if (own) return { name: own[1].trim(), lat: Math.max(-90, Math.min(90, Number(own[2]))), lon: Number(own[3]) };
  const known = CITIES[line.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")];
  return known ? { name: line.trim(), lat: known[0], lon: known[1] } : null;
}
