// Bakes the offline San Francisco basemap from real, openly licensed geography.
//
//   Land + neighborhoods  SF Planning Dept. "Planning Neighborhoods" (public domain),
//                         mirrored by codeforgermany/click_that_hood.
//   Street network        OpenStreetMap (ODbL) via the FOSSGIS OSRM tile service
//                         (car network, plus car-free streets from the bike network).
//   Parks, lakes, islands OpenStreetMap (ODbL) via individual Nominatim lookups.
//
// Nothing here is hand-drawn. Sub-neighborhoods the planning dataset lacks
// (Hayes Valley, Polk Gulch, ...) are bounded by named street intersections
// that are resolved against the OSM street network at bake time.
//
// Usage:  cd scripts/basemap && npm install && npm run build
// Downloads are cached in scripts/basemap/.cache so re-runs stay offline.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const CACHE = path.join(HERE, ".cache");
const USER_AGENT =
  "sf-store-finder-basemap-bake/1.0 (https://github.com/ben-berube/sf-store-finder)";

fs.mkdirSync(CACHE, { recursive: true });

// ── Source definitions ──────────────────────────────────────────────────────

const NEIGHBORHOODS_URL =
  "https://raw.githubusercontent.com/codeforgermany/click_that_hood/main/public/data/san-francisco.geojson";

const TILE_Z = 12;
const TILES = [
  [654, 1582],
  [655, 1582],
  [654, 1583],
  [655, 1583],
  [654, 1584],
  [655, 1584],
];

/** Shared integer grid: 1 unit = 1e-5 degrees (about 1 m). */
const ORIGIN = { lng: -122.53, lat: 37.69 };
const SCALE = 1e5;

const HOOD_META = {
  "South of Market": { short: "SoMa" },
  "Financial District": { short: "FiDi" },
  "Castro/Upper Market": { short: "Castro" },
  "Haight Ashbury": { short: "Haight" },
  "Downtown/Civic Center": { short: "Civic Center" },
  "Treasure Island/YBI": { short: "Treasure Island" },
  "Golden Gate Park": { green: true },
  Presidio: { green: true },
};

/**
 * Sub-neighborhoods missing from the planning dataset. Corners are either
 * "Street A & Street B" (resolved against OSM) or literal [lat, lng] points
 * sitting in open water where a boundary runs out into the bay.
 */
const DISTRICTS = [
  {
    name: "Hayes Valley",
    corners: [
      "Fulton Street & Webster Street",
      "Fulton Street & Franklin Street",
      "Market Street & Franklin Street",
      "Market Street & Laguna Street",
      "Haight Street & Laguna Street",
      "Haight Street & Webster Street",
    ],
  },
  {
    name: "Lower Haight",
    corners: [
      "Oak Street & Divisadero Street",
      "Oak Street & Webster Street",
      "Hermann Street & Webster Street",
      "Hermann Street & Steiner Street",
      "Duboce Avenue & Steiner Street",
      "Duboce Avenue & Divisadero Street",
    ],
  },
  {
    name: "NoPa",
    corners: [
      "Golden Gate Avenue & Masonic Avenue",
      "Golden Gate Avenue & Divisadero Street",
      "Fell Street & Divisadero Street",
      "Fell Street & Masonic Avenue",
    ],
  },
  {
    name: "Polk Gulch",
    corners: [
      "Broadway & Van Ness Avenue",
      "Broadway & Larkin Street",
      "Geary Street & Larkin Street",
      "Geary Street & Van Ness Avenue",
    ],
  },
  {
    name: "Tenderloin",
    corners: [
      "Geary Street & Polk Street",
      "Geary Street & Mason Street",
      "Market Street & Mason Street",
      "Market Street & McAllister Street",
      "McAllister Street & Polk Street",
    ],
  },
  {
    name: "Union Square",
    corners: [
      "Bush Street & Mason Street",
      "Bush Street & Kearny Street",
      "Market Street & Kearny Street",
      "Market Street & Mason Street",
      "Geary Street & Mason Street",
    ],
  },
  {
    name: "Japantown",
    corners: [
      "Bush Street & Fillmore Street",
      "Bush Street & Laguna Street",
      "Geary Boulevard & Laguna Street",
      "Geary Boulevard & Fillmore Street",
    ],
  },
  {
    name: "Cow Hollow",
    corners: [
      "Lombard Street & Divisadero Street",
      "Lombard Street & Van Ness Avenue",
      "Green Street & Van Ness Avenue",
      "Green Street & Divisadero Street",
    ],
  },
  {
    name: "Cole Valley",
    corners: [
      "Waller Street & Stanyan Street",
      "Waller Street & Clayton Street",
      "17th Street & Clayton Street",
      "17th Street & Stanyan Street",
    ],
  },
  {
    name: "Mission Bay",
    corners: [
      "Townsend Street & 7th Street",
      "Townsend Street & 4th Street",
      "King Street & 4th Street",
      "King Street & 3rd Street",
      [37.7772, -122.385],
      [37.7646, -122.383],
      "Mariposa Street & Pennsylvania Avenue",
      "16th Street & 7th Street",
    ],
  },
  {
    name: "Dogpatch",
    corners: [
      "Mariposa Street & Pennsylvania Avenue",
      [37.7646, -122.383],
      [37.7498, -122.38],
      "Cesar Chavez Street & Pennsylvania Avenue",
    ],
  },
  {
    name: "Fisherman's Wharf",
    corners: [
      "Bay Street & Van Ness Avenue",
      [37.8128, -122.4252],
      [37.8128, -122.4075],
      "Bay Street & Kearny Street",
    ],
  },
];

const FREEWAYS = new Set([
  "James Lick Freeway",
  "Bayshore Freeway",
  "Central Freeway",
  "John F Foran Freeway",
  "Junipero Serra Freeway",
  "Southern Embarcadero Freeway",
  "Dwight D. Eisenhower Highway",
  "Route 80",
  "Presidio Parkway",
  "Golden Gate Bridge",
  "General Douglas MacArthur Tunnel",
]);

/** Over-water or boundary roads kept even though they leave SF land. */
const KEEP_OFF_LAND = new Set([
  "Golden Gate Bridge",
  "Dwight D. Eisenhower Highway",
  "Route 80",
]);

const ARTERIALS = new Set([
  "Market Street",
  "Mission Street",
  "Van Ness Avenue",
  "South Van Ness Avenue",
  "Geary Boulevard",
  "Geary Street",
  "19th Avenue",
  "Park Presidio Boulevard",
  "Crossover Drive",
  "Lombard Street",
  "Richardson Avenue",
  "Divisadero Street",
  "Castro Street",
  "Fillmore Street",
  "California Street",
  "Fulton Street",
  "Lincoln Way",
  "Sunset Boulevard",
  "Great Highway",
  "Sloat Boulevard",
  "Ocean Avenue",
  "Geneva Avenue",
  "Alemany Boulevard",
  "San Jose Avenue",
  "Cesar Chavez Street",
  "16th Street",
  "24th Street",
  "Valencia Street",
  "Guerrero Street",
  "Dolores Street",
  "Columbus Avenue",
  "The Embarcadero",
  "King Street",
  "3rd Street",
  "4th Street",
  "Bayshore Boulevard",
  "Portola Drive",
  "O'Shaughnessy Boulevard",
  "Skyline Boulevard",
  "Lake Merced Boulevard",
  "Junipero Serra Boulevard",
  "Masonic Avenue",
  "Stanyan Street",
  "Oak Street",
  "Fell Street",
  "Broadway",
  "Bay Street",
  "Folsom Street",
  "Howard Street",
  "Harrison Street",
  "Bryant Street",
  "Potrero Avenue",
  "Evans Avenue",
  "Taraval Street",
  "Judah Street",
  "Irving Street",
  "Noriega Street",
  "Clement Street",
  "Balboa Street",
  "Arguello Boulevard",
  "Pine Street",
  "Bush Street",
  "Franklin Street",
  "Gough Street",
  "Polk Street",
  "Kearny Street",
  "Haight Street",
  "17th Street",
  "Monterey Boulevard",
  "Silver Avenue",
  "Brotherhood Way",
  "7th Avenue",
  "Laguna Honda Boulevard",
  "Woodside Avenue",
  "Mansell Street",
  "Marina Boulevard",
  "Chestnut Street",
  "Octavia Boulevard",
  "Duboce Avenue",
  "Point Lobos Avenue",
  "Twin Peaks Boulevard",
  "Clarendon Avenue",
  "Treasure Island Road",
]);

/** Streets that get a name label on the map. */
const LABELED = [
  "Market Street",
  "Mission Street",
  "Van Ness Avenue",
  "Geary Boulevard",
  "19th Avenue",
  "Lombard Street",
  "Divisadero Street",
  "Fillmore Street",
  "California Street",
  "Fulton Street",
  "Lincoln Way",
  "Sunset Boulevard",
  "Great Highway",
  "Sloat Boulevard",
  "Ocean Avenue",
  "Geneva Avenue",
  "Cesar Chavez Street",
  "16th Street",
  "24th Street",
  "Valencia Street",
  "Columbus Avenue",
  "The Embarcadero",
  "3rd Street",
  "Portola Drive",
  "Haight Street",
  "Polk Street",
  "Castro Street",
  "Taraval Street",
  "Judah Street",
  "Irving Street",
  "Noriega Street",
  "Clement Street",
  "Balboa Street",
  "Folsom Street",
  "Potrero Avenue",
  "Broadway",
  "Chestnut Street",
  "Stanyan Street",
  "Masonic Avenue",
  "Bayshore Boulevard",
  "Alemany Boulevard",
  "Monterey Boulevard",
  "King Street",
];

/** Individual OSM features fetched by name (query, kind, label shown on map). */
const PLACES = [
  ["Mission Dolores Park, San Francisco", "park", "Dolores Park"],
  ["Alamo Square, San Francisco", "park", "Alamo Square"],
  ["Buena Vista Park, San Francisco", "park", "Buena Vista"],
  ["Corona Heights Park, San Francisco", "park", null],
  ["Mount Sutro Open Space Reserve, San Francisco", "park", "Mt Sutro"],
  ["Glen Canyon Park, San Francisco", "park", "Glen Canyon"],
  ["John McLaren Park, San Francisco", "park", "McLaren Park"],
  ["Bernal Heights Park, San Francisco", "park", "Bernal Hill"],
  ["Sigmund Stern Recreation Grove, San Francisco", "park", "Stern Grove"],
  ["Pine Lake Park, San Francisco", "park", null],
  ["Lake Merced Park, San Francisco", "park", null],
  ["Fort Mason, San Francisco", "park", "Fort Mason"],
  ["Marina Green, San Francisco", "park", null],
  ["Lafayette Park, San Francisco", "park", null],
  ["Alta Plaza Park, San Francisco", "park", null],
  ["Washington Square, San Francisco", "park", null],
  ["Mount Davidson Park, San Francisco", "park", "Mt Davidson"],
  ["Candlestick Point State Recreation Area", "park", "Candlestick Point"],
  ["Lincoln Park, San Francisco", "park", "Lincoln Park"],
  ["Lands End, San Francisco", "park", "Lands End"],
  ["Sutro Heights Park, San Francisco", "park", null],
  ["Panhandle, San Francisco", "park", "The Panhandle"],
  ["Fort Funston, San Francisco", "park", "Fort Funston"],
  ["TPC Harding Park, San Francisco", "park", null],
  ["San Francisco Zoo", "park", "SF Zoo"],
  ["Balboa Park, San Francisco", "park", null],
  ["Duboce Park, San Francisco", "park", null],
  ["Precita Park, San Francisco", "park", null],
  ["Holly Park, San Francisco", "park", null],
  ["Jefferson Square Park, San Francisco", "park", null],
  ["Yerba Buena Gardens, San Francisco", "park", null],
  ["Pioneer Park, San Francisco", "park", null],
  ["Huntington Park, San Francisco", "park", null],
  ["South Park, San Francisco", "park", null],
  ["Grand View Park, San Francisco", "park", null],
  ["Bayview Park, San Francisco", "park", null],
  ["Heron's Head Park, San Francisco", "park", null],
  ["Mountain Lake Park, San Francisco", "park", null],
  ["Crocker Amazon Playground, San Francisco", "park", null],
  ["Potrero Hill Recreation Center, San Francisco", "park", null],
  ["Franklin Square, San Francisco", "park", null],
  ["Lake Merced, San Francisco", "water", "Lake Merced"],
  ["Blue Heron Lake, San Francisco", "water", null],
  ["Spreckels Lake, San Francisco", "water", null],
  ["Mountain Lake, San Francisco", "water", null],
  ["Alcatraz Island, San Francisco", "island", "Alcatraz"],
];

/** Landmarks resolved to their OSM position (query, label). */
const LANDMARKS = [
  ["Ferry Building, San Francisco", "Ferry Building"],
  ["Coit Tower, San Francisco", "Coit Tower"],
  ["Sutro Tower, San Francisco", "Sutro Tower"],
  ["Oracle Park, San Francisco", "Oracle Park"],
  ["Palace of Fine Arts, San Francisco", "Palace of Fine Arts"],
  ["Salesforce Tower, San Francisco", "Salesforce Tower"],
  ["San Francisco City Hall", "City Hall"],
  ["Transamerica Pyramid, San Francisco", "Transamerica Pyramid"],
  ["Chase Center, San Francisco", "Chase Center"],
  ["Cliff House, San Francisco", "Cliff House"],
];

// ── Helpers ─────────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

async function cached(file, fetcher) {
  const full = path.join(CACHE, file);
  if (fs.existsSync(full) && fs.statSync(full).size > 0) return fs.readFileSync(full);
  const buf = await fetcher();
  fs.writeFileSync(full, buf);
  return buf;
}

async function download(url) {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

let lastNominatim = 0;
async function nominatim(query) {
  const file = `nominatim-${slug(query)}.json`;
  const buf = await cached(file, async () => {
    // Usage policy: at most one request per second, identified by User-Agent.
    const wait = lastNominatim + 1200 - Date.now();
    if (wait > 0) await sleep(wait);
    lastNominatim = Date.now();
    const url =
      "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&polygon_geojson=1" +
      "&viewbox=-122.55,37.86,-122.33,37.68&bounded=1&q=" +
      encodeURIComponent(query);
    return download(url);
  });
  return JSON.parse(buf.toString());
}

const M_PER_DEG_LAT = 110_574;
const M_PER_DEG_LNG = 111_320 * Math.cos((37.77 * Math.PI) / 180);
const toMeters = ([lng, lat]) => [lng * M_PER_DEG_LNG, lat * M_PER_DEG_LAT];

function perpendicularDistance(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Douglas-Peucker on lng/lat points with a tolerance in meters. */
function simplify(points, tolerance) {
  if (points.length <= 2) return points;
  const m = points.map(toMeters);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxDist = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = perpendicularDistance(m[i], m[first], m[last]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > tolerance) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function ringAreaM2(ring) {
  const m = ring.map(toMeters);
  let a = 0;
  for (let i = 0, j = m.length - 1; i < m.length; j = i++) {
    a += (m[j][0] + m[i][0]) * (m[j][1] - m[i][1]);
  }
  return Math.abs(a / 2);
}

function ringCentroid(ring) {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    a += f;
    cx += (ring[j][0] + ring[i][0]) * f;
    cy += (ring[j][1] + ring[i][1]) * f;
  }
  if (a === 0) return ring[0];
  return [cx / (3 * a), cy / (3 * a)];
}

function pointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

const q = (lng, lat) => [
  Math.round((lng - ORIGIN.lng) * SCALE),
  Math.round((lat - ORIGIN.lat) * SCALE),
];

/** Delta-encodes a lng/lat line onto the shared integer grid. */
function encode(points) {
  const out = [];
  let px = 0;
  let py = 0;
  for (const [lng, lat] of points) {
    const [x, y] = q(lng, lat);
    if (out.length && x === px && y === py) continue;
    out.push(x - px, y - py);
    px = x;
    py = y;
  }
  return out;
}

const round5 = (n) => Math.round(n * 1e5) / 1e5;

function outerRings(geometry) {
  if (!geometry) return [];
  if (geometry.type === "Polygon") return [geometry.coordinates[0]];
  if (geometry.type === "MultiPolygon") return geometry.coordinates.map((p) => p[0]);
  return [];
}

// ── 1. Neighborhoods ────────────────────────────────────────────────────────

console.log("· neighborhoods");
const hoodGeo = JSON.parse(
  (await cached("sf-planning-neighborhoods.geojson", () => download(NEIGHBORHOODS_URL))).toString()
);

const landRings = [];
const hoods = hoodGeo.features
  .map((f) => {
    const name = f.properties.name;
    const rings = outerRings(f.geometry).filter((r) => ringAreaM2(r) > 1200);
    rings.sort((a, b) => ringAreaM2(b) - ringAreaM2(a));
    for (const r of rings) landRings.push(r);
    const [cx, cy] = ringCentroid(rings[0]);
    let w = Infinity;
    let s = Infinity;
    let e = -Infinity;
    let n = -Infinity;
    for (const r of rings)
      for (const [x, y] of r) {
        w = Math.min(w, x);
        e = Math.max(e, x);
        s = Math.min(s, y);
        n = Math.max(n, y);
      }
    const meta = HOOD_META[name] ?? {};
    return {
      id: slug(meta.short ?? name),
      name,
      short: meta.short ?? name,
      green: meta.green ? 1 : undefined,
      center: [round5(cx), round5(cy)],
      bbox: [round5(w), round5(s), round5(e), round5(n)],
      rings: rings.map((r) => encode(simplify(r, 4))),
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

const onLand = (lng, lat) => landRings.some((r) => pointInRing(lng, lat, r));

// ── 2. Streets ──────────────────────────────────────────────────────────────

console.log("· streets");
const WORLD = 4096 * 2 ** TILE_Z;
const unproject = (X, Y) => [
  (X / WORLD) * 360 - 180,
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * Y) / WORLD))) * 180) / Math.PI,
];

/**
 * Car-free streets are missing from the car routing network. These are filled
 * in from the bicycle network (Market Street east of Van Ness, the JFK
 * Promenade in Golden Gate Park).
 */
const BIKE_FILL = new Set(["Market Street", "John F. Kennedy Promenade"]);

/** name -> Map<segmentKey, [X1, Y1, X2, Y2]> in global tile units */
const byName = new Map();
for (const profile of ["car", "bike"]) {
  for (const [tx, ty] of TILES) {
    const buf = await cached(`osrm-${profile}-${TILE_Z}-${tx}-${ty}.mvt`, async () => {
      await sleep(1500);
      return download(
        `https://routing.openstreetmap.de/routed-${profile}/tile/v1/driving/tile(${tx},${ty},${TILE_Z}).mvt`
      );
    });
    const layer = new VectorTile(new Pbf(buf)).layers.speeds;
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      const name = feature.properties.name;
      if (!name) continue;
      if (profile === "bike" && !BIKE_FILL.has(name)) continue;
      for (const line of feature.loadGeometry()) {
        for (let k = 1; k < line.length; k++) {
          const ax = tx * 4096 + line[k - 1].x;
          const ay = ty * 4096 + line[k - 1].y;
          const bx = tx * 4096 + line[k].x;
          const by = ty * 4096 + line[k].y;
          if (ax === bx && ay === by) continue;
          const forward = ax < bx || (ax === bx && ay < by);
          const seg = forward ? [ax, ay, bx, by] : [bx, by, ax, ay];
          let segs = byName.get(name);
          if (!segs) byName.set(name, (segs = new Map()));
          segs.set(seg.join(","), seg);
        }
      }
    }
  }
}

/** Joins a street's loose segments into the longest possible polylines. */
function chain(segments) {
  const nodes = new Map();
  const add = (key, idx) => {
    const list = nodes.get(key);
    if (list) list.push(idx);
    else nodes.set(key, [idx]);
  };
  segments.forEach((s, i) => {
    add(`${s[0]},${s[1]}`, i);
    add(`${s[2]},${s[3]}`, i);
  });
  const used = new Uint8Array(segments.length);
  const lines = [];

  const walk = (startKey, firstIdx) => {
    const pts = [startKey.split(",").map(Number)];
    let key = startKey;
    let idx = firstIdx;
    while (idx !== -1) {
      used[idx] = 1;
      const s = segments[idx];
      const aKey = `${s[0]},${s[1]}`;
      const next = aKey === key ? [s[2], s[3]] : [s[0], s[1]];
      pts.push(next);
      key = `${next[0]},${next[1]}`;
      const options = nodes.get(key).filter((j) => !used[j]);
      // Only continue through plain joints so intersections stay intact.
      idx = nodes.get(key).length === 2 && options.length === 1 ? options[0] : -1;
    }
    return pts;
  };

  for (const [key, list] of nodes) {
    if (list.length === 2) continue;
    for (const idx of list) if (!used[idx]) lines.push(walk(key, idx));
  }
  segments.forEach((s, i) => {
    if (!used[i]) lines.push(walk(`${s[0]},${s[1]}`, i));
  });
  return lines;
}

const streets = { freeway: [], arterial: [], minor: [], goldenGate: [] };
const arterialLines = new Map();
const streetNodes = new Map();
let keptSegments = 0;

for (const [name, segMap] of byName) {
  const offLandOk = KEEP_OFF_LAND.has(name);
  const segments = [];
  for (const seg of segMap.values()) {
    const [lngA, latA] = unproject(seg[0], seg[1]);
    const [lngB, latB] = unproject(seg[2], seg[3]);
    const midLng = (lngA + lngB) / 2;
    const midLat = (latA + latB) / 2;
    if (offLandOk) {
      // Bridges: stop at the Marin anchorage and at the east edge of the map.
      if (midLat > 37.8335 || midLng > -122.352) continue;
    } else if (!onLand(midLng, midLat)) continue;
    segments.push(seg);
  }
  if (!segments.length) continue;
  keptSegments += segments.length;

  const nodeSet = new Set();
  for (const s of segments) {
    nodeSet.add(`${s[0]},${s[1]}`);
    nodeSet.add(`${s[2]},${s[3]}`);
  }
  streetNodes.set(name, nodeSet);

  const cls =
    name === "Golden Gate Bridge"
      ? "goldenGate"
      : FREEWAYS.has(name)
        ? "freeway"
        : ARTERIALS.has(name)
          ? "arterial"
          : "minor";
  for (const pts of chain(segments)) {
    const line = simplify(
      pts.map(([X, Y]) => unproject(X, Y)),
      cls === "minor" ? 1.6 : 1.2
    );
    streets[cls].push(encode(line));
    if (cls === "arterial") {
      const list = arterialLines.get(name) ?? [];
      list.push(line);
      arterialLines.set(name, list);
    }
  }
}

// Street labels: anchor + bearing roughly every 1.4 km along each labeled street.
const labels = [];
for (const name of LABELED) {
  const lines = arterialLines.get(name);
  if (!lines) {
    console.warn(`  ! labeled street not found: ${name}`);
    continue;
  }
  const anchors = [];
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = toMeters(line[i - 1]);
      const b = toMeters(line[i]);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 60) continue;
      const mid = [(line[i - 1][0] + line[i][0]) / 2, (line[i - 1][1] + line[i][1]) / 2];
      const midM = toMeters(mid);
      const tooClose = anchors.some((p) => Math.hypot(p.m[0] - midM[0], p.m[1] - midM[1]) < 1400);
      if (!tooClose) {
        let angle = (Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180) / Math.PI;
        if (angle > 90) angle -= 180;
        if (angle < -90) angle += 180;
        anchors.push({ m: midM, at: [round5(mid[0]), round5(mid[1])], angle: Math.round(angle) });
      }
    }
  }
  const short = name
    .replace(/ Street$/, " St")
    .replace(/ Avenue$/, " Ave")
    .replace(/ Boulevard$/, " Blvd")
    .replace(/ Drive$/, " Dr");
  for (const a of anchors) labels.push({ name: short, at: a.at, angle: a.angle });
}

// ── 3. Districts bounded by real intersections ──────────────────────────────

console.log("· districts");
function intersection(spec) {
  const [a, b] = spec.split(" & ");
  const na = streetNodes.get(a);
  const nb = streetNodes.get(b);
  if (!na || !nb) throw new Error(`Unknown street in "${spec}"`);
  const shared = [...na].filter((k) => nb.has(k));
  if (shared.length) {
    const pts = shared.map((k) => k.split(",").map(Number));
    const X = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const Y = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    return unproject(X, Y);
  }
  // Offset or divided intersections share no node: use the closest approach.
  let best = null;
  for (const ka of na) {
    const [ax, ay] = ka.split(",").map(Number);
    for (const kb of nb) {
      const [bx, by] = kb.split(",").map(Number);
      const d = (ax - bx) ** 2 + (ay - by) ** 2;
      if (!best || d < best.d) best = { d, X: (ax + bx) / 2, Y: (ay + by) / 2 };
    }
  }
  const [lng, lat] = unproject(best.X, best.Y);
  const gapMeters = Math.sqrt(best.d) * (360 / WORLD) * M_PER_DEG_LNG;
  if (gapMeters > 60) throw new Error(`"${spec}" do not meet (closest ${gapMeters.toFixed(0)} m)`);
  return [lng, lat];
}

const unresolved = [];
const districts = DISTRICTS.map((d) => {
  const ring = d.corners.map((c) => {
    if (typeof c !== "string") return [c[1], c[0]];
    try {
      return intersection(c);
    } catch (err) {
      unresolved.push(`${d.name}: ${err.message}`);
      return [0, 0];
    }
  });
  const [cx, cy] = ringCentroid(ring);
  const lngs = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  return {
    id: slug(d.name),
    name: d.name,
    short: d.name,
    district: 1,
    center: [round5(cx), round5(cy)],
    bbox: [
      round5(Math.min(...lngs)),
      round5(Math.min(...lats)),
      round5(Math.max(...lngs)),
      round5(Math.max(...lats)),
    ],
    rings: [encode(ring)],
  };
});

if (unresolved.length) {
  throw new Error(`Unresolved district corners:\n  ${unresolved.join("\n  ")}`);
}

// ── 4. Parks, water, islands, landmarks ─────────────────────────────────────

console.log("· parks, water, landmarks");
/** OSM classes a hit must have, so a same-named gas station never becomes a park. */
const ACCEPTED = {
  park: /^(leisure\/|boundary\/(national_park|protected_area)|tourism\/zoo|emergency\/assembly_point)/,
  water: /^(water\/|natural\/water)/,
  island: /^(leisure\/park|place\/(island|islet)|boundary\/)/,
};
const parks = [];
const water = [];
const islands = [];
for (const [query, kind, label] of PLACES) {
  const results = await nominatim(query);
  const hit = results.find(
    (r) => outerRings(r.geojson).length > 0 && ACCEPTED[kind].test(`${r.category}/${r.type}`)
  );
  if (!hit) {
    console.warn(`  ! no matching polygon for: ${query}`);
    continue;
  }
  const rings = outerRings(hit.geojson)
    .filter((r) => ringAreaM2(r) > 800)
    .map((r) => simplify(r, kind === "island" ? 3 : 5));
  if (!rings.length) continue;
  const biggest = rings.reduce((a, b) => (ringAreaM2(a) > ringAreaM2(b) ? a : b));
  const [cx, cy] = ringCentroid(biggest);
  const entry = {
    name: label ?? undefined,
    center: [round5(cx), round5(cy)],
    rings: rings.map(encode),
    osm: `${hit.osm_type}/${hit.osm_id}`,
  };
  (kind === "park" ? parks : kind === "water" ? water : islands).push(entry);
}

const landmarks = [];
for (const [query, label] of LANDMARKS) {
  const results = await nominatim(query);
  const hit = results[0];
  if (!hit) {
    console.warn(`  ! landmark not found: ${query}`);
    continue;
  }
  landmarks.push({
    name: label,
    at: [round5(Number(hit.lon)), round5(Number(hit.lat))],
    osm: `${hit.osm_type}/${hit.osm_id}`,
  });
}

// ── 5. Write ────────────────────────────────────────────────────────────────

const write = (rel, data) => {
  const full = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(data));
  console.log(`  ${rel}  ${(fs.statSync(full).size / 1024).toFixed(1)} kB`);
};

const header = { origin: [ORIGIN.lng, ORIGIN.lat], scale: SCALE };

write("src/data/sf-neighborhoods.json", {
  ...header,
  source: "SF Planning Dept. Planning Neighborhoods; districts from OSM street intersections",
  hoods: [...hoods, ...districts],
});

write("src/data/sf-basemap.json", {
  ...header,
  source: "© OpenStreetMap contributors (ODbL)",
  parks,
  water,
  islands,
  landmarks,
  labels,
  freeways: streets.freeway,
  goldenGate: streets.goldenGate,
  arterials: streets.arterial,
});

write("public/data/sf-streets.json", {
  ...header,
  source: "© OpenStreetMap contributors (ODbL)",
  lines: streets.minor,
});

console.log(
  `done · ${hoods.length} neighborhoods, ${districts.length} districts, ${parks.length} parks, ` +
    `${keptSegments} street segments → ${streets.freeway.length}/${streets.arterial.length}/${streets.minor.length} lines`
);
