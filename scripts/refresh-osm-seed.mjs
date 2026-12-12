#!/usr/bin/env node
/**
 * Regenerates src/data/osm-seed.json: the bundled list of real San Francisco
 * convenience stores, smoke shops, liquor stores and gas stations that the
 * scout radar falls back to when the live Overpass query is unavailable.
 *
 * Every row is copied from OpenStreetMap as-is. Nothing about nicotine
 * pouches, stock, flavors or prices is added here or anywhere else.
 *
 * Usage:
 *   npm run seed:osm
 *   npm run seed:osm -- --out /tmp/seed.json
 *
 * Set OVERPASS_API_URLS (comma separated) to use other Overpass mirrors.
 *
 * The query and the tag mapping mirror src/lib/server/overpass.ts;
 * src/lib/__tests__/osm-seed-script.test.ts fails if the two drift apart.
 */
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];
const ATTEMPT_TIMEOUT_MS = 30_000;
const USER_AGENT = "sf-store-finder (+https://github.com/ben-berube/sf-store-finder)";

/** south, west, north, east of the City and County of San Francisco. */
const BBOX = "37.7081,-122.5149,37.8324,-122.357";

export const OVERPASS_QUERY = `[out:json][timeout:20];
(
  nwr["shop"~"^(convenience|tobacco|alcohol)$"](${BBOX});
  nwr["amenity"="fuel"](${BBOX});
);
out center tags;`;

function categoryOf(tags) {
  switch (tags.shop) {
    case "convenience":
      return "convenience";
    case "tobacco":
      return "tobacco";
    case "alcohol":
      return "alcohol";
  }
  return tags.amenity === "fuel" ? "fuel" : null;
}

function addressOf(tags) {
  const number = tags["addr:housenumber"];
  const street = tags["addr:street"];
  if (!number || !street) return null;
  const postcode = tags["addr:postcode"];
  return `${number} ${street}, San Francisco, CA${postcode ? ` ${postcode}` : ""}`;
}

export function normalizeOverpass(elements) {
  const candidates = [];
  for (const element of elements) {
    const tags = element.tags;
    if (!tags) continue;
    const category = categoryOf(tags);
    if (!category) continue;
    const name = (tags.name ?? tags.brand ?? tags.operator ?? "").trim();
    if (!name) continue;
    const lat = element.lat ?? element.center?.lat;
    const lng = element.lon ?? element.center?.lon;
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    const candidate = {
      id: `osm:${element.type}/${element.id}`,
      source: "osm",
      name,
      category,
      lat,
      lng,
      address: addressOf(tags),
    };
    if (tags.opening_hours) candidate.openingHours = tags.opening_hours;
    candidates.push(candidate);
  }
  return candidates;
}

function endpoints() {
  const configured = process.env.OVERPASS_API_URLS?.split(",")
    .map((url) => url.trim())
    .filter(Boolean);
  return configured && configured.length > 0 ? configured : DEFAULT_ENDPOINTS;
}

async function fetchElements() {
  const failures = [];
  for (const endpoint of endpoints()) {
    const host = new URL(endpoint).host;
    try {
      const response = await fetch(`${endpoint}?data=${encodeURIComponent(OVERPASS_QUERY)}`, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (!Array.isArray(payload.elements)) throw new Error("unexpected payload");
      if (payload.remark && /error|timed out/i.test(payload.remark)) throw new Error(payload.remark);
      return { elements: payload.elements, host };
    } catch (error) {
      failures.push(`${host}: ${error instanceof Error ? error.message : "failed"}`);
    }
  }
  throw new Error(`Every Overpass mirror failed (${failures.join("; ")})`);
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const outFlag = process.argv.indexOf("--out");
  const out =
    outFlag === -1
      ? resolve(root, "src/data/osm-seed.json")
      : resolve(process.cwd(), process.argv[outFlag + 1] ?? "");

  const { elements, host } = await fetchElements();
  const candidates = normalizeOverpass(elements).sort((a, b) => a.id.localeCompare(b.id));
  if (candidates.length === 0) throw new Error("Overpass returned no named stores; seed left untouched");

  const seed = {
    generatedAt: new Date().toISOString().slice(0, 10),
    coverage: "full",
    note: "Snapshot of real OpenStreetMap points of interest in San Francisco (convenience stores, tobacco shops, liquor stores, gas stations). Used only as a fallback when the live Overpass query is unavailable. Regenerate with `npm run seed:osm`.",
    attribution: "© OpenStreetMap contributors (ODbL)",
    candidates,
  };
  writeFileSync(out, `${JSON.stringify(seed, null, 1)}\n`);

  const byCategory = {};
  for (const candidate of candidates) {
    byCategory[candidate.category] = (byCategory[candidate.category] ?? 0) + 1;
  }
  console.log(`Wrote ${candidates.length} stores from ${host} to ${out}`);
  console.log(byCategory);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
