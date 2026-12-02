import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";
import {
  loadQuartierSlugs,
  missingQuartierHtml,
  quartierPages,
  writeQuartierPages,
  writeSeo,
} from "./scripts/write-seo.mjs";
import { resolveQuartierRequest } from "./src/quartier-path.ts";

const basemapProxy = {
  "/basemap": {
    target: "https://tiles.openfreemap.org",
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/basemap/, ""),
  },
};

function rewriteQuartiers(req: { url?: string }, _res: unknown, next: () => void) {
  const url = req.url ?? "";
  const path = url.split("?")[0];
  if (path === "/quartiers" || path === "/quartiers/") {
    req.url = `/quartiers.html${url.slice(path.length)}`;
  }
  next();
}

function quartierPagesMiddleware(
  slugs: Set<string>,
  mode: "dev" | "preview",
) {
  const missing = missingQuartierHtml();
  return (
    req: { url?: string },
    res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void },
    next: () => void,
  ) => {
    const url = req.url ?? "";
    const path = url.split("?")[0] ?? url;
    const result = resolveQuartierRequest(path, slugs);
    if (result.type === "map") {
      const dest =
        mode === "dev" ? "/index.html" : `/quartier/${result.slug}.html`;
      req.url = `${dest}${url.slice(path.length)}`;
      next();
      return;
    }
    if (result.type === "missing") {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(missing);
      return;
    }
    next();
  };
}

function seoPlugin() {
  const write = () => writeSeo(process.cwd());
  return {
    name: "marseille-seo",
    buildStart: write,
    closeBundle() {
      const root = process.cwd();
      const built = join(root, "dist", "index.html");
      if (!existsSync(built)) return;
      const quartiers = JSON.parse(
        readFileSync(join(root, "public", "data", "quartiers.geojson"), "utf8"),
      );
      writeQuartierPages(
        readFileSync(built, "utf8"),
        quartierPages(quartiers),
        join(root, "dist", "quartier"),
      );
    },
    configureServer(server) {
      write();
      const slugs = loadQuartierSlugs(process.cwd());
      server.middlewares.use(rewriteQuartiers);
      server.middlewares.use(quartierPagesMiddleware(slugs, "dev"));
    },
    configurePreview(server) {
      write();
      const slugs = loadQuartierSlugs(process.cwd());
      server.middlewares.use(rewriteQuartiers);
      server.middlewares.use(quartierPagesMiddleware(slugs, "preview"));
    },
  };
}

export default defineConfig({
  plugins: [seoPlugin()],
  server: { proxy: basemapProxy },
  preview: { proxy: basemapProxy },
});
