import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { GET as getVoice, POST as postVoice } from "@/app/api/voice-parse/route";
import {
  EMPTY_EXTRACTION,
  TRANSCRIPT_MAX,
  VOICE_SCHEMA,
  isEmptyExtraction,
  normalizeSpoken,
  parseTranscript,
  spokenNumbers,
  verifyExtraction,
  type VoiceExtraction,
} from "@/lib/voice-parse";

const EXAMPLE = "7-Eleven on Market, they had cool mint and citrus 6mg, about seven bucks";

/** What a careful model returns for EXAMPLE. */
const FAITHFUL = {
  store: { name: "7-Eleven", quote: "7-Eleven" },
  location_hint: { text: "Market", quote: "on Market" },
  stock: { value: "in_stock", quote: "they had" },
  price: { amount: 7, quote: "about seven bucks" },
  flavors: [
    { name: "Cool Mint", quote: "cool mint" },
    { name: "Citrus", quote: "citrus 6mg" },
  ],
  strength: { mg: 6, quote: "6mg" },
  other_notes: [],
};

const NOTHING = {
  store: null,
  location_hint: null,
  stock: null,
  price: null,
  flavors: [],
  strength: null,
  other_notes: [],
};

describe("spoken numbers", () => {
  it("reads digits, dollar amounts and number words", () => {
    assert.deepEqual(spokenNumbers("about seven bucks"), [7]);
    assert.deepEqual(spokenNumbers("$7.50 a tin"), [7.5]);
    assert.deepEqual(spokenNumbers("6mg"), [6]);
    assert.deepEqual(spokenNumbers("twenty five"), [25]);
    assert.deepEqual(spokenNumbers("no price here"), []);
  });

  it("reads dollars-and-cents and halves", () => {
    assert.ok(spokenNumbers("seven fifty").includes(7.5));
    assert.ok(spokenNumbers("six ninety nine").includes(6.99));
    assert.ok(spokenNumbers("six and a half").includes(6.5));
    assert.ok(spokenNumbers("8 25").includes(8.25));
  });

  it("normalizes case, punctuation and curly quotes", () => {
    assert.equal(normalizeSpoken("7-Eleven, they’re OUT. $7.50."), "7 eleven theyre out $7.50");
  });
});

describe("transcript validation", () => {
  it("collapses whitespace and rejects empty or long notes", () => {
    assert.equal(parseTranscript("  cool \n mint  "), "cool mint");
    assert.equal(parseTranscript("   "), null);
    assert.equal(parseTranscript(42), null);
    assert.equal(parseTranscript("x".repeat(TRANSCRIPT_MAX + 1)), null);
  });
});

describe("grounding check", () => {
  it("keeps everything a faithful extraction of the example says", () => {
    const result = verifyExtraction(FAITHFUL, EXAMPLE);
    assert.deepEqual(result, {
      name: "7-Eleven",
      locationHint: "Market",
      status: "in_stock",
      price: { range: "$7 - $8", amount: 7 },
      flavors: ["Cool Mint", "Citrus"],
      strength: "6mg",
      notes: "6mg",
      dropped: [],
    } satisfies VoiceExtraction);
  });

  it("drops a flavor, price, strength and stock the speaker never said", () => {
    const transcript = "Walgreens on Castro, they had cool mint";
    const result = verifyExtraction(
      {
        store: { name: "Walgreens", quote: "Walgreens" },
        location_hint: { text: "Castro", quote: "on Castro" },
        stock: { value: "in_stock", quote: "they had" },
        price: { amount: 7, quote: "seven bucks" },
        flavors: [
          { name: "Cool Mint", quote: "cool mint" },
          { name: "Wintergreen", quote: "wintergreen" },
        ],
        strength: { mg: 6, quote: "6mg" },
        other_notes: [{ quote: "cash only" }],
      },
      transcript
    );
    assert.equal(result.name, "Walgreens");
    assert.equal(result.status, "in_stock");
    assert.deepEqual(result.flavors, ["Cool Mint"]);
    assert.equal(result.price, null);
    assert.equal(result.strength, null);
    assert.equal(result.notes, null);
    assert.equal(result.dropped.length, 4);
  });

  it("never turns a vague 'mint' into a specific flavor", () => {
    const transcript = "they had mint";
    const asCoolMint = verifyExtraction({ ...NOTHING, flavors: [{ name: "Cool Mint", quote: "mint" }] }, transcript);
    assert.deepEqual(asCoolMint.flavors, []);
    assert.equal(asCoolMint.dropped.length, 1);
    const asSaid = verifyExtraction({ ...NOTHING, flavors: [{ name: "Mint", quote: "mint" }] }, transcript);
    assert.deepEqual(asSaid.flavors, ["Mint"]);
  });

  it("drops a price that is not the number in its quote, or outside the tiers", () => {
    const transcript = "about seven bucks";
    const wrong = verifyExtraction({ ...NOTHING, price: { amount: 8, quote: "about seven bucks" } }, transcript);
    assert.equal(wrong.price, null);
    const cheap = verifyExtraction({ ...NOTHING, price: { amount: 3, quote: "three bucks" } }, "three bucks");
    assert.equal(cheap.price, null);
    const cents = verifyExtraction({ ...NOTHING, price: { amount: 9.5, quote: "nine fifty" } }, "nine fifty a tin");
    assert.deepEqual(cents.price, { range: "$9 - $10", amount: 9.5 });
  });

  it("drops a store name the quote does not support", () => {
    const result = verifyExtraction({ ...NOTHING, store: { name: "Walgreens", quote: "on Market" } }, EXAMPLE);
    assert.equal(result.name, null);
    const spelled = verifyExtraction(
      { ...NOTHING, store: { name: "7-Eleven", quote: "seven eleven" } },
      "seven eleven on market"
    );
    assert.equal(spelled.name, "7-Eleven");
  });

  it("leaves everything empty when the note says nothing about the pin", () => {
    const result = verifyExtraction(NOTHING, "hello there");
    assert.deepEqual(result, EMPTY_EXTRACTION);
    assert.ok(isEmptyExtraction(result));
  });

  it("keeps price and flavors out of a store that doesn't carry Zyn", () => {
    const transcript = "the Shell on Fell doesn't sell Zyn, they said maybe cool mint next week for seven";
    const result = verifyExtraction(
      {
        ...NOTHING,
        stock: { value: "not_carried", quote: "doesn't sell Zyn" },
        price: { amount: 7, quote: "for seven" },
        flavors: [{ name: "Cool Mint", quote: "cool mint" }],
      },
      transcript
    );
    assert.equal(result.status, "not_carried");
    assert.equal(result.price, null);
    assert.deepEqual(result.flavors, []);
  });

  it("writes other details as the speaker's own words, without repeats", () => {
    const transcript = "running low, behind the counter, about seven bucks";
    const result = verifyExtraction(
      {
        ...NOTHING,
        stock: { value: "limited", quote: "running low" },
        price: { amount: 7, quote: "about seven bucks" },
        other_notes: [{ quote: "behind the counter." }, { quote: "about seven bucks" }, { quote: "made up detail" }],
      },
      transcript
    );
    assert.equal(result.notes, "behind the counter");
  });

  it("survives malformed model output", () => {
    assert.deepEqual(verifyExtraction(null, EXAMPLE), EMPTY_EXTRACTION);
    assert.deepEqual(verifyExtraction("nope", EXAMPLE), EMPTY_EXTRACTION);
    const odd = verifyExtraction({ ...NOTHING, flavors: "Cool Mint", price: { amount: "7", quote: "seven" } }, EXAMPLE);
    assert.deepEqual(odd.flavors, []);
    assert.equal(odd.price, null);
  });
});

interface Call {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

const calls: Call[] = [];
let respond: (call: Call) => Response;

function grokAnswer(payload: unknown): Response {
  return Response.json({
    id: "resp_test",
    output: [
      { type: "reasoning", summary: [] },
      { type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(payload) }] },
    ],
  });
}

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const call = {
    url: String(input instanceof Request ? input.url : input),
    headers: new Headers(init?.headers),
    body: JSON.parse(String(init?.body ?? "{}")),
  };
  calls.push(call);
  return Promise.resolve(respond(call));
}

let ip = 0;
async function ask(transcript: unknown, from = `10.0.0.${++ip}`) {
  const response = await postVoice(
    new Request("http://localhost/api/voice-parse", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": from },
      body: JSON.stringify({ transcript }),
    })
  );
  return {
    status: response.status,
    body: (await response.json()) as { extraction?: VoiceExtraction; error?: string; code?: string },
  };
}

describe("/api/voice-parse", () => {
  const saved = { ...process.env };

  before(() => {
    mock.method(globalThis, "fetch", fakeFetch);
    mock.method(console, "error", () => undefined);
  });
  after(() => mock.restoreAll());

  beforeEach(() => {
    calls.length = 0;
    respond = () => grokAnswer(FAITHFUL);
    process.env.XAI_API_KEY = "xai-test-key";
    delete process.env.XAI_VOICE_MODEL;
    delete process.env.XAI_BASE_URL;
  });
  afterEach(() => {
    for (const key of ["XAI_API_KEY", "XAI_VOICE_MODEL", "XAI_BASE_URL"]) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it("says whether voice notes are available", async () => {
    assert.deepEqual(await getVoice().json(), { enabled: true });
    delete process.env.XAI_API_KEY;
    assert.deepEqual(await getVoice().json(), { enabled: false });
  });

  it("answers 503 without a key and never calls xAI", async () => {
    delete process.env.XAI_API_KEY;
    const { status, body } = await ask(EXAMPLE);
    assert.equal(status, 503);
    assert.equal(body.code, "NO_VOICE_KEY");
    assert.equal(calls.length, 0);
  });

  it("refuses empty or overlong notes", async () => {
    for (const transcript of ["", "   ", null, 7, "x".repeat(TRANSCRIPT_MAX + 1)]) {
      const { status } = await ask(transcript);
      assert.equal(status, 400);
    }
    assert.equal(calls.length, 0);
  });

  it("turns the example note into verified pin fields", async () => {
    const { status, body } = await ask(EXAMPLE);
    assert.equal(status, 200);
    assert.equal(body.extraction?.status, "in_stock");
    assert.deepEqual(body.extraction?.price, { range: "$7 - $8", amount: 7 });
    assert.deepEqual(body.extraction?.flavors, ["Cool Mint", "Citrus"]);
    assert.equal(body.extraction?.notes, "6mg");
  });

  it("asks xAI for strict structured output with the key server-side", async () => {
    await ask(EXAMPLE);
    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.equal(call.url, "https://api.x.ai/v1/responses");
    assert.equal(call.headers.get("authorization"), "Bearer xai-test-key");
    assert.equal(call.body.model, "grok-4.7");
    assert.equal(call.body.store, false);
    assert.deepEqual(call.body.reasoning, { effort: "low" });
    assert.deepEqual(call.body.text, {
      format: { type: "json_schema", name: "pin_note", schema: VOICE_SCHEMA, strict: true },
    });
    const input = call.body.input as Array<{ role: string; content: unknown }>;
    assert.equal(input[0].role, "system");
    const [part] = input[1].content as Array<{ type: string; text: string }>;
    assert.equal(part.type, "input_text");
    assert.match(part.text, /7-Eleven on Market/);
  });

  it("honors XAI_VOICE_MODEL and XAI_BASE_URL", async () => {
    process.env.XAI_VOICE_MODEL = "grok-4.3";
    process.env.XAI_BASE_URL = "http://proxy.test/v1/";
    await ask(EXAMPLE);
    assert.equal(calls[0].url, "http://proxy.test/v1/responses");
    assert.equal(calls[0].body.model, "grok-4.3");
  });

  it("strips what an over-eager model invents", async () => {
    respond = () =>
      grokAnswer({
        ...FAITHFUL,
        flavors: [...FAITHFUL.flavors, { name: "Wintergreen", quote: "wintergreen" }],
        price: { amount: 8, quote: "about seven bucks" },
      });
    const { status, body } = await ask(EXAMPLE);
    assert.equal(status, 200);
    assert.deepEqual(body.extraction?.flavors, ["Cool Mint", "Citrus"]);
    assert.equal(body.extraction?.price, null);
    assert.equal(body.extraction?.dropped.length, 2);
  });

  it("answers 502 when xAI fails or returns something unreadable", async () => {
    respond = () => new Response("overloaded", { status: 500 });
    assert.equal((await ask(EXAMPLE)).status, 502);
    respond = () =>
      Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: "not json" }] }] });
    assert.equal((await ask(EXAMPLE)).status, 502);
    respond = () => Response.json({ output: [] });
    const { status, body } = await ask(EXAMPLE);
    assert.equal(status, 502);
    assert.equal(body.error, "Couldn't read that note right now. Fill in the form below.");
  });

  it("limits one client to 20 notes a minute", async () => {
    const results = [];
    for (let i = 0; i < 21; i++) results.push((await ask(EXAMPLE, "203.0.113.9")).status);
    assert.deepEqual(results.slice(0, 20), Array(20).fill(200));
    assert.equal(results[20], 429);
    assert.equal((await ask(EXAMPLE, "203.0.113.10")).status, 200);
  });
});
