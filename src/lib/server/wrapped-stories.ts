import { sql, withScoutSchema } from "@/lib/db";
import {
  STORY_MAX,
  isAcceptableStory,
  templateStory,
  type StoryPrompt,
  type WrappedStory,
} from "@/lib/wrapped";
import { XAI_DEFAULT_MODEL, xaiKey, xaiStructured } from "./xai";

/*
 * Made-up visit stories for Zyn Wrapped, written by Grok (xAI) on the server.
 * The key never reaches the browser. Every story is checked so it cannot read
 * like a store fact, and anything missing or rejected falls back to a template.
 */

const TIMEOUT_MS = 20_000;

export function storiesConfigured(): boolean {
  return Boolean(xaiKey());
}

function storyModel(): string {
  return process.env.XAI_STORY_MODEL?.trim() || XAI_DEFAULT_MODEL;
}

export const STORY_SYSTEM_PROMPT = [
  "You write short, playful, obviously made-up stories for a San Francisco app's year-in-review.",
  "Each story is about the user (second person, \"you\") visiting a real convenience store to buy nicotine pouches.",
  "The stories are fiction and must read as fiction: include at least one impossible, whimsical element",
  "(talking fog, sea lions, cable cars with opinions, parrots, the moon).",
  "Rules: never mention prices, money, deals, stock levels, shelves, strengths or milligrams;",
  "never describe the store's staff, owners or customers, or anything that could be mistaken for a fact about the store;",
  "never mention health claims; keep it kind and PG; 2 to 3 sentences, under 300 characters;",
  "you may mention the flavor the user bought, the neighborhood, the weekday and the time of day.",
].join(" ");

const SCHEMA = {
  type: "object",
  properties: {
    stories: {
      type: "array",
      items: {
        type: "object",
        properties: {
          month: { type: "integer" },
          story: { type: "string" },
        },
        required: ["month", "story"],
        additionalProperties: false,
      },
    },
  },
  required: ["stories"],
  additionalProperties: false,
} as const;

function promptFor(prompts: readonly StoryPrompt[]): string {
  const lines = prompts.map((p) =>
    JSON.stringify({
      month: p.month,
      month_name: p.monthName,
      store: p.store,
      neighborhood: p.hood,
      weekday: p.weekday,
      time_of_day: p.timeOfDay,
      flavors_bought: p.flavors,
    })
  );
  return `Write one story per visit. Return the month number with each story.\n${lines.join("\n")}`;
}

/** Asks Grok for one story per prompt. Returns only stories that pass the fiction filter. */
export async function grokStories(prompts: readonly StoryPrompt[]): Promise<Map<number, string>> {
  const accepted = new Map<number, string>();
  if (!xaiKey() || prompts.length === 0) return accepted;
  try {
    const parsed = (await xaiStructured({
      model: storyModel(),
      system: STORY_SYSTEM_PROMPT,
      content: [{ type: "input_text", text: promptFor(prompts) }],
      schemaName: "wrapped_stories",
      schema: SCHEMA,
      reasoningEffort: "low",
      timeoutMs: TIMEOUT_MS,
    })) as { stories?: Array<{ month?: unknown; story?: unknown }> } | null;
    const wanted = new Set(prompts.map((p) => p.month));
    for (const entry of parsed?.stories ?? []) {
      if (typeof entry.month !== "number" || !wanted.has(entry.month) || accepted.has(entry.month)) continue;
      if (isAcceptableStory(entry.story)) accepted.set(entry.month, entry.story.trim().slice(0, STORY_MAX));
    }
  } catch {
    // Timeouts, network errors and malformed JSON fall back to templates.
  }
  return accepted;
}

export async function cachedStories(scoutId: string, year: number): Promise<WrappedStory[]> {
  return withScoutSchema(async () => {
    const { rows } = await sql`
      SELECT month, visit_id, story, source FROM wrapped_stories
      WHERE scout_id = ${scoutId} AND year = ${year}
      ORDER BY month
    `;
    return (rows as Array<{ month: number; visit_id: string; story: string; source: WrappedStory["source"] }>).map(
      (row) => ({ month: Number(row.month), visitId: row.visit_id, text: row.story, source: row.source })
    );
  });
}

/**
 * Stories for every prompt: cached ones are reused while their visit still
 * exists; missing ones are written (Grok, else template) and cached.
 */
export async function ensureStories(
  scoutId: string,
  year: number,
  prompts: readonly StoryPrompt[]
): Promise<WrappedStory[]> {
  const cached = new Map((await cachedStories(scoutId, year)).map((story) => [story.month, story]));
  const missing = prompts.filter((p) => cached.get(p.month)?.visitId !== p.visitId);
  if (missing.length > 0) {
    const written = await grokStories(missing);
    for (const prompt of missing) {
      const grok = written.get(prompt.month);
      const story: WrappedStory = {
        month: prompt.month,
        visitId: prompt.visitId,
        text: grok ?? templateStory(prompt),
        source: grok ? "grok" : "template",
      };
      cached.set(prompt.month, story);
      await sql`
        INSERT INTO wrapped_stories (scout_id, year, month, visit_id, story, source)
        VALUES (${scoutId}, ${year}, ${story.month}, ${story.visitId}, ${story.text}, ${story.source})
        ON CONFLICT (scout_id, year, month)
        DO UPDATE SET visit_id = EXCLUDED.visit_id, story = EXCLUDED.story, source = EXCLUDED.source, created_at = now()
      `;
    }
  }
  return prompts.map((p) => cached.get(p.month)!).filter(Boolean);
}
