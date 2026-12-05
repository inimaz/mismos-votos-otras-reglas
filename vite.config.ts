import { defineConfig } from "vite";

// data/ is served as static files: /congreso/index.json, /congreso/2023.json, ...
export default defineConfig({
  publicDir: "data",
  base: "./",
  // Two pages: the simulator and "Sobre el proyecto"
  build: { rollupOptions: { input: { main: "index.html", sobre: "sobre.html" } } },
  test: { include: ["src/**/*.test.ts"] },
} as never);
