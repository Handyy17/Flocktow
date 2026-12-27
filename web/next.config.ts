import type { NextConfig } from "next";

const config: NextConfig = {
  // An isolated build can coexist with the user's currently running server.
  distDir: process.env.FLOCKTOW_BUILD_DIR || ".next",
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"] } } },
  devIndicators: false,
  poweredByHeader: false,
  // Login arguments contain the password. Never print action payloads in dev.
  logging: { serverFunctions: false },
  // Keep session and inventory reads fresh across development hot reloads.
  experimental: { serverComponentsHmrCache: false },
};

export default config;
