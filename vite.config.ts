import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { listCardImages, resolveCardImage } from "./src/data/cardFiles";

function cardsRoot(): string {
  return path.join(process.cwd(), "cards");
}

function cardsPlugin() {
  return {
    name: "cipher-cards",
    configureServer(server: {
      middlewares: {
        use: (
          path: string,
          handler: (
            req: { url?: string },
            res: {
              statusCode: number;
              end: (body?: string) => void;
              setHeader: (k: string, v: string) => void;
            },
          ) => void,
        ) => void;
      };
    }) {
      server.middlewares.use("/cards-index", (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(listCardImages(cardsRoot())));
      });
      server.middlewares.use("/cards", (req, res) => {
        const fileName = decodeURIComponent((req.url ?? "/").replace(/^\//, ""));
        const filePath = resolveCardImage(cardsRoot(), fileName);
        if (!filePath) {
          res.statusCode = 404;
          res.end("missing");
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        const types: Record<string, string> = {
          ".png": "image/png",
          ".jpg": "image/jpeg",
          ".jpeg": "image/jpeg",
          ".webp": "image/webp",
        };
        res.setHeader("Content-Type", types[ext] ?? "application/octet-stream");
        fs.createReadStream(filePath).pipe(res as unknown as NodeJS.WritableStream);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), cardsPlugin()],
  base: "./",
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
