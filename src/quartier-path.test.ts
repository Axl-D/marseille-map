import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  findQuartierBySlug,
  parseQuartierPath,
  pathForPinnedQuartier,
  quartierPath,
  quartierSlug,
  resolveQuartierRequest,
} from "./quartier-path.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("quartierSlug folds French names", () => {
  assert.equal(quartierSlug("Belsunce"), "belsunce");
  assert.equal(quartierSlug("La Blancarde"), "la-blancarde");
  assert.equal(quartierSlug("Îles du Frioul"), "iles-du-frioul");
  assert.equal(quartierSlug("Hôtel de Ville"), "hotel-de-ville");
  assert.equal(quartierSlug("L'Estaque"), "lestaque");
});

test("parseQuartierPath reads /quartier/:slug", () => {
  assert.equal(parseQuartierPath("/quartier/belsunce"), "belsunce");
  assert.equal(parseQuartierPath("/quartier/la-blancarde/"), "la-blancarde");
  assert.equal(parseQuartierPath("/quartiers"), null);
  assert.equal(parseQuartierPath("/"), null);
});

test("quartierPath is the public URL", () => {
  assert.equal(quartierPath("Belsunce"), "/quartier/belsunce");
});

test("baked 111 quartier slugs are unique", () => {
  const quartiers = JSON.parse(
    readFileSync(join(root, "public/data/quartiers.geojson"), "utf8"),
  );
  const slugs = quartiers.features.map((f) => quartierSlug(f.properties.name));
  assert.equal(slugs.length, 111);
  assert.equal(new Set(slugs).size, 111);
  const blancarde = findQuartierBySlug(quartiers.features, "la-blancarde");
  assert.equal(blancarde?.properties.arrondissement, "4");
  assert.equal(findQuartierBySlug(quartiers.features, "belsunce")?.properties.name, "Belsunce");
});

test("resolveQuartierRequest maps known slugs and 404s the rest", () => {
  const slugs = new Set(["belsunce", "la-blancarde"]);
  assert.deepEqual(resolveQuartierRequest("/quartier/belsunce", slugs), {
    type: "map",
    slug: "belsunce",
  });
  assert.deepEqual(resolveQuartierRequest("/quartier/nope", slugs), { type: "missing" });
  assert.deepEqual(resolveQuartierRequest("/quartiers", slugs), { type: "next" });
  assert.deepEqual(resolveQuartierRequest("/", slugs), { type: "next" });
});

test("pathForPinnedQuartier keeps the camera hash", () => {
  assert.equal(pathForPinnedQuartier("Belsunce", "#13/43.3/5.38"), "/quartier/belsunce#13/43.3/5.38");
  assert.equal(pathForPinnedQuartier(null, "#11/43.3/5.38"), "/#11/43.3/5.38");
});
