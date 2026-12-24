import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Visit } from "@/lib/visits";
import {
  UNLOGGED_STAR,
  buildWrapped,
  constellationName,
  isAcceptableStory,
  storyPrompts,
  templateStory,
  timeOfDay,
  wrappedWindow,
} from "@/lib/wrapped";

function visit(overrides: Partial<Visit> & Pick<Visit, "created_at">): Visit {
  return {
    id: overrides.id ?? `v-${overrides.created_at}`,
    pin_id: "pin-a",
    store_name: "Mission Corner Market",
    store_lat: 37.7586,
    store_lng: -122.4189,
    kind: "checkin",
    miles: 0.5,
    walk_status: "counted",
    points: 10,
    flavors: null,
    ...overrides,
  };
}

const hood = () => "Mission";

describe("Wrapped window", () => {
  it("opens December 1 and stays open through January for the year that ended", () => {
    assert.deepEqual(wrappedWindow(Date.UTC(2026, 11, 1, 9)), { open: true, year: 2026 });
    assert.deepEqual(wrappedWindow(Date.UTC(2027, 0, 20, 20)), { open: true, year: 2026 });
    assert.deepEqual(wrappedWindow(Date.UTC(2026, 10, 30, 20)), { open: false, year: 2026 });
    // 06:00 UTC on Dec 1 is still Nov 30 in San Francisco.
    assert.equal(wrappedWindow(Date.UTC(2026, 11, 1, 6)).open, false);
  });
});

describe("constellations", () => {
  it("puts each store visited in a month on the sky where it is in the city", () => {
    const data = buildWrapped(
      2026,
      [
        visit({ created_at: "2026-05-02T20:00:00Z", flavors: "Citrus" }),
        visit({ created_at: "2026-05-09T20:00:00Z", pin_id: "pin-b", store_name: "North Beach Deli", store_lat: 37.8003, store_lng: -122.41, flavors: "Cool Mint" }),
        visit({ created_at: "2026-05-12T20:00:00Z", flavors: "Citrus" }),
      ],
      hood
    );
    const may = data.months[4];
    assert.equal(may.stars.length, 2);
    const [mission, northBeach] = may.stars;
    assert.ok(northBeach.y < mission.y, "north is up");
    assert.ok(northBeach.x > mission.x, "east is right");
    for (const star of may.stars) {
      assert.ok(star.x >= 0 && star.x <= 1 && star.y >= 0 && star.y <= 1);
    }
    assert.equal(mission.visits, 2);
    assert.equal(mission.flavor, "Citrus");
    assert.notEqual(mission.color, UNLOGGED_STAR);
    // Mission -> North Beach -> Mission is one edge, drawn once.
    assert.deepEqual(may.lines, [[0, 1]]);
    assert.equal(may.constellation, constellationName(2026, 5, "Citrus", ["Mission Corner Market", "North Beach Deli"]));
    assert.match(may.constellation ?? "", /^The Citrus /);
  });

  it("draws an unlogged visit as a white star and keeps empty months empty", () => {
    const data = buildWrapped(2026, [visit({ created_at: "2026-02-10T20:00:00Z" })], hood);
    assert.equal(data.months[1].stars[0].color, UNLOGGED_STAR);
    assert.equal(data.months[1].stars[0].flavor, null);
    assert.equal(data.months[1].constellation?.startsWith("The Wandering "), true);
    assert.equal(data.months[0].constellation, null);
    assert.deepEqual(data.months[0].stars, []);
  });

  it("totals the year and ignores other years", () => {
    const data = buildWrapped(
      2026,
      [
        visit({ created_at: "2026-01-01T09:00:00Z", flavors: "Citrus" }), // Jan 1, 1 AM in SF
        visit({ created_at: "2026-01-01T07:00:00Z" }), // Dec 31, 2025 in SF
        visit({ created_at: "2026-06-01T20:00:00Z", pin_id: "pin-b", flavors: "Citrus, Coffee", miles: 1.25, points: 15 }),
      ],
      hood
    );
    assert.equal(data.totals.visits, 2);
    assert.equal(data.totals.stores, 2);
    assert.equal(data.totals.miles, 1.75);
    assert.equal(data.totals.points, 25);
    assert.equal(data.totals.flavorsLogged, 3);
    assert.deepEqual(data.topFlavor, { name: "Citrus", count: 2 });
    assert.equal(data.busiestMonth, 1);
  });
});

describe("made-up stories", () => {
  const data = buildWrapped(
    2026,
    [
      visit({ id: "a", created_at: "2026-03-07T04:30:00Z" }), // Fri Mar 6, 8:30 PM in SF
      visit({ id: "b", created_at: "2026-03-08T18:00:00Z", flavors: "Wintergreen" }),
    ],
    hood
  );

  it("picks the visit with a logged flavor and describes it without facts about the store", () => {
    const [prompt] = storyPrompts(data);
    assert.equal(prompt.visitId, "b");
    assert.equal(prompt.month, 3);
    assert.deepEqual(prompt.flavors, ["Wintergreen"]);
    assert.equal(prompt.hood, "Mission");
    assert.equal(timeOfDay(20), "night");
    assert.equal(timeOfDay(3), "after midnight");
  });

  it("writes templates that always pass the fiction filter", () => {
    for (let i = 0; i < 40; i++) {
      const [prompt] = storyPrompts(data);
      const story = templateStory({ ...prompt, visitId: `visit-${i}`, store: "A Very Long Store Name Market & Deli" });
      assert.ok(isAcceptableStory(story), story);
      assert.ok(story.includes("A Very Long Store Name Market & Deli"));
    }
  });

  it("rejects stories that read like store facts", () => {
    const base = "You walked into the market and a fog bank asked you a riddle about hills and ferries.";
    assert.ok(isAcceptableStory(base));
    for (const fact of [
      " Tins were $7.",
      " The price was right.",
      " They were sold out of mint.",
      " Everything was in stock.",
      " You grabbed the 6mg ones.",
      " The cashier waved.",
      " It was cheap.",
    ]) {
      assert.equal(isAcceptableStory(base + fact), false, fact);
    }
    assert.equal(isAcceptableStory("Too short."), false);
    assert.equal(isAcceptableStory(base.repeat(6)), false);
  });
});
