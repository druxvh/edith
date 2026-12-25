import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // The badge would sit on top of the timeline's track names. Errors still show.
  devIndicators: false,
  // Lets the dev server be opened by address as well as by name.
  allowedDevOrigins: ["127.0.0.1"],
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
};

export default nextConfig;
