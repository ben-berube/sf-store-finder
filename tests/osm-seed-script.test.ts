import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OVERPASS_QUERY, normalizeOverpass } from "@/lib/server/overpass";
import {
  OVERPASS_QUERY as SCRIPT_QUERY,
  normalizeOverpass as scriptNormalize,
} from "../scripts/refresh-osm-seed.mjs";

type OverpassElements = Parameters<typeof normalizeOverpass>[0];

const FIXTURE: OverpassElements = [
  { type: "node", id: 1, lat: 37.77, lon: -122.42, tags: { shop: "convenience", name: "A", "addr:housenumber": "12", "addr:street": "Market Street", "addr:postcode": "94103" } },
  { type: "node", id: 2, lat: 37.77, lon: -122.42, tags: { shop: "tobacco", operator: " Smoke Co " } },
  { type: "way", id: 3, center: { lat: 37.75, lon: -122.44 }, tags: { amenity: "fuel", brand: "Chevron", opening_hours: "24/7" } },
  { type: "relation", id: 4, center: { lat: 37.74, lon: -122.45 }, tags: { shop: "alcohol", name: "Bottle Shop" } },
  { type: "node", id: 5, lat: 37.77, lon: -122.42, tags: { shop: "convenience" } },
  { type: "node", id: 6, tags: { shop: "tobacco", name: "No Coordinates" } },
  { type: "node", id: 7, lat: 37.77, lon: -122.42, tags: { shop: "bakery", name: "Bread" } },
  { type: "node", id: 8, lat: 37.77, lon: -122.42 },
];

describe("scripts/refresh-osm-seed.mjs", () => {
  it("asks Overpass the same question as the live endpoint", () => {
    assert.equal(SCRIPT_QUERY, OVERPASS_QUERY);
  });

  it("maps OSM tags exactly like the live endpoint", () => {
    assert.deepEqual(scriptNormalize(FIXTURE), normalizeOverpass(FIXTURE));
    assert.equal(normalizeOverpass(FIXTURE).length, 4);
  });
});
