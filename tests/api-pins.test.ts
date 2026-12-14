import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { DELETE as deletePin, PUT as putPin } from "@/app/api/pins/[id]/route";
import { GET as getCheckins, POST as postCheckin } from "@/app/api/pins/[id]/checkins/route";
import { GET as getPins, POST as postPin } from "@/app/api/pins/route";
import { GET as getSetup } from "@/app/api/setup/route";
import { SAMPLE_DATA_LABEL } from "@/lib/sample-pins";
import { PINS_SOURCE_HEADER, type CheckIn, type Pin } from "@/lib/types";
import { closeDatabase, lockSchema, resetDatabase, run } from "./support/postgres";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

/** The table exactly as the app created it before the redesign. */
const ORIGINAL_PINS_TABLE = `
  CREATE TABLE pins (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name TEXT NOT NULL,
    address TEXT,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    price TEXT,
    availability TEXT CHECK (availability IN ('in_stock', 'limited', 'out_of_stock')),
    flavors TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
  )
`;

const ORIGINAL_COLUMNS = [
  "id",
  "name",
  "address",
  "lat",
  "lng",
  "price",
  "availability",
  "flavors",
  "notes",
  "created_at",
];

function request(method: string, body?: unknown, raw?: string): NextRequest {
  return new NextRequest("http://localhost/api/pins", {
    method,
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    headers: { "content-type": "application/json" },
  });
}

function withId(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function create(body: Record<string, unknown>): Promise<Pin> {
  const response = await postPin(request("POST", body));
  assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));
  return (await response.json()) as Pin;
}

async function list(): Promise<Pin[]> {
  const response = await getPins();
  assert.equal(response.status, 200);
  return (await response.json()) as Pin[];
}

async function history(id: string): Promise<CheckIn[]> {
  const response = await getCheckins(request("GET"), withId(id));
  assert.equal(response.status, 200);
  return (await response.json()) as CheckIn[];
}

async function columnsOf(table: string): Promise<string[]> {
  const rows = await run(
    "SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position",
    [table]
  );
  return rows.map((row) => String(row.column_name));
}

const SIGHTING = {
  name: "Mission Corner Market",
  address: "2400 Mission St",
  lat: 37.7586,
  lng: -122.4189,
  price: "$5.49",
  availability: "in_stock",
  flavors: "Cool Mint, Citrus",
  notes: "Behind the counter",
};

after(async () => {
  lockSchema(false);
  await closeDatabase();
});

describe("preview mode: no POSTGRES_URL", () => {
  before(() => {
    delete process.env.POSTGRES_URL;
  });

  it("serves sample sightings and says so on every row and in a header", async () => {
    const response = await getPins();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get(PINS_SOURCE_HEADER), "sample");
    assert.equal(PINS_SOURCE_HEADER, "x-pins-source");

    const pins = (await response.json()) as Pin[];
    assert.ok(pins.length > 0);
    for (const pin of pins) {
      assert.equal(pin.sample, true);
      assert.ok(pin.id.startsWith("sample-"));
      assert.ok(pin.address?.endsWith("(sample)"));
      assert.ok(pin.notes?.toLowerCase().includes("sample"));
    }
    assert.equal(SAMPLE_DATA_LABEL, "Sample Preview Data (connect Postgres for live sightings)");
  });

  it("refuses every write with 503 NO_DATABASE instead of pretending to save", async () => {
    const responses = [
      await postPin(request("POST", SIGHTING)),
      await putPin(request("PUT", SIGHTING), withId(UNKNOWN_ID)),
      await deletePin(request("DELETE"), withId(UNKNOWN_ID)),
      await postCheckin(request("POST", { availability: "in_stock" }), withId(UNKNOWN_ID)),
      await getSetup(),
    ];
    for (const response of responses) {
      assert.equal(response.status, 503);
      const body = (await response.json()) as { code: string; error: string };
      assert.equal(body.code, "NO_DATABASE");
      assert.match(body.error, /POSTGRES_URL/);
    }
  });

  it("still validates before refusing", async () => {
    assert.equal((await postPin(request("POST", { name: "No coordinates" }))).status, 400);
    assert.equal((await postCheckin(request("POST", { availability: "plenty" }), withId(UNKNOWN_ID))).status, 400);
  });

  it("returns sample stock history for a sample sighting and nothing for anything else", async () => {
    const [first] = (await (await getPins()).json()) as Pin[];
    const sample = await history(first.id);
    assert.ok(sample.length > 0);
    for (const entry of sample) assert.equal(entry.pin_id, first.id);
    assert.deepEqual(await history(UNKNOWN_ID), []);
  });
});

describe("a database that predates the redesign, with a role that cannot alter it", () => {
  let legacyId = "";

  before(async () => {
    process.env.POSTGRES_URL = "postgres://pglite.test/zap";
    await resetDatabase();
    await run(ORIGINAL_PINS_TABLE);
    const rows = await run(
      `INSERT INTO pins (name, address, lat, lng, price, availability, flavors, notes)
       VALUES ('Legacy Liquor', '1 Old St', 37.78, -122.41, '$6', 'limited', 'Wintergreen', 'from 2024')
       RETURNING id`
    );
    legacyId = String(rows[0].id);
    lockSchema(true);
  });

  after(() => lockSchema(false));

  it("lists existing rows untouched", async () => {
    const response = await getPins();
    assert.equal(response.headers.get(PINS_SOURCE_HEADER), "postgres");
    const pins = (await response.json()) as Pin[];
    assert.equal(pins.length, 1);
    assert.deepEqual(Object.keys(pins[0]).sort(), [...ORIGINAL_COLUMNS].sort());
    assert.equal(pins[0].name, "Legacy Liquor");
    assert.equal(pins[0].sample, undefined);
  });

  it("creates, updates and deletes using only the original columns", async () => {
    const created = await create({ ...SIGHTING, category: "convenience", source_ref: "osm:node/1" });
    assert.equal(created.name, SIGHTING.name);
    assert.equal(created.price, "$5.49");
    assert.deepEqual(Object.keys(created).sort(), [...ORIGINAL_COLUMNS].sort());

    const updated = await putPin(
      request("PUT", { name: "Mission Corner Market", availability: "limited", price: "$5.99" }),
      withId(created.id)
    );
    assert.equal(updated.status, 200);
    const pin = (await updated.json()) as Pin;
    assert.equal(pin.availability, "limited");
    assert.equal(pin.price, "$5.99");
    assert.equal(pin.lat, SIGHTING.lat);

    const removed = await deletePin(request("DELETE"), withId(created.id));
    assert.deepEqual(await removed.json(), { deleted: true });
    assert.equal((await list()).length, 1);
  });

  it("still takes a one-tap check-in, without a history to add it to", async () => {
    const response = await postCheckin(request("POST", { availability: "out_of_stock" }), withId(legacyId));
    assert.equal(response.status, 201);
    const body = (await response.json()) as { pin: Pin; checkin: CheckIn | null };
    assert.equal(body.pin.availability, "out_of_stock");
    assert.equal(body.checkin, null);
    assert.deepEqual(await history(legacyId), []);
  });

  it("leaves the schema exactly as it found it", async () => {
    assert.deepEqual(await columnsOf("pins"), ORIGINAL_COLUMNS);
    assert.deepEqual(await columnsOf("pin_checkins"), []);
  });
});

describe("a database that predates the redesign, migrated on first write", () => {
  let legacyId = "";

  before(async () => {
    process.env.POSTGRES_URL = "postgres://pglite.test/zap";
    lockSchema(false);
    await resetDatabase();
    await run(ORIGINAL_PINS_TABLE);
    const rows = await run(
      `INSERT INTO pins (name, address, lat, lng, price, availability, flavors, notes)
       VALUES ('Legacy Liquor', '1 Old St', 37.78, -122.41, '$6', 'limited', 'Wintergreen', 'from 2024')
       RETURNING id`
    );
    legacyId = String(rows[0].id);
  });

  it("adds the new columns without touching existing rows", async () => {
    const created = await create({ ...SIGHTING, category: "convenience", source_ref: "osm:node/1" });
    assert.equal(created.category, "convenience");
    assert.equal(created.source_ref, "osm:node/1");
    assert.equal(created.carries, true);
    assert.ok(created.last_verified_at);

    assert.deepEqual(await columnsOf("pins"), [
      ...ORIGINAL_COLUMNS,
      "last_verified_at",
      "carries",
      "category",
      "source_ref",
      "scout_id",
    ]);

    const legacy = (await list()).find((pin) => pin.id === legacyId);
    assert.ok(legacy);
    assert.equal(legacy.name, "Legacy Liquor");
    assert.equal(legacy.address, "1 Old St");
    assert.equal(legacy.price, "$6");
    assert.equal(legacy.availability, "limited");
    assert.equal(legacy.flavors, "Wintergreen");
    assert.equal(legacy.notes, "from 2024");
    assert.equal(legacy.carries, null);
    assert.equal(legacy.last_verified_at, null);
    assert.equal(legacy.source_ref, null);
  });

  it("gives old rows a stock history from their first check-in on", async () => {
    assert.deepEqual(await history(legacyId), []);
    const response = await postCheckin(request("POST", { availability: "in_stock" }), withId(legacyId));
    assert.equal(response.status, 201);
    const entries = await history(legacyId);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].availability, "in_stock");
  });
});

describe("pins API on Postgres", () => {
  before(async () => {
    process.env.POSTGRES_URL = "postgres://pglite.test/zap";
    lockSchema(false);
    await resetDatabase();
  });

  it("answers with an empty list before the table exists", async () => {
    const response = await getPins();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get(PINS_SOURCE_HEADER), "postgres");
    assert.deepEqual(await response.json(), []);
  });

  it("creates the schema from /api/setup, as often as it is asked", async () => {
    for (let i = 0; i < 2; i++) {
      const response = await getSetup();
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { success: true, message: "pins table ready" });
    }
    assert.deepEqual(await columnsOf("pins"), [
      ...ORIGINAL_COLUMNS,
      "last_verified_at",
      "carries",
      "category",
      "source_ref",
      "scout_id",
    ]);
    assert.deepEqual(await columnsOf("pin_checkins"), [
      "id",
      "pin_id",
      "availability",
      "carries",
      "created_at",
      "scout_id",
    ]);
    assert.deepEqual(await list(), []);
  });

  describe("with the schema in place", () => {
    beforeEach(async () => {
      await run("DELETE FROM pins");
    });

    it("saves a sighting sent in the original payload shape", async () => {
      const pin = await create(SIGHTING);
      assert.match(pin.id, /^[0-9a-f-]{36}$/);
      for (const [key, value] of Object.entries(SIGHTING)) {
        assert.equal(pin[key as keyof Pin], value, key);
      }
      assert.equal(pin.carries, true);
      assert.equal(pin.last_verified_at, pin.created_at);
      assert.equal(pin.sample, undefined);

      const entries = await history(pin.id);
      assert.equal(entries.length, 1);
      assert.equal(entries[0].availability, "in_stock");
      assert.equal(entries[0].carries, true);
    });

    it("saves a sighting with nothing but a name and a position", async () => {
      const pin = await create({ name: "  Bare Minimum  ", lat: 37.77, lng: -122.42, price: "", flavors: "" });
      assert.equal(pin.name, "Bare Minimum");
      assert.equal(pin.address, null);
      assert.equal(pin.price, null);
      assert.equal(pin.availability, null);
      assert.equal(pin.flavors, null);
      assert.equal(pin.carries, null);
      assert.equal(pin.last_verified_at, null);
      assert.deepEqual(await history(pin.id), []);
    });

    it("rejects a sighting without a name or a position", async () => {
      const cases: unknown[] = [
        {},
        { name: "No position" },
        { lat: 37.77, lng: -122.42 },
        { name: "   ", lat: 37.77, lng: -122.42 },
        { name: "Text position", lat: "37.77", lng: "-122.42" },
        { name: "Off the planet", lat: 137.77, lng: -122.42 },
        { name: "Not a number", lat: Number.NaN, lng: -122.42 },
      ];
      for (const body of cases) {
        const response = await postPin(request("POST", body));
        assert.equal(response.status, 400, JSON.stringify(body));
        assert.deepEqual(await response.json(), { error: "name, lat, and lng are required" });
      }
      const malformed = await postPin(request("POST", undefined, "{not json"));
      assert.equal(malformed.status, 400);
      assert.deepEqual(await list(), []);
    });

    it("rejects an unknown stock status before it reaches the database", async () => {
      const response = await postPin(request("POST", { ...SIGHTING, availability: "plenty" }));
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), {
        error: "availability must be one of in_stock, limited, out_of_stock",
      });
    });

    it("lists sightings newest first", async () => {
      const first = await create({ ...SIGHTING, name: "First" });
      await run("UPDATE pins SET created_at = now() - interval '2 hours' WHERE id = $1", [first.id]);
      await create({ ...SIGHTING, name: "Second" });
      const response = await getPins();
      assert.equal(response.headers.get(PINS_SOURCE_HEADER), "postgres");
      const pins = (await response.json()) as Pin[];
      assert.deepEqual(
        pins.map((pin) => pin.name),
        ["Second", "First"]
      );
      for (const pin of pins) assert.equal(pin.sample, undefined);
    });

    it("verifies a lead in one tap, keeping where it came from", async () => {
      const pin = await create({
        name: "Sunset Smoke Shop",
        address: "1900 Irving St",
        lat: 37.7636,
        lng: -122.4787,
        availability: "limited",
        price: "$6.25",
        flavors: "Spearmint",
        category: "tobacco",
        source_ref: "osm:node/4242",
      });
      assert.equal(pin.category, "tobacco");
      assert.equal(pin.source_ref, "osm:node/4242");
      assert.equal(pin.carries, true);
      assert.equal(pin.availability, "limited");
    });

    it("records 'Confirmed: Doesn't carry' with no price and no flavors, whatever the payload says", async () => {
      const pin = await create({
        name: "Marina Gas",
        lat: 37.8003,
        lng: -122.4368,
        carries: false,
        price: "$5.00",
        flavors: "Cool Mint",
        category: "fuel",
        source_ref: "osm:way/77",
      });
      assert.equal(pin.carries, false);
      assert.equal(pin.availability, "out_of_stock");
      assert.equal(pin.price, null);
      assert.equal(pin.flavors, null);
      assert.equal(pin.source_ref, "osm:way/77");

      const entries = await history(pin.id);
      assert.equal(entries.length, 1);
      assert.equal(entries[0].carries, false);
    });

    it("never lets a report say both 'in stock' and 'doesn't carry'", async () => {
      const pin = await create({ ...SIGHTING, carries: false });
      assert.equal(pin.availability, "in_stock");
      assert.equal(pin.carries, true);
      assert.equal(pin.price, "$5.49");
    });

    it("updates a sighting and logs the change of stock", async () => {
      const pin = await create({ ...SIGHTING, category: "convenience", source_ref: "osm:node/9" });
      await run("UPDATE pins SET last_verified_at = now() - interval '3 days' WHERE id = $1", [pin.id]);

      const response = await putPin(
        request("PUT", { name: "Mission Corner Market", price: "$5.99", availability: "out_of_stock" }),
        withId(pin.id)
      );
      assert.equal(response.status, 200);
      const updated = (await response.json()) as Pin;
      assert.equal(updated.price, "$5.99");
      assert.equal(updated.availability, "out_of_stock");
      assert.equal(updated.address, null, "a full update clears the original columns it omits");
      assert.equal(updated.flavors, null);
      assert.equal(updated.lat, SIGHTING.lat, "the position stays when omitted");
      assert.equal(updated.lng, SIGHTING.lng);
      assert.equal(updated.category, "convenience", "provenance stays when omitted");
      assert.equal(updated.source_ref, "osm:node/9");
      assert.equal(updated.carries, true, "running out does not mean the store stopped carrying it");
      assert.ok(Date.now() - Date.parse(String(updated.last_verified_at)) < 60_000);

      const entries = await history(pin.id);
      assert.deepEqual(
        entries.map((entry) => entry.availability),
        ["out_of_stock", "in_stock"]
      );
    });

    it("does not log a check-in when an edit leaves the stock as it was", async () => {
      const pin = await create(SIGHTING);
      await run("UPDATE pins SET last_verified_at = now() - interval '3 days' WHERE id = $1", [pin.id]);
      const response = await putPin(request("PUT", { ...SIGHTING, notes: "Ask at the register" }), withId(pin.id));
      const updated = (await response.json()) as Pin;
      assert.equal(updated.notes, "Ask at the register");
      assert.ok(Date.now() - Date.parse(String(updated.last_verified_at)) > 2 * 86_400_000);
      assert.equal((await history(pin.id)).length, 1);
    });

    it("moves a sighting when new coordinates are sent", async () => {
      const pin = await create(SIGHTING);
      const response = await putPin(request("PUT", { ...SIGHTING, lat: 37.76, lng: -122.42 }), withId(pin.id));
      const updated = (await response.json()) as Pin;
      assert.equal(updated.lat, 37.76);
      assert.equal(updated.lng, -122.42);
    });

    it("answers 400 for a bad update and 404 for a sighting that is not there", async () => {
      const pin = await create(SIGHTING);
      assert.equal((await putPin(request("PUT", { price: "$1" }), withId(pin.id))).status, 400);
      assert.equal((await putPin(request("PUT", { ...SIGHTING, availability: "plenty" }), withId(pin.id))).status, 400);
      assert.equal((await putPin(request("PUT", SIGHTING), withId(UNKNOWN_ID))).status, 404);
      assert.equal((await putPin(request("PUT", SIGHTING), withId("sample-01"))).status, 404);
      assert.equal((await deletePin(request("DELETE"), withId(UNKNOWN_ID))).status, 404);
      assert.equal((await deletePin(request("DELETE"), withId("1; DROP TABLE pins"))).status, 404);
      assert.equal((await list()).length, 1);
    });

    it("takes one-tap check-ins and keeps the timeline newest first", async () => {
      const pin = await create({ ...SIGHTING, availability: "limited" });
      await run("UPDATE pin_checkins SET created_at = now() - interval '2 days' WHERE pin_id = $1", [pin.id]);
      await run("UPDATE pins SET last_verified_at = now() - interval '2 days' WHERE id = $1", [pin.id]);

      const out = await postCheckin(request("POST", { availability: "out_of_stock" }), withId(pin.id));
      assert.equal(out.status, 201);
      const outBody = (await out.json()) as { pin: Pin; checkin: CheckIn };
      assert.equal(outBody.pin.availability, "out_of_stock");
      assert.equal(outBody.pin.carries, true, "'out' alone says nothing about whether the store carries it");
      assert.equal(outBody.pin.price, "$5.49");
      assert.equal(outBody.checkin.pin_id, pin.id);
      assert.equal(outBody.checkin.carries, null);
      assert.ok(Date.now() - Date.parse(String(outBody.pin.last_verified_at)) < 60_000);
      await run("UPDATE pin_checkins SET created_at = now() - interval '1 day' WHERE id = $1", [outBody.checkin.id]);

      const back = await postCheckin(request("POST", { availability: "in_stock" }), withId(pin.id));
      const backBody = (await back.json()) as { pin: Pin; checkin: CheckIn };
      assert.equal(backBody.pin.availability, "in_stock");
      assert.equal(backBody.checkin.carries, true);

      assert.deepEqual(
        (await history(pin.id)).map((entry) => entry.availability),
        ["in_stock", "out_of_stock", "limited"]
      );
    });

    it("takes 'Confirmed: Doesn't carry' as a check-in on an existing sighting", async () => {
      const pin = await create(SIGHTING);
      const response = await postCheckin(
        request("POST", { availability: "out_of_stock", carries: false }),
        withId(pin.id)
      );
      assert.equal(response.status, 201);
      const body = (await response.json()) as { pin: Pin; checkin: CheckIn };
      assert.equal(body.pin.carries, false);
      assert.equal(body.pin.availability, "out_of_stock");
      assert.equal(body.checkin.carries, false);

      // Seeing it on the shelf later overrules the earlier report.
      const seen = await postCheckin(request("POST", { availability: "limited", carries: false }), withId(pin.id));
      assert.equal(((await seen.json()) as { pin: Pin }).pin.carries, true);
    });

    it("rejects check-ins it cannot understand or place", async () => {
      const pin = await create(SIGHTING);
      for (const body of [{}, { availability: "plenty" }, { availability: null }, { carries: false }]) {
        const response = await postCheckin(request("POST", body), withId(pin.id));
        assert.equal(response.status, 400, JSON.stringify(body));
      }
      assert.equal((await postCheckin(request("POST", undefined, "nope"), withId(pin.id))).status, 400);
      assert.equal((await postCheckin(request("POST", { availability: "in_stock" }), withId(UNKNOWN_ID))).status, 404);
      assert.equal((await postCheckin(request("POST", { availability: "in_stock" }), withId("sample-01"))).status, 404);
      assert.equal((await getCheckins(request("GET"), withId("sample-01"))).status, 404);
      assert.equal((await history(pin.id)).length, 1);
    });

    it("deletes a sighting together with its history", async () => {
      const pin = await create(SIGHTING);
      await postCheckin(request("POST", { availability: "limited" }), withId(pin.id));
      assert.equal((await run("SELECT 1 FROM pin_checkins WHERE pin_id = $1", [pin.id])).length, 2);

      const response = await deletePin(request("DELETE"), withId(pin.id));
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { deleted: true });
      assert.deepEqual(await list(), []);
      assert.equal((await run("SELECT 1 FROM pin_checkins")).length, 0);
      assert.equal((await deletePin(request("DELETE"), withId(pin.id))).status, 404);
    });

    it("stores text exactly as typed, quotes and all", async () => {
      const name = "O'Farrell & Sons; DROP TABLE pins; --";
      const pin = await create({ ...SIGHTING, name, notes: "\"quoted\" $1 ${x}" });
      assert.equal(pin.name, name);
      assert.equal(pin.notes, "\"quoted\" $1 ${x}");
      assert.equal((await list()).length, 1);
    });

    it("trims over-long fields instead of failing", async () => {
      const pin = await create({ ...SIGHTING, name: "N".repeat(500), notes: "x".repeat(5000) });
      assert.equal(pin.name.length, 120);
      assert.equal(pin.notes?.length, 600);
    });
  });
});
