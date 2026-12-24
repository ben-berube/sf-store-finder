import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { DELETE as leaveGroup } from "@/app/api/groups/[id]/members/me/route";
import { GET as getGroup } from "@/app/api/groups/[id]/route";
import { POST as joinGroup } from "@/app/api/groups/join/route";
import { GET as listGroups, POST as createGroup } from "@/app/api/groups/route";
import { GET as getCheckins, POST as postCheckin } from "@/app/api/pins/[id]/checkins/route";
import { PUT as putPin } from "@/app/api/pins/[id]/route";
import { GET as getPins, POST as postPin } from "@/app/api/pins/route";
import { GET as getMe, PATCH as patchMe } from "@/app/api/scouts/me/route";
import { POST as postScout } from "@/app/api/scouts/route";
import { PATCH as patchVisit } from "@/app/api/visits/[id]/route";
import { POST as postVisit } from "@/app/api/visits/route";
import { GET as getWrapped } from "@/app/api/wrapped/route";
import { POST as postStories } from "@/app/api/wrapped/stories/route";
import type { GroupDetail, GroupSummary } from "@/lib/groups";
import { hashToken } from "@/lib/server/scouts-repo";
import type { Scout } from "@/lib/scouts";
import type { CheckIn, Pin } from "@/lib/types";
import type { Visit } from "@/lib/visits";
import { sfDayKey } from "@/lib/walks";
import type { WrappedData, WrappedStory } from "@/lib/wrapped";
import { closeDatabase, resetDatabase, run } from "./support/postgres";

const STORE = { name: "Mission Corner Market", address: "2400 Mission St", lat: 37.7586, lng: -122.4189 };
/** About 0.47 mi north of the store, straight line. */
const HOME = { lat: 37.7654, lng: -122.4189 };
const MINUTE = 60_000;

function call(method: string, body?: unknown, token?: string, url = "http://localhost/api"): NextRequest {
  return new NextRequest(url, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
}

function withId(id: string) {
  return { params: Promise.resolve({ id }) };
}

let nextIp = 1;

async function newScout(): Promise<{ token: string; scout: Scout }> {
  const request = call("POST");
  request.headers.set("x-forwarded-for", `10.0.0.${nextIp++}`);
  const response = await postScout(request);
  assert.equal(response.status, 201);
  return (await response.json()) as { token: string; scout: Scout };
}

async function dropPin(token?: string, body: Record<string, unknown> = {}): Promise<Pin> {
  const response = await postPin(call("POST", { ...STORE, availability: "in_stock", ...body }, token));
  assert.equal(response.status, 201);
  return (await response.json()) as Pin;
}

async function visit(token: string, pinId: string, extra: Record<string, unknown> = {}) {
  return postVisit(
    call("POST", { pin_id: pinId, kind: "checkin", position: { lat: STORE.lat, lng: STORE.lng, accuracy: 12 }, ...extra }, token)
  );
}

before(async () => {
  process.env.POSTGRES_URL = "postgres://pglite.test/zap";
  await resetDatabase();
});

after(async () => {
  await closeDatabase();
});

describe("preview mode", () => {
  it("refuses accounts, visits, groups and Wrapped without a database", async () => {
    const saved = process.env.POSTGRES_URL;
    delete process.env.POSTGRES_URL;
    try {
      for (const response of [
        await postScout(call("POST")),
        await getMe(call("GET")),
        await listGroups(call("GET")),
        await getWrapped(call("GET")),
      ]) {
        assert.equal(response.status, 503);
      }
    } finally {
      process.env.POSTGRES_URL = saved;
    }
  });
});

describe("scout accounts without sign-in", () => {
  it("issues a device key and a generated handle, and stores only the key's hash", async () => {
    const { token, scout } = await newScout();
    assert.match(token, /^zap_[A-Za-z0-9_-]{43}$/);
    assert.match(scout.handle, /^[A-Z][a-z]+ [A-Za-z ]+ \d{2}$/);
    const rows = await run("SELECT token_hash FROM scouts WHERE id = $1", [scout.id]);
    assert.equal(rows[0].token_hash, hashToken(token));
    assert.notEqual(rows[0].token_hash, token);

    const me = await getMe(call("GET", undefined, token));
    assert.equal(me.status, 200);
    const body = (await me.json()) as { scout: Scout; stats: { points: number; miles: { day: number } } };
    assert.equal(body.scout.id, scout.id);
    assert.equal(body.stats.points, 0);
    assert.equal(body.stats.miles.day, 0);
  });

  it("limits how many accounts one address can create in an hour", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) {
      const request = call("POST");
      request.headers.set("x-forwarded-for", "203.0.113.9");
      statuses.push((await postScout(request)).status);
    }
    assert.deepEqual(statuses.slice(0, 20), Array(20).fill(201));
    assert.equal(statuses[20], 429);
  });

  it("answers 401 to an unknown or malformed key", async () => {
    assert.equal((await getMe(call("GET"))).status, 401);
    assert.equal((await getMe(call("GET", undefined, "zap_" + "x".repeat(43)))).status, 401);
    const malformed = new NextRequest("http://localhost/api", { headers: { authorization: "Bearer nope" } });
    assert.equal((await getMe(malformed)).status, 401);
  });

  it("renames, refuses taken handles regardless of case, and validates", async () => {
    const a = await newScout();
    const b = await newScout();
    const renamed = await patchMe(call("PATCH", { handle: "  Karl   the Fog " }, a.token));
    assert.equal(renamed.status, 200);
    assert.equal(((await renamed.json()) as { scout: Scout }).scout.handle, "Karl the Fog");

    const taken = await patchMe(call("PATCH", { handle: "karl THE fog" }, b.token));
    assert.equal(taken.status, 409);
    assert.equal(((await taken.json()) as { code: string }).code, "HANDLE_TAKEN");

    assert.equal((await patchMe(call("PATCH", { handle: "x" }, b.token))).status, 400);
    assert.equal((await patchMe(call("PATCH", { handle: "<script>" }, b.token))).status, 400);
    assert.equal((await patchMe(call("PATCH", { handle: "Sample" }, b.token))).status, 400);
  });
});

describe("contributions credit their scout", () => {
  beforeEach(async () => {
    await run("DELETE FROM pins");
  });

  it("credits the pin, its first check-in and later check-ins and edits", async () => {
    const pinner = await newScout();
    const checker = await newScout();
    const pin = await dropPin(pinner.token);
    assert.equal(pin.scout_id, pinner.scout.id);
    assert.equal(pin.scout_handle, pinner.scout.handle);

    const listed = ((await (await getPins()).json()) as Pin[]).find((p) => p.id === pin.id);
    assert.equal(listed?.scout_handle, pinner.scout.handle);

    const checkin = await postCheckin(call("POST", { availability: "limited" }, checker.token), withId(pin.id));
    assert.equal(checkin.status, 201);
    const result = (await checkin.json()) as { pin: Pin; checkin: CheckIn };
    assert.equal(result.checkin.scout_handle, checker.scout.handle);
    assert.equal(result.pin.scout_handle, pinner.scout.handle, "the pin stays credited to whoever dropped it");

    await putPin(call("PUT", { ...STORE, availability: "out_of_stock" }, checker.token), withId(pin.id));

    const history = (await (await getCheckins(call("GET"), withId(pin.id))).json()) as CheckIn[];
    assert.deepEqual(
      history.map((entry) => [entry.availability, entry.scout_handle]),
      [
        ["out_of_stock", checker.scout.handle],
        ["limited", checker.scout.handle],
        ["in_stock", pinner.scout.handle],
      ]
    );
  });

  it("still saves anonymous contributions, uncredited", async () => {
    const pin = await dropPin();
    assert.equal(pin.scout_id, null);
    assert.equal(pin.scout_handle, null);
  });
});

describe("visits, points and miles walked", () => {
  let pin: Pin;
  let scout: { token: string; scout: Scout };

  beforeEach(async () => {
    await run("DELETE FROM visits");
    await run("DELETE FROM pins");
    scout = await newScout();
    pin = await dropPin();
  });

  it("refuses a visit from away from the store", async () => {
    const response = await postVisit(
      call("POST", { pin_id: pin.id, kind: "checkin", position: { ...HOME, accuracy: 10 } }, scout.token)
    );
    assert.equal(response.status, 422);
    const body = (await response.json()) as { code: string; meters_away: number };
    assert.equal(body.code, "NOT_AT_STORE");
    assert.ok(body.meters_away > 700);
  });

  it("credits the walk from the trip start at a walking pace, and stores no trip coordinates", async () => {
    const response = await visit(scout.token, pin.id, { trip_start: { ...HOME, at: Date.now() - 20 * MINUTE } });
    assert.equal(response.status, 201);
    const { visit: saved } = (await response.json()) as { visit: Visit };
    assert.equal(saved.walk_status, "counted");
    // 0.47 mi straight x 4/pi.
    assert.ok(saved.miles > 0.55 && saved.miles < 0.65, String(saved.miles));
    assert.equal(saved.points, 15, "10 for the visit + 5 for a first visit");

    const columns = (await run("SELECT column_name FROM information_schema.columns WHERE table_name = 'visits'")).map(
      (row) => String(row.column_name)
    );
    assert.ok(!columns.some((name) => /start|trip|user_lat|user_lng/.test(name)));

    const me = (await (await getMe(call("GET", undefined, scout.token))).json()) as {
      stats: { points: number; visits: number; miles: { day: number; week: number; year: number; lastSeven: unknown[] } };
    };
    assert.equal(me.stats.points, 15);
    assert.equal(me.stats.miles.day, saved.miles);
    assert.equal(me.stats.miles.week, saved.miles);
    assert.equal(me.stats.miles.year, saved.miles);
    assert.equal(me.stats.miles.lastSeven.length, 7);
  });

  it("does not count a leg covered faster than walking, but still counts the visit", async () => {
    const response = await visit(scout.token, pin.id, { trip_start: { ...HOME, at: Date.now() - 2 * MINUTE } });
    const { visit: saved } = (await response.json()) as { visit: Visit };
    assert.equal(saved.walk_status, "too_fast");
    assert.equal(saved.miles, 0);
    assert.equal(saved.points, 15);
  });

  it("awards visit points once per store per day, and the first-visit bonus once ever", async () => {
    const first = (await (await visit(scout.token, pin.id)).json()) as { visit: Visit };
    const second = (await (await visit(scout.token, pin.id)).json()) as { visit: Visit };
    assert.equal(first.visit.points, 15);
    assert.equal(second.visit.points, 0);

    // Yesterday's visit: today's is worth the base points only.
    await run("UPDATE visits SET sf_day = sf_day - 1, created_at = created_at - interval '1 day'");
    const nextDay = (await (await visit(scout.token, pin.id)).json()) as { visit: Visit };
    assert.equal(nextDay.visit.points, 10);
  });

  it("gives the new-pin bonus only to the scout who just dropped the pin", async () => {
    const own = await dropPin(scout.token, { name: "Fresh Pin Market" });
    const response = await postVisit(
      call("POST", { pin_id: own.id, kind: "pin", position: { lat: STORE.lat, lng: STORE.lng } }, scout.token)
    );
    assert.equal(((await response.json()) as { visit: Visit }).visit.points, 25);

    const other = await newScout();
    const theirs = await postVisit(
      call("POST", { pin_id: own.id, kind: "pin", position: { lat: STORE.lat, lng: STORE.lng } }, other.token)
    );
    assert.equal(((await theirs.json()) as { visit: Visit }).visit.points, 15);
  });

  it("logs bought flavors on the visit only, never on the store", async () => {
    const { visit: saved } = (await (await visit(scout.token, pin.id)).json()) as { visit: Visit };
    const response = await patchVisit(call("PATCH", { flavors: ["cool mint", "Citrus", "Cool Mint"] }, scout.token), withId(saved.id));
    assert.equal(response.status, 200);
    assert.equal(((await response.json()) as { visit: Visit }).visit.flavors, "Cool Mint, Citrus");
    const [store] = await run("SELECT flavors FROM pins WHERE id = $1", [pin.id]);
    assert.equal(store.flavors, null);

    assert.equal((await patchVisit(call("PATCH", { flavors: ["Bubblegum"] }, scout.token), withId(saved.id))).status, 400);
    const stranger = await newScout();
    assert.equal(
      (await patchVisit(call("PATCH", { flavors: ["Citrus"] }, stranger.token), withId(saved.id))).status,
      404
    );
  });
});

describe("Zyn groups", () => {
  beforeEach(async () => {
    await run("DELETE FROM zyn_groups");
    await run("DELETE FROM visits");
    await run("DELETE FROM pins");
  });

  it("lets anyone create, list, join by code and see the leaderboard update with points", async () => {
    const ana = await newScout();
    const ben = await newScout();
    const pin = await dropPin();

    const created = await createGroup(call("POST", { name: "Mission Mints" }, ana.token));
    assert.equal(created.status, 201);
    const { group } = (await created.json()) as { group: GroupSummary };
    assert.match(group.code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal(group.members, 1);

    const dupe = await createGroup(call("POST", { name: "mission mints" }, ben.token));
    assert.equal(dupe.status, 409);

    const listed = (await (await listGroups(call("GET", undefined, ben.token))).json()) as { groups: GroupSummary[] };
    assert.equal(listed.groups[0].name, "Mission Mints");
    assert.equal(listed.groups[0].joined, false);

    // Points earned before joining don't count for the group.
    await visit(ben.token, pin.id);
    const joined = await joinGroup(call("POST", { code: group.code.toLowerCase().replace(/(...)/, "$1-") }, ben.token));
    assert.equal(joined.status, 201);
    let detail = ((await joined.json()) as { group: GroupDetail }).group;
    assert.deepEqual(
      detail.leaderboard.map((m) => [m.handle, m.points]),
      [
        [ana.scout.handle, 0],
        [ben.scout.handle, 0],
      ]
    );

    await run("UPDATE visits SET sf_day = sf_day - 1, created_at = created_at - interval '1 day'");
    await visit(ben.token, pin.id);
    await visit(ana.token, pin.id);
    await visit(ana.token, pin.id);

    detail = ((await (await getGroup(call("GET", undefined, ana.token), withId(group.id))).json()) as { group: GroupDetail }).group;
    assert.deepEqual(
      detail.leaderboard.map((m) => [m.handle, m.points, m.rank]),
      [
        [ana.scout.handle, 15, 1],
        [ben.scout.handle, 10, 2],
      ]
    );
    assert.equal(detail.points, 25);
    assert.equal(detail.rank, 1);
    assert.equal(detail.groupCount, 1);
    assert.equal(detail.joined, true);

    const again = await joinGroup(call("POST", { id: group.id }, ben.token));
    assert.equal(again.status, 200);
    assert.equal(((await again.json()) as { already_member: boolean }).already_member, true);

    assert.equal((await leaveGroup(call("DELETE", undefined, ben.token), withId(group.id))).status, 200);
    detail = ((await (await getGroup(call("GET"), withId(group.id))).json()) as { group: GroupDetail }).group;
    assert.equal(detail.members, 1);
  });

  it("ranks groups by their members' points", async () => {
    const a = await newScout();
    const b = await newScout();
    const pin = await dropPin();
    await createGroup(call("POST", { name: "Fog Walkers" }, a.token));
    await createGroup(call("POST", { name: "Sunset Tins" }, b.token));
    await visit(b.token, pin.id);
    const { groups } = (await (await listGroups(call("GET"))).json()) as { groups: GroupSummary[] };
    assert.deepEqual(
      groups.map((g) => [g.name, g.points, g.rank]),
      [
        ["Sunset Tins", 15, 1],
        ["Fog Walkers", 0, 2],
      ]
    );
    const searched = (await (await listGroups(call("GET", undefined, undefined, "http://localhost/api/groups?q=fog"))).json()) as {
      groups: GroupSummary[];
    };
    assert.deepEqual(searched.groups.map((g) => [g.name, g.rank]), [["Fog Walkers", 2]]);
  });

  it("rejects unknown codes, bad names and a sixth group", async () => {
    const scout = await newScout();
    assert.equal((await joinGroup(call("POST", { code: "ZZZZZZ" }, scout.token))).status, 404);
    assert.equal((await joinGroup(call("POST", { code: "nope" }, scout.token))).status, 400);
    assert.equal((await createGroup(call("POST", { name: "x" }, scout.token))).status, 400);
    assert.equal((await createGroup(call("POST", { name: "No Account" }))).status, 401);
    for (let i = 1; i <= 5; i++) {
      assert.equal((await createGroup(call("POST", { name: `Group ${i}` }, scout.token))).status, 201);
    }
    const sixth = await createGroup(call("POST", { name: "Group 6" }, scout.token));
    assert.equal(sixth.status, 409);
    assert.equal(((await sixth.json()) as { code: string }).code, "TOO_MANY_GROUPS");
  });
});

describe("Zyn Wrapped", () => {
  const realFetch = globalThis.fetch;

  after(() => {
    globalThis.fetch = realFetch;
    delete process.env.XAI_API_KEY;
  });

  async function seedYear(scoutId: string, pinId: string) {
    const rows: Array<[string, string | null, number]> = [
      ["2026-01-14T20:00:00Z", "Cool Mint", 0.6],
      ["2026-01-20T03:30:00Z", "Citrus", 0],
      ["2026-03-02T18:00:00Z", null, 0.3],
      ["2026-07-04T22:00:00Z", "Cool Mint, Wintergreen", 1.2],
    ];
    for (const [at, flavors, miles] of rows) {
      await run(
        `INSERT INTO visits (scout_id, pin_id, store_name, store_lat, store_lng, kind, miles, walk_status, points, flavors, sf_day, created_at)
         VALUES ($1, $2, $3, $4, $5, 'checkin', $6, 'counted', 10, $7, $8::date, $9::timestamptz)`,
        [scoutId, pinId, STORE.name, STORE.lat, STORE.lng, miles, flavors, sfDayKey(Date.parse(at)), at]
      );
    }
  }

  it("builds the year by month with constellations and flavors, and labels stories as made up", async () => {
    await run("DELETE FROM visits");
    const scout = await newScout();
    const pin = await dropPin();
    await seedYear(scout.scout.id, pin.id);

    const response = await getWrapped(call("GET", undefined, scout.token, "http://localhost/api/wrapped?year=2026"));
    assert.equal(response.status, 200);
    const { wrapped } = (await response.json()) as { wrapped: WrappedData };
    assert.equal(wrapped.totals.visits, 4);
    assert.equal(wrapped.totals.miles, 2.1);
    assert.deepEqual(wrapped.topFlavor, { name: "Cool Mint", count: 2 });
    assert.deepEqual(
      wrapped.months.map((m) => m.visits.length),
      [2, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0]
    );
    // 03:30 UTC on Jan 20 is the evening of Jan 19 in San Francisco: still January.
    assert.equal(wrapped.months[0].stars.length, 1);
    assert.equal(wrapped.months[0].stars[0].visits, 2);
    assert.match(wrapped.months[0].constellation ?? "", /^The Citrus|^The Cool Mint/);
    assert.equal(wrapped.stories.length, 0);

    // Grok writes two acceptable stories and one that talks about prices: that one is replaced.
    process.env.XAI_API_KEY = "test-key";
    const sent: Array<{ model: string; input: Array<{ content: unknown }>; store: boolean }> = [];
    const urls: string[] = [];
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      urls.push(String(url));
      sent.push(JSON.parse(String(init?.body)));
      return new Response(
        JSON.stringify({
          output_text: JSON.stringify({
            stories: [
              { month: 1, story: "You strolled into Mission Corner Market and a sea lion in sunglasses asked you to judge a poetry slam. You picked Cool Mint as the winner." },
              { month: 3, story: "Legend has it you found the price of everything was $2 that day, and the fog applauded." },
              { month: 7, story: "On the Fourth of July a cable car with opinions followed you to the door, humming. You shared some Wintergreen with it and it purred like a cat." },
            ],
          }),
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }) as typeof fetch;

    const storiesResponse = await postStories(call("POST", { year: 2026 }, scout.token));
    assert.equal(storiesResponse.status, 200);
    const { stories, label } = (await storiesResponse.json()) as { stories: WrappedStory[]; label: string };
    assert.equal(label, "Made-up story · fiction");
    assert.deepEqual(
      stories.map((s) => [s.month, s.source]),
      [
        [1, "grok"],
        [3, "template"],
        [7, "grok"],
      ]
    );
    assert.doesNotMatch(stories[1].text, /\$|price/i);
    assert.equal(sent.length, 1);
    assert.equal(urls[0], "https://api.x.ai/v1/responses");
    assert.match(String(sent[0].input[0].content), /never mention prices/);
    assert.equal(sent[0].model, "grok-4.7");
    assert.equal(sent[0].store, false);

    // Cached: Wrapped now includes them without asking Grok again.
    globalThis.fetch = (async () => {
      throw new Error("should not be called");
    }) as typeof fetch;
    const again = (await (await getWrapped(call("GET", undefined, scout.token, "http://localhost/api/wrapped?year=2026"))).json()) as {
      wrapped: WrappedData;
    };
    assert.equal(again.wrapped.stories.length, 3);
    const cachedAgain = await postStories(call("POST", { year: 2026 }, scout.token));
    assert.equal(((await cachedAgain.json()) as { stories: WrappedStory[] }).stories.length, 3);
  });

  it("falls back to template stories when Grok is unreachable", async () => {
    await run("DELETE FROM visits");
    const scout = await newScout();
    const pin = await dropPin();
    await seedYear(scout.scout.id, pin.id);
    process.env.XAI_API_KEY = "test-key";
    globalThis.fetch = (async () => new Response("upstream down", { status: 502 })) as typeof fetch;
    const { stories } = (await (await postStories(call("POST", { year: 2026 }, scout.token))).json()) as {
      stories: WrappedStory[];
    };
    assert.equal(stories.length, 3);
    assert.ok(stories.every((s) => s.source === "template" && s.text.includes(STORE.name)));
  });

  it("rejects future years", async () => {
    const scout = await newScout();
    const response = await getWrapped(call("GET", undefined, scout.token, "http://localhost/api/wrapped?year=2999"));
    assert.equal(response.status, 400);
  });
});
