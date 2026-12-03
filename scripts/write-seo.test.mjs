import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";
import { SITE_URL, injectQuartierSeo, writeSeo } from "./write-seo.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function fixtureRoot() {
  const dir = mkdtempSync(join(tmpdir(), "seo-"));
  const dataDir = join(dir, "public", "data");
  mkdirSync(dataDir, { recursive: true });
  const quartiers = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          id: 1320401,
          name: "La Blancarde",
          arrondissement: "4",
          ref_insee: "1320401",
          iris_names: ["Chemin de Fer", "Blancarde"],
        },
        geometry: { type: "Polygon", coordinates: [] },
      },
      {
        type: "Feature",
        properties: {
          id: 1320101,
          name: "Belsunce",
          arrondissement: "1",
        },
        geometry: { type: "Polygon", coordinates: [] },
      },
    ],
  };
  const labels = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { id: 1320401, name: "La Blancarde", arrondissement: "4" },
        geometry: { type: "Point", coordinates: [5.407216, 43.300062] },
      },
      {
        type: "Feature",
        properties: { id: 1320101, name: "Belsunce", arrondissement: "1" },
        geometry: { type: "Point", coordinates: [5.377018, 43.299119] },
      },
    ],
  };
  writeFileSync(join(dataDir, "quartiers.geojson"), JSON.stringify(quartiers));
  writeFileSync(join(dataDir, "quartier-labels.geojson"), JSON.stringify(labels));
  writeFileSync(
    join(dir, "index.html"),
    `<!doctype html>
<html lang="fr">
  <head>
    <title>Marseille — 111 quartiers</title>
    <meta name="description" content="Carte des 16 arrondissements et 111 quartiers officiels de Marseille. Contours IGN / INSEE (IRIS). Pas de POI." />
    <link rel="canonical" href="${SITE_URL}/" />
    <meta property="og:url" content="${SITE_URL}/" />
    <meta property="og:title" content="Marseille — 111 quartiers" />
    <meta property="og:description" content="Carte des 16 arrondissements et 111 quartiers officiels de Marseille. Contours IGN / INSEE (IRIS)." />
    <script type="application/ld+json">{"@type":"Map"}</script>
  </head>
  <body>
    <aside id="info-panel" class="panel" hidden>
      <h2 id="info-name"></h2>
      <p id="info-arr"></p>
      <ul id="info-iris"></ul>
    </aside>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`,
  );
  return dir;
}

test("writeSeo emits robots that allow / and disallow /basemap", () => {
  const dir = fixtureRoot();
  writeSeo(dir);
  const robots = readFileSync(join(dir, "public", "robots.txt"), "utf8");
  assert.match(robots, /^User-agent: \*\nAllow: \/\n/m);
  assert.match(robots, /Disallow: \/basemap\//);
  assert.match(robots, new RegExp(`Sitemap: ${SITE_URL}/sitemap.xml`));
});

test("writeSeo sitemap lists home, /quartiers, and each quartier path", () => {
  const dir = fixtureRoot();
  writeSeo(dir);
  const sitemap = readFileSync(join(dir, "public", "sitemap.xml"), "utf8");
  assert.match(sitemap, new RegExp(`<loc>${SITE_URL}/</loc>`));
  assert.match(sitemap, new RegExp(`<loc>${SITE_URL}/quartiers</loc>`));
  assert.match(sitemap, new RegExp(`<loc>${SITE_URL}/quartier/la-blancarde</loc>`));
  assert.match(sitemap, new RegExp(`<loc>${SITE_URL}/quartier/belsunce</loc>`));
  assert.equal([...sitemap.matchAll(/<loc>/g)].length, 4);
});

test("writeSeo directory lists Blancarde under the 4e", () => {
  const dir = fixtureRoot();
  writeSeo(dir);
  const html = readFileSync(join(dir, "public", "quartiers.html"), "utf8");
  assert.match(html, /<html lang="fr">/);
  assert.match(html, /4e arrondissement/);
  const four = html.split("4e arrondissement")[1].split("arrondissement")[0];
  assert.match(four, /La Blancarde/);
  assert.match(html, /href="\/quartier\/la-blancarde"/);
  assert.doesNotMatch(html, /href="\/#13\//);
  assert.doesNotMatch(four, /Belsunce/);
});

test("baked SEO pages have 111 names and Blancarde in the 4e", () => {
  writeSeo(root);
  const html = readFileSync(join(root, "public", "quartiers.html"), "utf8");
  assert.equal([...html.matchAll(/<a class="quartier"/g)].length, 111);
  const four = html.split("4e arrondissement")[1].split("arrondissement")[0];
  assert.match(four, /La Blancarde/);
  const robots = readFileSync(join(root, "public", "robots.txt"), "utf8");
  assert.match(robots, /Disallow: \/basemap\//);
  const sitemap = readFileSync(join(root, "public", "sitemap.xml"), "utf8");
  assert.match(sitemap, new RegExp(`<loc>${SITE_URL}/quartiers</loc>`));
  assert.match(sitemap, new RegExp(`<loc>${SITE_URL}/quartier/la-blancarde</loc>`));
  assert.equal([...sitemap.matchAll(/<loc>/g)].length, 113);
});

test("writeSeo emits unique HTML for each quartier", () => {
  const dir = fixtureRoot();
  writeSeo(dir);
  const html = readFileSync(join(dir, "public", "quartier", "la-blancarde.html"), "utf8");
  assert.match(html, /<title>La Blancarde — 4e arrondissement, Marseille<\/title>/);
  assert.match(html, /rel="canonical" href="https:\/\/marseille-map\.vercel\.app\/quartier\/la-blancarde"/);
  assert.match(html, /id="info-name">La Blancarde</);
  assert.match(html, /id="info-arr">4e arrondissement</);
  assert.match(html, /Chemin de Fer/);
  assert.doesNotMatch(html, /hidden/);
  assert.match(html, /src="\/src\/main\.ts"/);
});

test("injectQuartierSeo rewrites the real homepage template", () => {
  const html = injectQuartierSeo(readFileSync(join(root, "index.html"), "utf8"), {
    slug: "belsunce",
    name: "Belsunce",
    arrondissement: "1",
    iris_names: ["Belsunce"],
  });
  assert.match(html, /<title>Belsunce — 1er arrondissement, Marseille<\/title>/);
  assert.match(html, /rel="canonical" href="https:\/\/marseille-map\.vercel\.app\/quartier\/belsunce"/);
  assert.match(html, /property="og:description"\s+content="Quartier Belsunce/);
  assert.doesNotMatch(html, /Pas de POI/);
  assert.match(html, /id="info-name">Belsunce</);
  assert.match(html, /src="\/src\/main\.ts"/);
});

test("injectQuartierSeo rewrites cloned map HTML", () => {
  const html = injectQuartierSeo(
    `<!doctype html><html><head><title>Marseille — 111 quartiers</title><meta name="description" content="home desc" /><link rel="canonical" href="${SITE_URL}/" /><meta property="og:url" content="${SITE_URL}/" /><meta property="og:title" content="home" /><meta property="og:description" content="home desc" /><script type="application/ld+json">{"@type":"Map"}</script></head><body><aside id="info-panel" class="panel" hidden><h2 id="info-name"></h2><p id="info-arr"></p><ul id="info-iris"></ul></aside></body></html>`,
    {
      slug: "belsunce",
      name: "Belsunce",
      arrondissement: "1",
      iris_names: ["Belsunce"],
    },
  );
  assert.match(html, /<title>Belsunce — 1er arrondissement, Marseille<\/title>/);
  assert.match(html, /\/quartier\/belsunce/);
  assert.match(html, /"@type":"Place"/);
  assert.match(html, /id="info-name">Belsunce</);
});

test("homepage has canonical, description, Quartiers link, and JSON-LD", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  assert.match(html, /rel="canonical"/);
  assert.match(html, /name="description"/);
  assert.match(html, /name="google-site-verification"/);
  assert.match(html, /content="RhQ5O0d5PsuQ40RtWXKyzb9B8CK-UbR83wBFjA7PS7k"/);
  assert.match(html, /href="\/quartiers"/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /"@type": "Dataset"/);
  assert.match(
    html,
    /"description": "Contours IRIS de Marseille, coédition IGN et INSEE\. Découpage en 16 arrondissements et 111 quartiers officiels\."/,
  );
  assert.match(
    html,
    /"license": "https:\/\/www\.etalab\.gouv\.fr\/licence-ouverte-open-licence"/,
  );
  assert.match(html, /favicon.ico/);
});

test("writeSeo emits a 16-cell arrondissement favicon", () => {
  const dir = fixtureRoot();
  writeSeo(dir);
  const svg = readFileSync(join(dir, "public", "favicon.svg"), "utf8");
  assert.equal([...svg.matchAll(/<rect /g)].length, 16);
  assert.match(svg, /#e89a4a/);
});
