import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { NextRequest } from "next/server";
import { GET as getCandidates } from "@/app/api/candidates/route";
import { POST as postPin } from "@/app/api/pins/route";
import { GET as getSetup } from "@/app/api/setup/route";
import seed from "@/data/osm-seed.json";
import { UNVERIFIED_LABEL, leadSourceSummary, type Candidate, type CandidatesResponse } from "@/lib/candidates";
import { isInSFBounds } from "@/lib/geo";
import { closeDatabase, resetDatabase } from "./support/postgres";

/** Everything a lead is allowed to say: what the map source states, nothing about the product. */
const LEAD_FIELDS = new Set(["id", "source", "name", "category", "lat", "lng", "address", "openingHours"]);
const PRODUCT_FIELDS = /price|flavor|stock|availab|carries|verified|notes/i;

const OVERPASS_ELEMENTS = [
  {
    type: "node",
    id: 101,
    lat: 37.7599,
    lon: -122.4148,
    tags: { shop: "convenience", name: "24th Street Market", "addr:housenumber": "3100", "addr:street": "24th Street" },
  },
  { type: "node", id: 102, lat: 37.7793, lon: -122.4193, tags: { shop: "tobacco", name: "Civic Smoke" } },
  { type: "way", id: 103, center: { lat: 37.7636, lon: -122.4787 }, tags: { amenity: "fuel", brand: "Chevron", opening_hours: "24/7" } },
  { type: "node", id: 104, lat: 37.7841, lon: -122.4075, tags: { shop: "alcohol", name: "Union Square Liquor" } },
  { type: "node", id: 105, lat: 37.77, lon: -122.42, tags: { shop: "bakery", name: "Not A Lead" } },
];

type Upstream = "down" | "up";
let upstream: Upstream = "down";
const calls: string[] = [];

/** The service reads the clock through Date.now(); shifting it stands in for waiting. */
const realNow = Date.now.bind(Date);
let clockOffsetMs = -61_000;

function fakeFetch(input: string | URL | Request): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  calls.push(url);
  if (upstream === "down") return Promise.reject(new TypeError("fetch failed"));
  return Promise.resolve(Response.json({ elements: OVERPASS_ELEMENTS }));
}

async function ask(query = ""): Promise<{ status: number; cache: string | null; body: CandidatesResponse }> {
  const response = await getCandidates(new NextRequest(`http://localhost/api/candidates${query}`));
  return {
    status: response.status,
    cache: response.headers.get("cache-control"),
    body: (await response.json()) as CandidatesResponse,
  };
}

function assertOnlyFacts(candidates: Candidate[]) {
  assert.ok(candidates.length > 0);
  for (const candidate of candidates) {
    for (const key of Object.keys(candidate)) {
      assert.ok(LEAD_FIELDS.has(key), `lead ${candidate.id} carries an unexpected field: ${key}`);
      assert.ok(!PRODUCT_FIELDS.test(key), `lead ${candidate.id} says something about the product: ${key}`);
    }
    assert.match(candidate.id, /^(osm|google):/);
    assert.ok(candidate.name.trim().length > 0);
    assert.ok(["convenience", "tobacco", "alcohol", "fuel"].includes(candidate.category));
    assert.ok(isInSFBounds(candidate.lat, candidate.lng), `${candidate.id} is outside San Francisco`);
    assert.ok(candidate.address === null || candidate.address.length > 0);
  }
}

describe("GET /api/candidates: unverified leads", () => {
  before(() => {
    delete process.env.POSTGRES_URL;
    delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    delete process.env.GOOGLE_PLACES_API_KEY;
    delete process.env.OVERPASS_API_URLS;
    mock.method(globalThis, "fetch", fakeFetch);
    mock.method(Date, "now", () => realNow() + clockOffsetMs);
  });

  after(async () => {
    mock.restoreAll();
    await closeDatabase();
  });

  it("labels leads with the exact badge text", () => {
    assert.equal(UNVERIFIED_LABEL, "Unverified — Needs Scout Check");
  });

  it("falls back to the bundled snapshot when Overpass is unreachable, and says so", async () => {
    const { status, cache, body } = await ask();
    assert.equal(status, 200);
    assert.equal(cache, "no-store");
    assert.equal(body.meta.status, "seed");
    assert.equal(body.meta.refreshing, false);
    assert.equal(body.meta.fetchedAt, seed.generatedAt);
    assert.equal(body.meta.total, seed.candidates.length);
    assert.equal(body.meta.alreadyVerified, 0);
    assert.deepEqual(body.meta.attribution, ["© OpenStreetMap contributors (ODbL)"]);

    const [osm, google] = body.meta.sources;
    assert.equal(osm.source, "osm");
    assert.equal(osm.status, "seed");
    assert.equal(osm.coverage, seed.coverage);
    assert.equal(osm.fetchedAt, seed.generatedAt);
    assert.match(String(osm.detail), /Overpass unavailable/);
    assert.ok(String(osm.detail).endsWith(`showing the bundled ${seed.coverage} snapshot`), String(osm.detail));
    assert.match(
      leadSourceSummary(body.meta, body.candidates.length),
      /^\d+ real stores · (partial )?OSM snapshot, [A-Z][a-z]{2} \d{4}$/,
      "the interface names the fallback as a dated snapshot, not as live data"
    );
    assert.equal(google.source, "google");
    assert.equal(google.status, "disabled");

    assert.equal(body.candidates.length, seed.candidates.length);
    assertOnlyFacts(body.candidates);
    assert.ok(calls.length >= 1 && calls.every((url) => url.includes("interpreter?data=")));
  });

  it("tries each Overpass mirror once, then backs off instead of hammering them", async () => {
    const tried = calls.length;
    assert.equal(tried, 3);
    assert.equal((await ask()).body.meta.status, "seed");
    assert.equal(calls.length, tried);
  });

  it("answers ?fresh=1 with 503 rather than passing the snapshot off as live", async () => {
    const { status, cache, body } = await ask("?fresh=1");
    assert.equal(status, 503);
    assert.equal(cache, "no-store");
    assert.equal(body.meta.status, "seed");
    assert.equal(body.candidates, undefined);
  });

  it("serves live OpenStreetMap stores once Overpass answers", async () => {
    upstream = "up";
    clockOffsetMs = 0;

    const { status, cache, body } = await ask();
    assert.equal(status, 200);
    assert.equal(body.meta.status, "live");
    assert.equal(body.meta.refreshing, false);
    assert.equal(body.meta.sources[0].status, "ok");
    assert.equal(body.meta.sources[0].coverage, undefined);
    assert.match(String(body.meta.sources[0].detail), /^via overpass-api\.de$/);
    assert.match(String(cache), /s-maxage=300/);

    assert.deepEqual(
      body.candidates.map((candidate) => candidate.id),
      ["osm:node/101", "osm:node/102", "osm:way/103", "osm:node/104"]
    );
    assertOnlyFacts(body.candidates);
    assert.deepEqual(body.candidates[0], {
      id: "osm:node/101",
      source: "osm",
      name: "24th Street Market",
      category: "convenience",
      lat: 37.7599,
      lng: -122.4148,
      address: "3100 24th Street, San Francisco, CA",
    });
    assert.equal(body.candidates[1].address, null, "an untagged address is never guessed");
    assert.equal(body.candidates[2].name, "Chevron");
    assert.equal(body.candidates[2].openingHours, "24/7");
  });

  it("caches the live answer instead of asking Overpass again", async () => {
    const before = calls.length;
    const { status, body } = await ask("?fresh=1");
    assert.equal(status, 200);
    assert.equal(body.meta.status, "live");
    clockOffsetMs = 5 * 60_000;
    assert.equal((await ask()).body.meta.status, "cached");
    assert.equal(calls.length, before);
  });

  it("takes a store off the radar once it has a verified sighting", async () => {
    process.env.POSTGRES_URL = "postgres://pglite.test/zap";
    await resetDatabase();

    const beforeSetup = await ask();
    assert.equal(beforeSetup.body.candidates.length, 4, "no pins table yet: nothing is verified");

    assert.equal((await getSetup()).status, 200);
    const verified = await postPin(
      new NextRequest("http://localhost/api/pins", {
        method: "POST",
        body: JSON.stringify({
          name: "Civic Smoke",
          lat: 37.7793,
          lng: -122.4193,
          carries: false,
          category: "tobacco",
          source_ref: "osm:node/102",
        }),
      })
    );
    assert.equal(verified.status, 201);

    const { body } = await ask();
    assert.equal(body.meta.total, 4);
    assert.equal(body.meta.alreadyVerified, 1);
    assert.deepEqual(
      body.candidates.map((candidate) => candidate.id),
      ["osm:node/101", "osm:way/103", "osm:node/104"]
    );
  });
});

describe("bundled OpenStreetMap snapshot", () => {
  it("is labeled as a dated fallback and credits its source", () => {
    assert.ok(seed.coverage === "full" || seed.coverage === "partial");
    assert.equal(seed.attribution, "© OpenStreetMap contributors (ODbL)");
    assert.match(seed.note, /fallback/i);
    assert.match(seed.generatedAt, /^\d{4}-\d{2}-\d{2}/);
  });

  it("is not called full unless it plausibly holds the whole city", () => {
    if (seed.coverage !== "full") return;
    assert.ok(seed.candidates.length >= 400, `only ${seed.candidates.length} stores`);
    const categories = new Set(seed.candidates.map((candidate) => candidate.category));
    assert.deepEqual([...categories].sort(), ["alcohol", "convenience", "fuel", "tobacco"]);
  });

  it("holds real San Francisco stores and not one claim about the product", () => {
    assertOnlyFacts(seed.candidates as Candidate[]);
    const ids = new Set(seed.candidates.map((candidate) => candidate.id));
    assert.equal(ids.size, seed.candidates.length);
    for (const candidate of seed.candidates) {
      assert.equal(candidate.source, "osm");
      assert.match(candidate.id, /^osm:(node|way|relation)\/\d+$/);
    }
  });
});
