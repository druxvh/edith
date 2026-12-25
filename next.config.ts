import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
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
