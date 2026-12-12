#!/usr/bin/env node
/**
 * Builds the vector basemap for the fallback "SF radar" map and the
 * neighborhood polygons used for neighborhood lookup.
 *
 * Inputs are GeoJSON exports of City and County of San Francisco open data
 * (data.sfgov.org, Public Domain Dedication and License):
 *
 *   --streets   Street centerlines            (LineString / MultiLineString, props: streetname, classcode)
 *   --contours  Elevation contours, 25 ft     (MultiLineString, props: elevation)
 *   --hoods     SF Find Neighborhoods         (Polygon / MultiPolygon, props: name)
 *   --lands     City lands                    (Polygon / MultiPolygon, props: cat, name)   [optional]
 *
 * Usage:
 *   node scripts/build-basemap.mjs --streets streets.geojson --contours contours.geojson \
 *     --hoods hoods.geojson --lands lands.geojson
 *
 * Outputs:
 *   public/data/sf-basemap.json       streets, contours, shoreline, parks (quantized + delta encoded)
 *   src/data/sf-neighborhoods.json    neighborhood polygons (1e-5 degree precision, delta encoded)
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? null : process.argv[i + 1];
}

function load(name, required = true) {
  const path = arg(name);
  if (!path) {
    if (required) {
      console.error(`Missing --${name} <file.geojson>`);
      process.exit(1);
    }
    return null;
  }
  return JSON.parse(readFileSync(path, "utf8"));
}

// ── Frame: Web Mercator world units (256px tile at zoom 0), quantized ─────────

const FRAME = { west: -122.53, north: 37.845, unit: 2e-6 };
const worldX = (lng) => ((lng + 180) / 360) * 256;
const worldY = (lat) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256;
};
const X0 = worldX(FRAME.west);
const Y0 = worldY(FRAME.north);
const quant = ([lng, lat]) => [
  Math.round((worldX(lng) - X0) / FRAME.unit),
  Math.round((worldY(lat) - Y0) / FRAME.unit),
];
/** Quantized units per meter at SF's latitude. */
const Q_PER_M = 1 / ((FRAME.unit / 256) * 40075016.686 * Math.cos((37.77 * Math.PI) / 180));

// ── Geometry helpers ─────────────────────────────────────────────────────────

function simplify(points, tolerance) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  const tol2 = tolerance * tolerance;
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1;
    let worstDist = tol2;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      let d2;
      if (len2 === 0) {
        d2 = (px - ax) ** 2 + (py - ay) ** 2;
      } else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
        d2 = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
      }
      if (d2 > worstDist) {
        worstDist = d2;
        worst = i;
      }
    }
    if (worst !== -1) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function dedupe(points) {
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out;
}

function lineLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return total;
}

function ringArea(points) {
  let sum = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    sum += (points[j][0] + points[i][0]) * (points[j][1] - points[i][1]);
  }
  return Math.abs(sum / 2);
}

function deltaEncode(points) {
  const out = [];
  let px = 0;
  let py = 0;
  for (const [x, y] of points) {
    out.push(x - px, y - py);
    px = x;
    py = y;
  }
  return out;
}

function lineParts(geometry) {
  if (!geometry) return [];
  if (geometry.type === "LineString") return [geometry.coordinates];
  if (geometry.type === "MultiLineString") return geometry.coordinates;
  return [];
}

function polygonParts(geometry) {
  if (!geometry) return [];
  if (geometry.type === "Polygon") return [geometry.coordinates];
  if (geometry.type === "MultiPolygon") return geometry.coordinates;
  return [];
}

// ── Streets ──────────────────────────────────────────────────────────────────

const STREET_CLASS = {
  1: "freeway",
  6: "freeway",
  2: "highway",
  3: "major",
  4: "collector",
  5: "local",
  0: "local",
};

const KEEP_UPPER = new Set(["US", "SF", "MLK", "JFK", "YBI", "TI"]);

function tidyStreetName(raw) {
  if (!raw || /^UNNAMED/i.test(raw)) return null;
  if (/^(HWY|I-)\s?\d+/i.test(raw) || /RAMP/i.test(raw)) return null;
  return raw
    .split(/\s+/)
    .map((word) => {
      if (KEEP_UPPER.has(word)) return word;
      const ordinal = word.match(/^0*(\d+)(ST|ND|RD|TH)$/);
      if (ordinal) return `${ordinal[1]}${ordinal[2].toLowerCase()}`;
      return word.charAt(0) + word.slice(1).toLowerCase();
    })
    .join(" ")
    .replace(/\bMc([a-z])/g, (_, c) => `Mc${c.toUpperCase()}`)
    .replace(/\bO'([a-z])/g, (_, c) => `O'${c.toUpperCase()}`);
}

/** Joins same-named segments end to end so straight streets collapse to a few points. */
function mergeChains(segments) {
  const key = (p) => `${p[0]},${p[1]}`;
  const ends = new Map();
  segments.forEach((seg, i) => {
    for (const p of [seg[0], seg[seg.length - 1]]) {
      const k = key(p);
      if (!ends.has(k)) ends.set(k, []);
      ends.get(k).push(i);
    }
  });
  const used = new Uint8Array(segments.length);
  const chains = [];

  const heading = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
  const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  function extend(chain) {
    for (;;) {
      const tail = chain[chain.length - 1];
      const before = chain[chain.length - 2];
      const inHeading = heading(before, tail);
      let best = -1;
      let bestTurn = Math.PI / 3;
      let bestReversed = false;
      for (const i of ends.get(key(tail)) ?? []) {
        if (used[i]) continue;
        const seg = segments[i];
        const startsHere = key(seg[0]) === key(tail);
        const next = startsHere ? seg[1] : seg[seg.length - 2];
        const t = turn(inHeading, heading(tail, next));
        if (t < bestTurn) {
          bestTurn = t;
          best = i;
          bestReversed = !startsHere;
        }
      }
      if (best === -1) return;
      used[best] = 1;
      const seg = bestReversed ? [...segments[best]].reverse() : segments[best];
      chain.push(...seg.slice(1));
    }
  }

  segments.forEach((seg, i) => {
    if (used[i]) return;
    used[i] = 1;
    const chain = [...seg];
    extend(chain);
    chain.reverse();
    extend(chain);
    chains.push(chain);
  });
  return chains;
}

function buildStreets(geojson) {
  const groups = new Map();
  for (const feature of geojson.features) {
    const props = feature.properties ?? {};
    const cls = STREET_CLASS[String(props.classcode)] ?? "local";
    const name = tidyStreetName(props.streetname);
    for (const part of lineParts(feature.geometry)) {
      const points = dedupe(part.map(quant));
      if (points.length < 2) continue;
      const groupKey = `${cls}|${name ?? ""}`;
      if (!groups.has(groupKey)) groups.set(groupKey, { cls, name, segments: [] });
      groups.get(groupKey).segments.push(points);
    }
  }

  const names = [];
  const nameIndex = new Map();
  const byClass = new Map();
  for (const { cls, name, segments } of groups.values()) {
    const chains = mergeChains(segments).map((chain) => simplify(chain, 1.2 * Q_PER_M));
    if (!byClass.has(cls)) byClass.set(cls, { cls, lines: [], names: [] });
    const out = byClass.get(cls);
    for (const chain of chains) {
      let idx = -1;
      if (name) {
        if (!nameIndex.has(name)) {
          nameIndex.set(name, names.length);
          names.push(name);
        }
        idx = nameIndex.get(name);
      }
      out.lines.push(deltaEncode(chain));
      out.names.push(idx);
    }
  }
  const order = ["local", "collector", "major", "highway", "freeway"];
  return {
    names,
    streets: order.filter((cls) => byClass.has(cls)).map((cls) => byClass.get(cls)),
  };
}

// ── Contours + shoreline ─────────────────────────────────────────────────────

function buildContours(geojson) {
  const contours = [];
  let shoreline = [];
  for (const feature of geojson.features) {
    const ft = Number(feature.properties?.elevation);
    if (!Number.isFinite(ft)) continue;
    const isShore = ft === 0;
    if (!isShore && (ft < 0 || ft % 50 !== 0)) continue;
    const tolerance = (isShore ? 3 : 6) * Q_PER_M;
    const minLength = (isShore ? 120 : 260) * Q_PER_M;
    const lines = [];
    for (const part of lineParts(feature.geometry)) {
      const points = simplify(dedupe(part.map(quant)), tolerance);
      if (points.length < 2 || lineLength(points) < minLength) continue;
      lines.push(deltaEncode(points));
    }
    if (isShore) shoreline = lines;
    else if (lines.length) contours.push({ ft, lines });
  }
  contours.sort((a, b) => a.ft - b.ft);
  return { contours, shoreline };
}

// ── Parks ────────────────────────────────────────────────────────────────────

function buildParks(geojson) {
  if (!geojson) return [];
  const parks = [];
  const minArea = 9000 * Q_PER_M * Q_PER_M;
  for (const feature of geojson.features) {
    if (feature.properties?.cat !== "park") continue;
    for (const polygon of polygonParts(feature.geometry)) {
      const outer = simplify(dedupe(polygon[0].map(quant)), 3 * Q_PER_M);
      if (outer.length < 4 || ringArea(outer) < minArea) continue;
      parks.push(deltaEncode(outer));
    }
  }
  return parks;
}

// ── Neighborhoods ────────────────────────────────────────────────────────────

const HOOD_ALIASES = {
  "South of Market": "SoMa",
  "Financial District": "FiDi",
  "Haight Ashbury": "Haight-Ashbury",
  "Downtown / Union Square": "Union Square",
  "Presidio National Park": "Presidio",
  "Fishermans Wharf": "Fisherman's Wharf",
  "Lincoln Park / Ft. Miley": "Lincoln Park",
  "Aquatic Park / Ft. Mason": "Fort Mason",
  "Laurel Heights / Jordan Park": "Laurel Heights",
  "St. Marys Park": "St. Mary's Park",
  "Candlestick Point SRA": "Candlestick Point",
  "Mt. Davidson Manor": "Mt. Davidson Manor",
};

const PARK_HOODS = new Set([
  "Golden Gate Park",
  "Presidio National Park",
  "McLaren Park",
  "Lincoln Park / Ft. Miley",
  "Candlestick Point SRA",
]);

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A point that is guaranteed to sit inside the ring, near its visual middle. */
function labelPoint(ring) {
  let cx = 0;
  let cy = 0;
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const cross = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    area += cross;
    cx += (ring[j][0] + ring[i][0]) * cross;
    cy += (ring[j][1] + ring[i][1]) * cross;
  }
  cx /= 3 * area;
  cy /= 3 * area;
  if (pointInRing(cx, cy, ring)) return [cx, cy];
  const crossings = [];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > cy !== yj > cy) crossings.push(((xj - xi) * (cy - yi)) / (yj - yi) + xi);
  }
  crossings.sort((a, b) => a - b);
  let best = [cx, cy];
  let widest = 0;
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const width = crossings[i + 1] - crossings[i];
    if (width > widest) {
      widest = width;
      best = [(crossings[i] + crossings[i + 1]) / 2, cy];
    }
  }
  return best;
}

function buildHoods(geojson) {
  const hoods = [];
  for (const feature of geojson.features) {
    const rawName = feature.properties?.name;
    if (!rawName) continue;
    const rings = [];
    let largest = null;
    let largestArea = 0;
    for (const polygon of polygonParts(feature.geometry)) {
      polygon.forEach((ring, ringIndex) => {
        const points = dedupe(ring.map(([lng, lat]) => [Math.round(lng * 1e5), Math.round(lat * 1e5)]));
        if (points.length < 4) return;
        rings.push(deltaEncode(points));
        if (ringIndex === 0) {
          const area = ringArea(points);
          if (area > largestArea) {
            largestArea = area;
            largest = points;
          }
        }
      });
    }
    if (!largest) continue;
    const [lx, ly] = labelPoint(largest);
    hoods.push({
      name: HOOD_ALIASES[rawName] ?? rawName,
      label: [Math.round(lx) / 1e5, Math.round(ly) / 1e5],
      ...(PARK_HOODS.has(rawName) ? { park: true } : {}),
      rings,
    });
  }
  hoods.sort((a, b) => a.name.localeCompare(b.name));
  return hoods;
}

// ── Main ─────────────────────────────────────────────────────────────────────

const streetsGeo = load("streets");
const contoursGeo = load("contours");
const hoodsGeo = load("hoods");
const landsGeo = load("lands", false);

const { names, streets } = buildStreets(streetsGeo);
const { contours, shoreline } = buildContours(contoursGeo);
const parks = buildParks(landsGeo);
const hoods = buildHoods(hoodsGeo);

const basemap = {
  version: 1,
  attribution:
    "Basemap: City and County of San Francisco open data (data.sfgov.org) — street centerlines, elevation contours, city lands. Public Domain Dedication and License.",
  frame: { x0: X0, y0: Y0, unit: FRAME.unit },
  names,
  streets,
  contours,
  shoreline,
  parks,
};

const neighborhoods = {
  version: 1,
  attribution:
    "Neighborhood boundaries: SF Find Neighborhoods, City and County of San Francisco open data (data.sfgov.org). Public Domain Dedication and License.",
  hoods,
};

function write(relativePath, data) {
  const path = resolve(root, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  const json = JSON.stringify(data);
  writeFileSync(path, json);
  console.log(`${relativePath}: ${(json.length / 1024).toFixed(0)} KB`);
}

write("public/data/sf-basemap.json", basemap);
write("src/data/sf-neighborhoods.json", neighborhoods);

const count = (lines) => lines.reduce((n, line) => n + line.length / 2, 0);
for (const group of streets) {
  console.log(`  streets/${group.cls}: ${group.lines.length} lines, ${count(group.lines)} pts`);
}
console.log(`  contours: ${contours.length} levels, ${contours.reduce((n, c) => n + count(c.lines), 0)} pts`);
console.log(`  shoreline: ${shoreline.length} lines, ${count(shoreline)} pts`);
console.log(`  parks: ${parks.length} polygons, ${count(parks)} pts`);
console.log(`  neighborhoods: ${hoods.length}`);
