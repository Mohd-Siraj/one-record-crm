import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite loads its own WASM files, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  turbopack: { root: import.meta.dirname },
};
export default config;
