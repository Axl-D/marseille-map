import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

export const SITE_URL = "https://marseille-map.vercel.app";
/** Same order as src/arrondissement-colors.ts keys 1–16. */
export const ARRONDISSEMENT_GRID = [
  "#f2d48a",
  "#e0b85c",
  "#c9b4d9",
  "#e89a4a",
  "#f0c49a",
  "#efe07a",
  "#e8d5b0",
  "#e8b4c8",
  "#e0c8a0",
  "#f3e6c4",
  "#b5d4a8",
  "#b4c6e4",
  "#e0b0cc",
  "#f0e8b8",
  "#a8b8c8",
  "#f0c4b0",
];

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function arrondissementPhrase(n) {
  return n === "1" ? "1er arrondissement" : `${n}e arrondissement`;
}

function loadJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function robotsTxt() {
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /basemap/",
    "",
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    "",
  ].join("\n");
}

function fold(value) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
}

export function quartierSlug(name) {
  return fold(String(name))
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function quartierPages(quartiers) {
  const pages = [];
  const seen = new Set();
  for (const feature of quartiers.features ?? []) {
    const name = feature.properties?.name ?? "";
    const slug = quartierSlug(name);
    if (!slug) throw new Error(`empty quartier slug for ${name}`);
    if (seen.has(slug)) throw new Error(`duplicate quartier slug ${slug}`);
    seen.add(slug);
    pages.push({
      slug,
      name,
      arrondissement: String(feature.properties?.arrondissement ?? ""),
      iris_names: feature.properties?.iris_names ?? [],
    });
  }
  return pages;
}

export function loadQuartierSlugs(rootDir) {
  const quartiers = loadJson(join(rootDir, "public", "data", "quartiers.geojson"));
  return new Set(quartierPages(quartiers).map((page) => page.slug));
}

function sitemapXml(paths) {
  const urls = paths
    .map((path) => `  <url><loc>${SITE_URL}${path}</loc></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

export function injectQuartierSeo(html, page) {
  const phrase = arrondissementPhrase(page.arrondissement);
  const title = `${page.name} — ${phrase}, Marseille`;
  const description = `Quartier ${page.name}, ${phrase} de Marseille. Contours IGN / INSEE (IRIS).`;
  const url = `${SITE_URL}/quartier/${page.slug}`;
  const irisItems = (page.iris_names ?? [])
    .map((name) => `<li>${esc(name)}</li>`)
    .join("");
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Place",
    name: page.name,
    url,
    containedInPlace: {
      "@type": "AdministrativeArea",
      name: `${phrase}, Marseille`,
    },
  });
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
      `<meta name="description" content="${esc(description)}" />`,
    )
    .replace(
      /<link rel="canonical" href="[^"]*"\s*\/>/,
      `<link rel="canonical" href="${esc(url)}" />`,
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:url" content="${esc(url)}" />`,
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:title" content="${esc(title)}" />`,
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:description" content="${esc(description)}" />`,
    )
    .replace(
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      `<script type="application/ld+json">${jsonLd}</script>`,
    )
    .replace(
      /<aside id="info-panel"[^>]*>[\s\S]*?<\/aside>/,
      `<aside id="info-panel" class="panel" aria-live="polite">
      <h2 id="info-name">${esc(page.name)}</h2>
      <p id="info-arr">${esc(phrase)}</p>
      <ul id="info-iris"${irisItems ? "" : " hidden"}>${irisItems}</ul>
    </aside>`,
    );
}

export function writeQuartierPages(indexHtml, pages, outDir) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const page of pages) {
    writeFileSync(join(outDir, `${page.slug}.html`), injectQuartierSeo(indexHtml, page));
  }
}

export function missingQuartierHtml() {
  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Quartier introuvable — Marseille</title>
    <link rel="canonical" href="${SITE_URL}/quartiers" />
  </head>
  <body>
    <p>Ce quartier n'est pas sur la carte.</p>
    <p><a href="/quartiers">Liste des 111 quartiers</a></p>
  </body>
</html>
`;
}

export function quartiersHtml(quartiers) {
  const byArr = new Map();
  for (const feature of quartiers.features ?? []) {
    const n = String(feature.properties?.arrondissement ?? "");
    if (!byArr.has(n)) byArr.set(n, []);
    byArr.get(n).push(feature);
  }
  const sections = [...byArr.entries()]
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([n, members]) => {
      const items = members
        .slice()
        .sort((a, b) =>
          String(a.properties.name).localeCompare(String(b.properties.name), "fr"),
        )
        .map((feature) => {
          const name = feature.properties.name ?? "";
          const href = `/quartier/${quartierSlug(name)}`;
          return `        <li><a class="quartier" href="${esc(href)}">${esc(name)}</a></li>`;
        })
        .join("\n");
      return `      <section>
        <h2>${esc(arrondissementPhrase(n))}</h2>
        <ul>
${items}
        </ul>
      </section>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Les 111 quartiers de Marseille</title>
    <meta
      name="description"
      content="Liste des 111 quartiers officiels de Marseille, regroupés par arrondissement. Carte IGN / INSEE Contours IRIS."
    />
    <link rel="canonical" href="${SITE_URL}/quartiers" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <style>
      :root {
        --hud-ink: #2a2430;
        --hud-muted: rgb(42 36 48 / 0.48);
        --hud-paper: #f7f2ea;
        --hud-line: #d8cfc3;
        --hud-sans: "IBM Plex Sans", "Segoe UI", sans-serif;
      }
      body {
        margin: 0 auto;
        max-width: 52rem;
        padding: 1.5rem 1.25rem 3rem;
        font-family: var(--hud-sans);
        color: var(--hud-ink);
        background: var(--hud-paper);
        line-height: 1.45;
      }
      h1 { font-size: 1.5rem; font-weight: 600; margin: 0 0 0.5rem; }
      h2 { font-size: 1rem; font-weight: 600; margin: 1.5rem 0 0.5rem; }
      p { color: var(--hud-muted); margin: 0 0 1rem; }
      a { color: var(--hud-ink); }
      ul { margin: 0; padding-left: 1.2rem; }
      li { margin: 0.15rem 0; }
      .back { font-size: 0.8rem; letter-spacing: 0.06em; text-transform: uppercase; }
    </style>
  </head>
  <body>
    <p class="back"><a href="/">Carte</a></p>
    <h1>Les 111 quartiers de Marseille</h1>
    <p>
      Découpage officiel en 16 arrondissements et 111 quartiers.
      Contours IGN / INSEE (IRIS). Pas de POI. Ouvrir un nom pour le voir sur la carte.
    </p>
${sections}
  </body>
</html>
`;
}

function hexRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const payload = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(payload));
  return Buffer.concat([len, payload, crc]);
}

function writeGridPng(size) {
  const cell = Math.floor(size / 4);
  const pad = Math.floor((size - cell * 4) / 2);
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const cx = Math.min(3, Math.max(0, Math.floor((x - pad) / cell)));
      const cy = Math.min(3, Math.max(0, Math.floor((y - pad) / cell)));
      const inside =
        x >= pad && y >= pad && x < pad + cell * 4 && y < pad + cell * 4;
      const [r, g, b] = inside
        ? hexRgb(ARRONDISSEMENT_GRID[cy * 4 + cx])
        : hexRgb("#f7f2ea");
      const i = row + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function pngToIco(png, size) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = size;
  header[7] = size;
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, png]);
}

export function faviconSvg() {
  const cells = ARRONDISSEMENT_GRID.map((color, i) => {
    const x = (i % 4) * 4;
    const y = Math.floor(i / 4) * 4;
    return `<rect x="${x}" y="${y}" width="4" height="4" fill="${color}"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${cells}</svg>\n`;
}

function writeFavicons(publicDir) {
  const png32 = writeGridPng(32);
  writeFileSync(join(publicDir, "favicon.svg"), faviconSvg());
  writeFileSync(join(publicDir, "favicon.ico"), pngToIco(png32, 32));
  writeFileSync(join(publicDir, "apple-touch-icon.png"), writeGridPng(180));
}

export function writeSeo(rootDir) {
  const publicDir = join(rootDir, "public");
  mkdirSync(publicDir, { recursive: true });
  const quartiers = loadJson(join(publicDir, "data", "quartiers.geojson"));
  const pages = quartierPages(quartiers);
  writeFileSync(join(publicDir, "robots.txt"), robotsTxt());
  writeFileSync(
    join(publicDir, "sitemap.xml"),
    sitemapXml(["/", "/quartiers", ...pages.map((page) => `/quartier/${page.slug}`)]),
  );
  writeFileSync(join(publicDir, "quartiers.html"), quartiersHtml(quartiers));
  writeFavicons(publicDir);
  const indexPath = join(rootDir, "index.html");
  const indexHtml = readFileSync(indexPath, "utf8");
  writeQuartierPages(indexHtml, pages, join(publicDir, "quartier"));
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  writeSeo(join(dirname(fileURLToPath(import.meta.url)), ".."));
}
