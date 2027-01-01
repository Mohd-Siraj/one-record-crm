import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite loads its own WASM files, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // Files read at run time, which a hosted build would otherwise leave out.
  outputFileTracingIncludes: { "/*": ["./lib/schema.sql", "./data/samples/*.csv", "./node_modules/@electric-sql/pglite/dist/*.{wasm,data}"] },
  turbopack: { root: import.meta.dirname },
};
export default config;
