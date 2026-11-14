import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["ip2region", "sharp"],
  allowedDevOrigins: ["*.trycloudflare.com"],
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
