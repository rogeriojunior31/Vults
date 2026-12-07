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
      output: {
        manualChunks(id) {
          if (id.includes("/src/i18n/pt-BR.") || id.includes("\\src\\i18n\\pt-BR.")) return "i18n-pt-br";
          if (id.includes("/src/i18n/es.") || id.includes("\\src\\i18n\\es.")) return "i18n-es";
          if (id.includes("/src/i18n/zh.") || id.includes("\\src\\i18n\\zh.")) return "i18n-zh";
          if (id.includes("/src/character/") || id.includes("\\src\\character\\")) return "character";
          if (id.includes("/src/cards/") || id.includes("\\src\\cards\\")) return "cards";
          return undefined;
        },
      },
    },
  },
});
