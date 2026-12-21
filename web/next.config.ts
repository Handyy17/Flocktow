import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  // Login arguments contain the password. Never print action payloads in dev.
  logging: { serverFunctions: false },
  // Keep session and inventory reads fresh across development hot reloads.
  experimental: { serverComponentsHmrCache: false },
};

export default config;
