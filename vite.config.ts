import { defineConfig } from "vite";

// data/ is served as static files: /congreso/index.json, /congreso/2023.json, ...
export default defineConfig({
  publicDir: "data",
  base: "./",
  test: { include: ["src/**/*.test.ts"] },
} as never);
