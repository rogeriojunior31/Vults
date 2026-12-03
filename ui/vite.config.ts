import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  clearScreen: false,
  server: { host: "127.0.0.1", port: 1420, strictPort: true },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        island: resolve(here, "index.html"),
        dictation: resolve(here, "dictation.html"),
        settings: resolve(here, "settings.html"),
        widget: resolve(here, "widget.html"),
        nest: resolve(here, "nest.html"),
        setup: resolve(here, "setup.html"),
        preview: resolve(here, "preview.html"),
      },
    },
  },
});
