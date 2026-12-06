import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const repo = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The HTML pages live in pages/ (Vite's root); each builds to the same name at the site root.
// data/ is served as static files: /congreso/index.json, /congreso/2023.json, ...
export default defineConfig({
  root: repo("pages"),
  publicDir: repo("data"),
  envDir: repo("."), // .env stays at the repo root
  base: "./",
  // The pages load "/src/..." (outside the root): point that at the repo's src/, in dev and in the build.
  resolve: { alias: [{ find: /^\/src\//, replacement: repo("src") + "/" }] },
  build: {
    outDir: repo("dist"),
    emptyOutDir: true,
    // Three pages: the simulator, the minigame and "Sobre el proyecto"
    rollupOptions: {
      input: { main: repo("pages/index.html"), sobre: repo("pages/sobre.html"), juego: repo("pages/juego.html") },
    },
  },
  test: { root: repo("."), include: ["src/**/*.test.ts"] },
} as never);
