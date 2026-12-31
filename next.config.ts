import type { NextConfig } from "next";

/**
 * Hosts a page may talk to, apart from this app itself. Models and services are asked by the server, so what is left
 * is the ground of maps, and the typefaces of videos, which Remotion fetches from Google Fonts.
 */
const ASKED = ["https://fonts.gstatic.com", "https://tiles.openfreemap.org", "https://tiles.versatiles.org", "https://tiles.mapterhorn.com", "https://gibs.earthdata.nasa.gov", "https://api.maptiler.com"];
/** Small pictures of videos on YouTube and of street photos, shown while someone chooses. */
const PICTURES = ["https://i.ytimg.com", "https://*.panoramax.xyz", "https://*.openstreetmap.fr", "https://*.ign.fr", "https://*.fbcdn.net"];

/**
 * What a page of Edith may load, and from where. Keys are kept in the browser, so this makes sure that nothing on a
 * page can send them anywhere, whatever else goes wrong. Scripts in the page itself are allowed, because static pages
 * bring their first ones along that way.
 */
const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${PICTURES.join(" ")}`,
  "media-src 'self' data: blob:",
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self' data: blob: ${ASKED.join(" ")}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  // The badge would sit on top of the timeline's track names. Errors still show.
  devIndicators: false,
  // Lets the dev server be opened by address as well as by name.
  allowedDevOrigins: ["127.0.0.1"],
  // Says nothing about what it runs on.
  poweredByHeader: false,
  // Native binaries and webpack live in these; bundling them breaks MP4 export.
  serverExternalPackages: ["@remotion/bundler", "@remotion/renderer", "esbuild"],
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        // The microphone is for recording a voice over. Nothing else about the computer is anyone's business.
        { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), payment=(), usb=(), serial=(), bluetooth=()" },
      ],
    },
    // Pages only. Files that people brought along have a stricter policy of their own. While developing, React needs more than this.
    ...(process.env.NODE_ENV === "production" ? [{ source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: POLICY }] }] : []),
  ],
};

export default nextConfig;
