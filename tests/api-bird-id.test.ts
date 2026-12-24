import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { NextRequest } from "next/server";
import { GET as getBirdId, POST as postBirdId } from "@/app/api/bird-id/route";
import {
  BIRD_ID_RATE_LIMIT,
  BIRD_SCHEMA,
  MAX_PHOTO_CHARS,
  checkPhoto,
  normalizeBirdResult,
  statesPreciseAge,
} from "@/lib/server/bird-id";
import { createRateLimiter } from "@/lib/server/rate-limit";
import { responseText } from "@/lib/server/xai";
import type { BirdId } from "@/lib/bird/types";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8U";

const MODEL_OUTPUT = {
  bird_found: true,
  image_quality: "good",
  image_issues: [],
  species: {
    common_name: "White-crowned Sparrow",
    scientific_name: "Zonotrichia leucophrys",
    confidence: "high",
    field_marks: ["Bold black and white crown stripes", "Pink-orange bill", "Plain gray breast"],
  },
  alternatives: [
    {
      common_name: "Golden-crowned Sparrow",
      scientific_name: "Zonotrichia atricapilla",
      distinguishing: "Yellow forecrown and a dark bill",
    },
  ],
  age: {
    age_class: "adult",
    plumage: "breeding",
    confidence: "medium",
    cues: ["Crisp black and white crown stripes rather than brown and tan", "Clean gray face"],
    limits: "Adults look the same from their second year on.",
  },
};

interface Call {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

const calls: Call[] = [];
let respond: () => Response = () => xaiReply(MODEL_OUTPUT);

function xaiReply(output: unknown): Response {
  return Response.json({
    id: "resp_test",
    output: [
      { type: "reasoning", summary: [] },
      {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: JSON.stringify(output) }],
      },
    ],
  });
}

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  calls.push({
    url: String(input instanceof Request ? input.url : input),
    headers: new Headers(init?.headers),
    body: JSON.parse(String(init?.body ?? "{}")),
  });
  return Promise.resolve(respond());
}

let ipCounter = 0;
async function identify(body: unknown, ip = `10.0.0.${++ipCounter}`) {
  const response = await postBirdId(
    new NextRequest("http://localhost/api/bird-id", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return {
    status: response.status,
    body: (await response.json()) as { result?: BirdId; error?: string; code?: string },
  };
}

describe("/api/bird-id", () => {
  before(() => {
    mock.method(globalThis, "fetch", fakeFetch);
    mock.method(console, "error", () => undefined);
  });
  beforeEach(() => {
    process.env.XAI_API_KEY = "test-key";
    process.env.XAI_BASE_URL = "https://xai.test/v1/";
    delete process.env.XAI_BIRD_MODEL;
    calls.length = 0;
    respond = () => xaiReply(MODEL_OUTPUT);
  });
  afterEach(() => {
    delete process.env.XAI_API_KEY;
    delete process.env.XAI_BASE_URL;
  });
  after(() => mock.restoreAll());

  it("says whether bird ID is set up, without revealing the key", async () => {
    const on = await (await getBirdId()).json();
    assert.deepEqual(on, { enabled: true });
    delete process.env.XAI_API_KEY;
    assert.deepEqual(await (await getBirdId()).json(), { enabled: false });
  });

  it("answers 503 without a key and never calls xAI", async () => {
    delete process.env.XAI_API_KEY;
    const { status, body } = await identify({ photo: PHOTO });
    assert.equal(status, 503);
    assert.equal(body.code, "NO_BIRD_KEY");
    assert.equal(calls.length, 0);
  });

  it("refuses anything that is not a photo data URL", async () => {
    for (const bad of [
      "not json",
      {},
      { photo: 42 },
      { photo: "https://example.com/bird.jpg" },
      { photo: "data:image/gif;base64,R0lGOD" },
      { photo: "data:image/jpeg;base64,<script>" },
      { photo: "data:image/jpeg;base64," + "A".repeat(MAX_PHOTO_CHARS) },
    ]) {
      const { status } = await identify(bad);
      assert.equal(status, 400, JSON.stringify(bad).slice(0, 60));
    }
    assert.equal(calls.length, 0);
  });

  it("returns the species and an age class with its cues", async () => {
    const { status, body } = await identify({ photo: PHOTO });
    assert.equal(status, 200);
    assert.equal(body.result?.species?.commonName, "White-crowned Sparrow");
    assert.equal(body.result?.species?.scientificName, "Zonotrichia leucophrys");
    assert.deepEqual(body.result?.age, {
      ageClass: "adult",
      plumage: "breeding",
      confidence: "medium",
      cues: MODEL_OUTPUT.age.cues,
      limits: MODEL_OUTPUT.age.limits,
    });
    assert.equal(body.result?.alternatives[0].commonName, "Golden-crowned Sparrow");
  });

  it("sends the photo to Grok vision with the key, a strict schema and no storage", async () => {
    await identify({ photo: PHOTO });
    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.equal(call.url, "https://xai.test/v1/responses");
    assert.equal(call.headers.get("authorization"), "Bearer test-key");
    assert.equal(call.body.model, "grok-4.7");
    assert.equal(call.body.store, false);
    assert.deepEqual(call.body.text, {
      format: { type: "json_schema", name: "bird_id", schema: BIRD_SCHEMA, strict: true },
    });
    const [system, user] = call.body.input as { role: string; content: unknown }[];
    assert.equal(system.role, "system");
    assert.match(String(system.content), /Never estimate an age in years/);
    assert.equal(user.role, "user");
    assert.deepEqual((user.content as unknown[])[0], {
      type: "input_image",
      image_url: PHOTO,
      detail: "high",
    });

    process.env.XAI_BIRD_MODEL = "grok-vision-next";
    await identify({ photo: PHOTO });
    assert.equal(calls[1].body.model, "grok-vision-next");
  });

  it("answers 502 when xAI fails or returns something unusable", async () => {
    for (const reply of [
      () => new Response("overloaded", { status: 500 }),
      () => Response.json({ output: [] }),
      () => Response.json({ output_text: "not json" }),
      () => xaiReply({ hello: "world" }),
    ]) {
      respond = reply;
      const { status, body } = await identify({ photo: PHOTO });
      assert.equal(status, 502);
      assert.equal(body.error, "Couldn't identify that one right now. Try again in a moment.");
    }
  });

  it("limits how often one client can ask", async () => {
    const ip = "203.0.113.9";
    for (let i = 0; i < BIRD_ID_RATE_LIMIT; i++)
      assert.equal((await identify({ photo: PHOTO }, ip)).status, 200);
    assert.equal((await identify({ photo: PHOTO }, ip)).status, 429);
    assert.equal((await identify({ photo: PHOTO }, "203.0.113.10")).status, 200);
  });
});

describe("age honesty rules", () => {
  const withAge = (age: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    normalizeBirdResult({ ...MODEL_OUTPUT, ...extra, age: { ...MODEL_OUTPUT.age, ...age } });

  it("drops cues that state an age in years, months or weeks", () => {
    const result = withAge({
      cues: ["About 2 years old", "aged ~3", "three months old", "Gray nape", "a few weeks out of the nest"],
      limits: "Probably 5 years old.",
    });
    assert.deepEqual(result.age?.cues, ["Gray nape"]);
    assert.equal(result.age?.limits, "A photo shows plumage stage, not an exact age.");
    for (const fine of ["First-year plumage", "Second-year molt limit", "Yellow gape flange"]) {
      assert.equal(statesPreciseAge(fine), false, fine);
    }
  });

  it("turns an age class with no visible cue into unknown", () => {
    const result = withAge({ cues: [], confidence: "high", plumage: "breeding" });
    assert.equal(result.age?.ageClass, "unknown");
    assert.equal(result.age?.plumage, "none");
    assert.equal(result.age?.confidence, "low");
    const onlyYears = withAge({ cues: ["10 years old"] });
    assert.equal(onlyYears.age?.ageClass, "unknown");
  });

  it("keeps plumage words only where they fit the class", () => {
    assert.equal(withAge({ age_class: "juvenile", plumage: "breeding" }).age?.plumage, "none");
    assert.equal(withAge({ age_class: "immature", plumage: "eclipse" }).age?.plumage, "none");
    assert.equal(withAge({ age_class: "adult", plumage: "first_year" }).age?.plumage, "none");
    assert.equal(withAge({ age_class: "immature", plumage: "first_year" }).age?.plumage, "first_year");
    assert.equal(withAge({ age_class: "adult", plumage: "eclipse" }).age?.plumage, "eclipse");
  });

  it("falls back to unknown for values outside the schema", () => {
    const result = withAge({ age_class: "elderly", confidence: "certain", limits: "" });
    assert.equal(result.age?.ageClass, "unknown");
    assert.equal(result.age?.confidence, "low");
    assert.match(String(result.age?.limits), /doesn't show the features/);
  });

  it("reports no species and no age when there is no bird", () => {
    const result = normalizeBirdResult({
      ...MODEL_OUTPUT,
      bird_found: false,
      image_issues: ["Only a fence post"],
    });
    assert.deepEqual(result, {
      birdFound: false,
      species: null,
      alternatives: [],
      age: null,
      imageQuality: "good",
      imageIssues: ["Only a fence post"],
    });
  });

  it("does not claim high species confidence from a poor photo", () => {
    assert.equal(withAge({}, { image_quality: "poor" }).species?.confidence, "medium");
  });

  it("removes the top pick and duplicates from the alternatives", () => {
    const result = normalizeBirdResult({
      ...MODEL_OUTPUT,
      alternatives: [
        { common_name: "white-crowned sparrow", scientific_name: "", distinguishing: "" },
        MODEL_OUTPUT.alternatives[0],
        MODEL_OUTPUT.alternatives[0],
      ],
    });
    assert.deepEqual(
      result.alternatives.map((alt) => alt.commonName),
      ["Golden-crowned Sparrow"],
    );
  });
});

describe("helpers", () => {
  it("checks photos", () => {
    assert.deepEqual(checkPhoto({ photo: PHOTO }), { ok: true, photo: PHOTO });
    assert.equal(checkPhoto(null).ok, false);
  });

  it("reads the model's text from either response shape", () => {
    assert.equal(responseText({ output_text: "{}" }), "{}");
    assert.equal(responseText({ output: [{ content: [{ type: "output_text", text: "[1]" }] }] }), "[1]");
    assert.equal(responseText({ output: [{ content: "x" }] }), null);
    assert.equal(responseText(null), null);
  });

  it("rate limits per key in fixed windows", () => {
    const allow = createRateLimiter({ limit: 2, windowMs: 1000 });
    assert.deepEqual(
      [allow("a", 0), allow("a", 10), allow("a", 20), allow("b", 20), allow("a", 1000)],
      [true, true, false, true, true],
    );
  });
});
