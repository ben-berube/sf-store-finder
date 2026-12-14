import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { NextRequest } from "next/server";
import { GET as getGeocode } from "@/app/api/geocode/route";
import { SF_BOUNDS } from "@/lib/geo";
import {
  GEOCODE_MAX_QUERY,
  GEOCODE_MIN_QUERY,
  geocodeUrl,
  normalizeNominatim,
  parseGeocodeQuery,
} from "@/lib/server/geocode";
import type { GeocodeResult } from "@/lib/types";

const NOMINATIM_ITEMS = [
  {
    lat: "37.7599",
    lon: "-122.4148",
    display_name: "3100, 24th Street, Mission District, San Francisco, California, 94110, United States",
  },
  { lat: "37.8044", lon: "-122.2712", display_name: "24th Street, Oakland, Alameda County, California, United States" },
  { lat: "not a number", lon: "-122.41", display_name: "Broken, San Francisco" },
  { lat: "37.77", lon: "-122.42", display_name: "" },
];

interface Call {
  url: URL;
  headers: Headers;
  at: number;
}

const calls: Call[] = [];
let respond: () => Response = () => Response.json(NOMINATIM_ITEMS);

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? new URL(input.url) : new URL(String(input));
  calls.push({ url, headers: new Headers(init?.headers), at: Date.now() });
  return Promise.resolve(respond());
}

async function ask(query: string | null) {
  const url = new URL("http://localhost/api/geocode");
  if (query !== null) url.searchParams.set("q", query);
  const response = await getGeocode(new NextRequest(url));
  return { status: response.status, body: (await response.json()) as { results?: GeocodeResult[]; error?: string } };
}

describe("GET /api/geocode: address lookup without a Google key", () => {
  before(() => {
    mock.method(globalThis, "fetch", fakeFetch);
    mock.method(console, "error", () => undefined);
  });

  after(() => mock.restoreAll());

  it("refuses queries too short to look up, without calling Nominatim", async () => {
    for (const query of [null, "", "ab", "  a  "]) {
      const { status, body } = await ask(query);
      assert.equal(status, 400);
      assert.equal(body.error, `q must be at least ${GEOCODE_MIN_QUERY} characters`);
    }
    assert.equal(calls.length, 0);
  });

  it("returns only results inside San Francisco, with their neighborhood", async () => {
    const { status, body } = await ask("3100 24th St");
    assert.equal(status, 200);
    assert.deepEqual(body.results, [
      { label: "3100, 24th Street, Mission District", lat: 37.7599, lng: -122.4148, neighborhood: "Mission" },
    ]);
  });

  it("asks Nominatim for San Francisco only and identifies itself", () => {
    assert.equal(calls.length, 1);
    const { url, headers } = calls[0];
    assert.equal(url.origin + url.pathname, "https://nominatim.openstreetmap.org/search");
    assert.equal(url.searchParams.get("q"), "3100 24th St, San Francisco, CA");
    assert.equal(url.searchParams.get("bounded"), "1");
    assert.equal(url.searchParams.get("countrycodes"), "us");
    assert.equal(url.searchParams.get("format"), "jsonv2");
    assert.equal(
      url.searchParams.get("viewbox"),
      `${SF_BOUNDS.west},${SF_BOUNDS.north},${SF_BOUNDS.east},${SF_BOUNDS.south}`
    );
    assert.match(String(headers.get("user-agent")), /sf-store-finder/);
  });

  it("answers a repeated search from its cache", async () => {
    const { status, body } = await ask("  3100   24TH st ");
    assert.equal(status, 200);
    assert.equal(body.results?.length, 1);
    assert.equal(calls.length, 1);
  });

  it("spaces upstream requests at least a second apart", async () => {
    const [first, second] = await Promise.all([ask("500 Castro St"), ask("1 Ferry Building")]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(calls.length, 3);
    assert.ok(calls[1].at - calls[0].at >= 1_000, `${calls[1].at - calls[0].at} ms`);
    assert.ok(calls[2].at - calls[1].at >= 1_000, `${calls[2].at - calls[1].at} ms`);
  });

  it("answers 502 with a way forward when Nominatim is down, and does not cache the failure", async () => {
    respond = () => new Response("busy", { status: 503 });
    const failed = await ask("Coit Tower");
    assert.equal(failed.status, 502);
    assert.equal(
      failed.body.error,
      "Address lookup is unavailable right now. Place the pin on the map instead."
    );

    respond = () => Response.json(NOMINATIM_ITEMS);
    const retried = await ask("Coit Tower");
    assert.equal(retried.status, 200);
    assert.equal(retried.body.results?.length, 1);
  });
});

describe("geocode helpers", () => {
  it("tidies a query and caps its length", () => {
    assert.equal(parseGeocodeQuery("  2400   Mission \n St "), "2400 Mission St");
    assert.equal(parseGeocodeQuery("ab"), null);
    assert.equal(parseGeocodeQuery(null), null);
    assert.equal(parseGeocodeQuery("x".repeat(500))?.length, GEOCODE_MAX_QUERY);
  });

  it("builds a bounded San Francisco search", () => {
    const url = geocodeUrl("Ferry Building");
    assert.equal(url.searchParams.get("q"), "Ferry Building, San Francisco, CA");
    assert.equal(url.searchParams.get("limit"), "5");
  });

  it("shortens labels to the part before the city", () => {
    const [inCity] = normalizeNominatim([
      { lat: "37.7955", lon: "-122.3937", display_name: "Ferry Building, 1, The Embarcadero, San Francisco, California, United States" },
    ]);
    assert.equal(inCity.label, "Ferry Building, 1, The Embarcadero");
    const [noCity] = normalizeNominatim([
      { lat: "37.7955", lon: "-122.3937", display_name: "Pier 1, The Embarcadero, California, United States" },
    ]);
    assert.equal(noCity.label, "Pier 1, The Embarcadero, California");
  });

  it("drops anything outside the city limits", () => {
    assert.deepEqual(
      normalizeNominatim([
        { lat: "37.6879", lon: "-122.4702", display_name: "Daly City" },
        { lat: "37.8716", lon: "-122.2727", display_name: "Berkeley" },
      ]),
      []
    );
  });
});
