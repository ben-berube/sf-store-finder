// Saves the current OpenStreetMap result to src/data/osm-candidates-snapshot.json.
// /api/candidates serves that snapshot only when Overpass is unreachable and
// nothing is cached. Run from a network that can reach an Overpass mirror:
//
//   npm run snapshot:candidates
//
// The file is written only from a real Overpass response. If no mirror
// answers, the script exits non-zero and leaves the existing file untouched.

import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  OVERPASS_ENDPOINTS,
  OVERPASS_QUERY,
  OVERPASS_USER_AGENT,
} from "../src/lib/server/overpass-query.mjs";

const OUT = fileURLToPath(new URL("../src/data/osm-candidates-snapshot.json", import.meta.url));
const KEEP_TAGS = ["name", "brand", "shop", "amenity", "addr:housenumber", "addr:street"];

const endpoints = process.env.OVERPASS_API_URLS
  ? process.env.OVERPASS_API_URLS.split(",").map((u) => u.trim()).filter(Boolean)
  : OVERPASS_ENDPOINTS;

async function query(endpoint) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "User-Agent": OVERPASS_USER_AGENT,
    },
    body: `data=${encodeURIComponent(OVERPASS_QUERY)}`,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data.elements) || data.elements.length === 0) {
    throw new Error(data.remark ?? "empty response");
  }
  return data.elements;
}

function slim(el) {
  const tags = {};
  for (const key of KEEP_TAGS) if (el.tags?.[key]) tags[key] = el.tags[key];
  const out = { type: el.type, id: el.id, tags };
  if (typeof el.lat === "number") Object.assign(out, { lat: el.lat, lon: el.lon });
  else if (el.center) out.center = el.center;
  return out;
}

let elements;
for (const endpoint of endpoints) {
  try {
    elements = await query(endpoint);
    console.log(`${new URL(endpoint).host}: ${elements.length} elements`);
    break;
  } catch (error) {
    console.warn(`${new URL(endpoint).host}: ${error.message}`);
  }
}

if (!elements) {
  console.error("No Overpass mirror answered. Snapshot left unchanged.");
  process.exit(1);
}

const snapshot = {
  fetchedAt: new Date().toISOString(),
  source: "OpenStreetMap via Overpass API. Refresh with: npm run snapshot:candidates",
  elements: elements.filter((el) => el.tags?.name || el.tags?.brand).map(slim),
};

await writeFile(OUT, `${JSON.stringify(snapshot)}\n`);
console.log(`Wrote ${snapshot.elements.length} named stores to ${OUT}`);
