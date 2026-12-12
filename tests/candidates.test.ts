import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import seed from "@/data/osm-seed.json";
import {
  excludeVerified,
  leadSourceSummary,
  mergeCandidates,
  storeNamesMatch,
  type Candidate,
  type CandidatesMeta,
  type CandidatesStatus,
  type SourceReport,
} from "@/lib/candidates";
import { isInSFBounds } from "@/lib/geo";
import {
  fetchGoogleCandidates,
  googlePlacesKey,
  normalizeGooglePlaces,
} from "@/lib/server/google-places";
import { normalizeOverpass } from "@/lib/server/overpass";

const leads = seed.candidates as Candidate[];
const FACTUAL_FIELDS = ["address", "category", "id", "lat", "lng", "name", "openingHours", "source"];

/** Two real smoke shops in the seed that sit about 8 meters apart on Mission Street. */
const frisco = leads.find((lead) => lead.id === "osm:node/11806415037")!;
const farah = leads.find((lead) => lead.id === "osm:node/11806415017")!;

describe("bundled OSM seed", () => {
  it("holds only factual source fields: nothing about stock, flavors or prices", () => {
    assert.ok(leads.length > 100);
    for (const lead of leads) {
      for (const key of Object.keys(lead)) {
        assert.ok(FACTUAL_FIELDS.includes(key), `${lead.id} has unexpected field "${key}"`);
      }
      assert.equal(lead.source, "osm");
      assert.match(lead.id, /^osm:(node|way|relation)\/\d+$/);
      assert.ok(lead.name.trim().length > 0);
      assert.ok(isInSFBounds(lead.lat, lead.lng), `${lead.id} is outside San Francisco`);
    }
    assert.equal(new Set(leads.map((lead) => lead.id)).size, leads.length);
  });
});

describe("leadSourceSummary", () => {
  function meta(status: CandidatesStatus, osm: Partial<SourceReport> = {}): CandidatesMeta {
    const fetchedAt = osm.fetchedAt === undefined ? "2026-12-12T08:00:00.000Z" : osm.fetchedAt;
    return {
      status,
      refreshing: false,
      fetchedAt,
      total: 0,
      alreadyVerified: 0,
      sources: [{ source: "osm", status: "ok", count: 0, ...osm, fetchedAt }],
      attribution: [],
    };
  }

  it("names live and cached OpenStreetMap data plainly", () => {
    assert.equal(leadSourceSummary(meta("live"), 540), "540 real stores · OpenStreetMap");
    assert.equal(leadSourceSummary(meta("cached"), 1), "1 real store · OpenStreetMap");
    assert.equal(leadSourceSummary(meta("stale"), 540), "540 real stores · cached OpenStreetMap data");
  });

  it("never passes the bundled snapshot off as live: it is named, dated, and called partial when it is", () => {
    const full = meta("seed", { status: "seed", coverage: "full", fetchedAt: "2026-12-12" });
    assert.equal(leadSourceSummary(full, 545), "545 real stores · OSM snapshot, Dec 2026");

    const partial = meta("seed", { status: "seed", coverage: "partial", fetchedAt: "2026-01-31" });
    assert.equal(leadSourceSummary(partial, 156), "156 real stores · partial OSM snapshot, Jan 2026");

    const undated = meta("seed", { status: "seed", coverage: "full", fetchedAt: null });
    assert.equal(leadSourceSummary(undated, 545), "545 real stores · OSM snapshot");
  });

  it("says so when it is still loading or has nothing", () => {
    assert.equal(leadSourceSummary(null, 0), "Loading real SF stores…");
    assert.equal(leadSourceSummary(meta("unavailable"), 0), "Lead sources are unavailable right now");
  });
});

describe("excludeVerified", () => {
  it("removes exactly the lead a sighting was verified from", () => {
    const rest = excludeVerified(leads, [{ name: "x", lat: 0, lng: 0, source_ref: frisco.id }]);
    assert.equal(rest.length, leads.length - 1);
    assert.ok(!rest.includes(frisco));
  });

  it("never marks the shop next door as verified", () => {
    const rest = excludeVerified(leads, [
      { name: frisco.name, lat: frisco.lat, lng: frisco.lng, source_ref: frisco.id },
    ]);
    assert.ok(rest.includes(farah));
  });

  it("matches a hand-typed sighting by name when it is close by", () => {
    const rest = excludeVerified(leads, [
      { name: "frisco wholesale inc.", lat: frisco.lat + 0.0003, lng: frisco.lng },
    ]);
    assert.ok(!rest.includes(frisco));
    assert.ok(rest.includes(farah));
  });

  it("keeps the lead when a different store nearby was verified", () => {
    const rest = excludeVerified(leads, [
      { name: "Totally Different Deli", lat: frisco.lat + 0.0003, lng: frisco.lng },
    ]);
    assert.ok(rest.includes(frisco));
  });

  it("treats a hand-placed sighting on the same spot as the same store", () => {
    const rest = excludeVerified(leads, [
      { name: "corner spot", lat: frisco.lat + 0.00003, lng: frisco.lng },
    ]);
    assert.ok(!rest.includes(frisco));
  });
});

describe("storeNamesMatch", () => {
  it("ignores punctuation, store numbers and '&' vs 'and'", () => {
    assert.ok(storeNamesMatch("7-Eleven", "7 Eleven #2345"));
    assert.ok(storeNamesMatch("Bob's Market & Deli", "Bobs Market and Deli"));
  });

  it("does not match different stores that share one word", () => {
    assert.ok(!storeNamesMatch("Mission Liquor", "Mission Smoke Shop"));
  });
});

describe("mergeCandidates", () => {
  const google = (id: string, name: string, lat: number, lng: number): Candidate => ({
    id: `google:${id}`,
    source: "google",
    name,
    category: "convenience",
    lat,
    lng,
    address: null,
  });

  it("keeps the OSM record on a name match and keeps differently named neighbors", () => {
    const merged = mergeCandidates(leads, [
      google("a", "Frisco Wholesale", frisco.lat + 0.0001, frisco.lng),
      google("b", "Brand New Bodega", frisco.lat + 0.00005, frisco.lng),
      google("c", "Somewhere Else Market", 37.7301, -122.4801),
    ]);
    assert.deepEqual(
      merged.slice(leads.length).map((lead) => lead.id),
      ["google:b", "google:c"]
    );
  });
});

describe("normalizeOverpass", () => {
  it("drops rows without a name, position or matching category and never guesses an address", () => {
    const result = normalizeOverpass([
      { type: "node", id: 1, lat: 37.77, lon: -122.42, tags: { shop: "convenience", name: "A", "addr:street": "Market Street" } },
      { type: "node", id: 2, lat: 37.77, lon: -122.42, tags: { shop: "convenience" } },
      { type: "way", id: 3, center: { lat: 37.77, lon: -122.42 }, tags: { amenity: "fuel", brand: "Chevron", "addr:housenumber": "1", "addr:street": "Main St", opening_hours: "24/7" } },
      { type: "node", id: 4, tags: { shop: "tobacco", name: "No Coordinates" } },
      { type: "node", id: 5, lat: 37.77, lon: -122.42, tags: { shop: "bakery", name: "Bread" } },
    ]);
    assert.deepEqual(result, [
      { id: "osm:node/1", source: "osm", name: "A", category: "convenience", lat: 37.77, lng: -122.42, address: null },
      { id: "osm:way/3", source: "osm", name: "Chevron", category: "fuel", lat: 37.77, lng: -122.42, address: "1 Main St, San Francisco, CA", openingHours: "24/7" },
    ]);
  });
});

describe("Google Places discovery", () => {
  const realFetch = globalThis.fetch;
  const realEnv = { ...process.env };

  afterEach(() => {
    globalThis.fetch = realFetch;
    process.env = { ...realEnv };
  });

  it("keeps only open stores of the right type inside San Francisco", () => {
    const places = normalizeGooglePlaces([
      { id: "p1", displayName: { text: "Quick Stop" }, formattedAddress: "1 A St", location: { latitude: 37.77, longitude: -122.42 }, primaryType: "convenience_store" },
      { id: "p2", displayName: { text: "Closed Liquor" }, location: { latitude: 37.77, longitude: -122.42 }, primaryType: "liquor_store", businessStatus: "CLOSED_PERMANENTLY" },
      { id: "p3", displayName: { text: "Oakland Gas" }, location: { latitude: 37.8, longitude: -122.27 }, primaryType: "gas_station" },
      { id: "p4", displayName: { text: "Cafe" }, location: { latitude: 37.77, longitude: -122.42 }, primaryType: "cafe", types: ["cafe"] },
      { id: "p5", displayName: { text: "Corner Gas" }, location: { latitude: 37.76, longitude: -122.43 }, primaryType: "store", types: ["store", "gas_station"] },
    ]);
    assert.deepEqual(places.map((place) => place.id), ["google:p1", "google:p5"]);
    for (const place of places) {
      for (const key of Object.keys(place)) assert.ok(FACTUAL_FIELDS.includes(key));
    }
  });

  it("only runs when the Google map is in use, and can be switched off", () => {
    delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    delete process.env.GOOGLE_PLACES_DISCOVERY;
    process.env.GOOGLE_PLACES_API_KEY = "server-key";
    assert.equal(googlePlacesKey(), null);

    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = "browser-key";
    assert.equal(googlePlacesKey(), "server-key");

    delete process.env.GOOGLE_PLACES_API_KEY;
    assert.equal(googlePlacesKey(), "browser-key");

    process.env.GOOGLE_PLACES_DISCOVERY = "off";
    assert.equal(googlePlacesKey(), null);
  });

  it("sweeps the grid, tolerates a failed cell and de-duplicates by place id", async () => {
    let calls = 0;
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      calls += 1;
      if (calls === 5) return new Response("{}", { status: 500 });
      const body = JSON.parse(init.body as string);
      const { latitude, longitude } = body.locationRestriction.circle.center;
      return Response.json({
        places: [
          { id: "shared", displayName: { text: "Shared" }, location: { latitude: 37.77, longitude: -122.42 }, primaryType: "liquor_store" },
          { id: `cell-${calls}`, displayName: { text: `Cell ${calls}` }, location: { latitude, longitude }, primaryType: "convenience_store" },
        ],
      });
    }) as typeof fetch;

    const found = await fetchGoogleCandidates("key");
    assert.equal(calls, 16);
    assert.equal(found.length, 16);
  });

  it("surfaces the reason when the key is rejected", async () => {
    globalThis.fetch = (async () =>
      Response.json({ error: { status: "PERMISSION_DENIED" } }, { status: 403 })) as typeof fetch;
    await assert.rejects(fetchGoogleCandidates("bad"), /PERMISSION_DENIED/);
  });
});
