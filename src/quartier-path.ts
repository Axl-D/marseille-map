type NamedFeature = { properties: { name: string } };

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
}

export function quartierSlug(name: string): string {
  return fold(name)
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function quartierPath(name: string): string {
  return `/quartier/${quartierSlug(name)}`;
}

export function parseQuartierPath(pathname: string): string | null {
  const path = pathname.split("?")[0]?.replace(/\/+$/, "") || "/";
  const match = path.match(/^\/quartier\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  return match?.[1] ?? null;
}

export function findQuartierBySlug<T extends NamedFeature>(
  features: T[],
  slug: string,
): T | undefined {
  return features.find((feature) => quartierSlug(feature.properties.name) === slug);
}

export type QuartierRequest =
  | { type: "next" }
  | { type: "map"; slug: string }
  | { type: "missing" };

export function resolveQuartierRequest(
  url: string,
  slugs: Set<string>,
): QuartierRequest {
  const slug = parseQuartierPath(url.split("?")[0] ?? url);
  if (slug === null) return { type: "next" };
  if (slugs.has(slug)) return { type: "map", slug };
  return { type: "missing" };
}

export function pathForPinnedQuartier(
  name: string | null | undefined,
  hash = "",
): string {
  const path = name ? quartierPath(name) : "/";
  if (!hash) return path;
  return path + (hash.startsWith("#") ? hash : `#${hash}`);
}
