import assert from "node:assert/strict";
import { describe, it } from "node:test";
import seed from "@/data/osm-seed.json";
import { normalizeStoreName } from "@/lib/candidates";
import { FLAVORS, flavorByName, parseFlavors } from "@/lib/flavors";
import { toPinView } from "@/lib/pin-view";
import { PRICE_TIERS, computePricePulse, priceTier } from "@/lib/pricing";
import { SAMPLE_DATA_LABEL, buildSampleCheckins, buildSamplePins } from "@/lib/sample-pins";
import { isNotCarried, reportToFields, stockKey } from "@/lib/status";
import { PRICE_RANGES, type Pin } from "@/lib/types";
import { isFresh } from "@/lib/utils";
import { parsePinInput } from "@/lib/validation";

const NOW = Date.parse("2026-06-01T12:00:00Z");
const HOUR = 3_600_000;

function pin(overrides: Partial<Pin> = {}): Pin {
  return {
    id: "p1",
    name: "Test Market",
    address: null,
    lat: 37.76,
    lng: -122.42,
    price: "$8 - $9",
    availability: "in_stock",
    flavors: "Cool Mint, Citrus",
    notes: null,
    created_at: new Date(NOW - 2 * HOUR).toISOString(),
    ...overrides,
  };
}

describe("flavor and price model", () => {
  it("keeps all 11 flavors and all 7 price ranges", () => {
    assert.deepEqual(
      FLAVORS.map((flavor) => flavor.name),
      ["Cool Mint", "Peppermint", "Spearmint", "Wintergreen", "Menthol", "Original", "Citrus", "Coffee", "Cinnamon", "Classic", "Smooth"]
    );
    assert.deepEqual(
      [...PRICE_RANGES],
      ["$6 - $7", "$7 - $8", "$8 - $9", "$9 - $10", "$10 - $12", "$12 - $14", "$14+"]
    );
    assert.equal(PRICE_TIERS.length, PRICE_RANGES.length);
  });

  it("uses range midpoints and resolves legacy free-text prices", () => {
    assert.equal(priceTier("$6 - $7")?.mid, 6.5);
    assert.equal(priceTier("$14+")?.mid, 14);
    assert.equal(priceTier("$8.49")?.range, "$8 - $9");
    assert.equal(priceTier("ask inside"), null);
    assert.equal(priceTier(null), null);
  });
});

describe("stock status", () => {
  it("maps every report to explicit columns", () => {
    assert.deepEqual(reportToFields("in_stock"), { availability: "in_stock", carries: true });
    assert.deepEqual(reportToFields("limited"), { availability: "limited", carries: true });
    assert.deepEqual(reportToFields("out_of_stock"), { availability: "out_of_stock", carries: true });
    assert.deepEqual(reportToFields("not_carried"), { availability: "out_of_stock", carries: false });
  });

  it("only treats a store as not carrying when nothing is on the shelf", () => {
    assert.ok(isNotCarried({ availability: "out_of_stock", carries: false }));
    assert.ok(isNotCarried({ availability: null, carries: false }));
    assert.ok(!isNotCarried({ availability: "in_stock", carries: false }));
    assert.ok(!isNotCarried({ availability: "out_of_stock", carries: null }));
    assert.equal(stockKey(pin({ availability: null })), "unknown");
  });

  it("calls a sighting fresh only when stock was seen within a day", () => {
    assert.ok(isFresh(pin(), NOW));
    assert.ok(!isFresh(pin({ created_at: new Date(NOW - 30 * HOUR).toISOString() }), NOW));
    assert.ok(
      isFresh(
        pin({
          created_at: new Date(NOW - 300 * HOUR).toISOString(),
          last_verified_at: new Date(NOW - HOUR).toISOString(),
        }),
        NOW
      )
    );
    assert.ok(!isFresh(pin({ availability: "out_of_stock" }), NOW));
    assert.ok(!isFresh(pin({ availability: null }), NOW));
  });
});

describe("a store that doesn't carry it", () => {
  const closed = pin({ availability: "out_of_stock", carries: false });

  it("shows no price and matches no flavor, even if older reports left some on the row", () => {
    const flavor = flavorByName("Citrus")!;
    const view = toPinView(closed, { now: NOW, flavor, userLocation: null });
    assert.equal(view.stock, "not_carried");
    assert.equal(view.tier, null);
    assert.equal(view.matchesFlavor, false);
    assert.equal(toPinView(pin(), { now: NOW, flavor, userLocation: null }).matchesFlavor, true);
  });

  it("is left out of the price pulse", () => {
    const pulse = computePricePulse([closed, pin({ id: "p2", price: "$10 - $12" })], () => "Mission");
    assert.equal(pulse.priced, 1);
    assert.equal(pulse.avg, 11);
    assert.equal(pulse.neighborhoods[0].count, 1);
  });
});

describe("price pulse", () => {
  it("averages midpoints and never names an out-of-stock store as cheapest", () => {
    const pulse = computePricePulse(
      [
        pin({ id: "a", price: "$6 - $7", availability: "out_of_stock" }),
        pin({ id: "b", price: "$8 - $9" }),
        pin({ id: "c", price: "$12 - $14" }),
        pin({ id: "d", price: null }),
      ],
      (entry) => (entry.id === "c" ? "Marina" : "Mission")
    );
    assert.equal(pulse.priced, 3);
    assert.equal(pulse.avg, (6.5 + 8.5 + 13) / 3);
    assert.equal(pulse.cheapest?.id, "b");
    assert.equal(pulse.cheapestNeighborhood?.name, "Mission");
    assert.deepEqual(pulse.neighborhoods.map((hood) => [hood.name, hood.count, hood.priced]), [
      ["Mission", 3, 2],
      ["Marina", 1, 1],
    ]);
  });
});

describe("parsePinInput", () => {
  it("accepts the original payload unchanged", () => {
    const parsed = parsePinInput({
      name: " Corner Mart ",
      address: "500 Castro St",
      lat: 37.76,
      lng: -122.43,
      price: "$8 - $9",
      availability: "in_stock",
      flavors: "Cool Mint, Citrus",
      notes: "",
    });
    assert.ok(parsed.ok);
    assert.equal(parsed.value.name, "Corner Mart");
    assert.equal(parsed.value.notes, undefined);
    assert.equal(parsed.value.price, "$8 - $9");
    assert.equal(parsed.value.carries, true);
  });

  it("rejects a missing name and unknown availability", () => {
    assert.deepEqual(parsePinInput({ lat: 1, lng: 2 }), { ok: false, error: "name is required" });
    assert.equal(parsePinInput({ name: "A", availability: "plenty" }).ok, false);
    assert.equal(parsePinInput(null).ok, false);
  });

  it("drops impossible coordinates", () => {
    const parsed = parsePinInput({ name: "A", lat: 137, lng: "x" });
    assert.ok(parsed.ok);
    assert.equal(parsed.value.lat, undefined);
    assert.equal(parsed.value.lng, undefined);
  });

  it("never stores a price or flavors on a doesn't-carry report", () => {
    const parsed = parsePinInput({
      name: "Nope Liquor",
      lat: 37.75,
      lng: -122.43,
      carries: false,
      price: "$7 - $8",
      flavors: "Citrus",
    });
    assert.ok(parsed.ok);
    assert.equal(parsed.value.availability, "out_of_stock");
    assert.equal(parsed.value.carries, false);
    assert.equal(parsed.value.price, undefined);
    assert.equal(parsed.value.flavors, undefined);
  });

  it("trusts stock on the shelf over a contradictory carries flag", () => {
    const parsed = parsePinInput({ name: "A", availability: "limited", carries: false, price: "$7 - $8" });
    assert.ok(parsed.ok);
    assert.equal(parsed.value.carries, true);
    assert.equal(parsed.value.price, "$7 - $8");
  });
});

describe("sample preview data", () => {
  const samples = buildSamplePins(NOW);

  it("flags every row and every history entry as sample data", () => {
    assert.ok(samples.length > 0);
    for (const sample of samples) {
      assert.equal(sample.sample, true);
      assert.match(sample.id, /^sample-\d+$/);
      assert.ok(sample.address?.endsWith("(sample)"));
      assert.ok(sample.notes?.startsWith("Sample entry"));
      for (const entry of buildSampleCheckins(sample.id, NOW)) assert.equal(entry.sample, true);
    }
    assert.match(SAMPLE_DATA_LABEL, /^Sample Preview Data/);
  });

  it("uses invented store names that match no real store in the OSM seed", () => {
    const real = new Set(seed.candidates.map((lead) => normalizeStoreName(lead.name)));
    for (const sample of samples) {
      assert.ok(!real.has(normalizeStoreName(sample.name)), `${sample.name} is a real store name`);
    }
  });

  it("only uses known flavors and price ranges", () => {
    for (const sample of samples) {
      for (const name of parseFlavors(sample.flavors)) assert.ok(flavorByName(name), name);
      if (sample.price) assert.ok((PRICE_RANGES as readonly string[]).includes(sample.price));
    }
  });
});
