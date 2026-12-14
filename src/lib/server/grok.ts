const DEFAULT_BASE_URL = "https://api.x.ai/v1";
const DEFAULT_MODEL = "grok-4.7";
const TIMEOUT_MS = 15_000;

/** Server-only: the xAI key never goes to the browser. `null` turns voice notes off. */
export function xaiKey(): string | null {
  return process.env.XAI_API_KEY?.trim() || null;
}

export function xaiModel(): string {
  return process.env.XAI_MODEL?.trim() || DEFAULT_MODEL;
}

function xaiBaseUrl(): string {
  return (process.env.XAI_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export class GrokError extends Error {}

interface ResponsesOutput {
  type?: string;
  content?: Array<{ type?: string; text?: string; refusal?: string }>;
}

function outputText(body: unknown): string | null {
  const data = body as { output?: ResponsesOutput[]; output_text?: unknown } | null;
  if (typeof data?.output_text === "string") return data.output_text;
  for (const item of data?.output ?? []) {
    if (item.type !== "message") continue;
    const part = item.content?.find((entry) => entry.type === "output_text");
    if (typeof part?.text === "string") return part.text;
  }
  return null;
}

/**
 * One structured-output call to the xAI Responses API. Returns the parsed JSON;
 * the caller still has to validate it.
 */
export async function grokStructured({
  system,
  user,
  schemaName,
  schema,
}: {
  system: string;
  user: string;
  schemaName: string;
  schema: object;
}): Promise<unknown> {
  const key = xaiKey();
  if (!key) throw new GrokError("XAI_API_KEY is not set");

  const response = await fetch(`${xaiBaseUrl()}/responses`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: xaiModel(),
      input: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      text: { format: { type: "json_schema", name: schemaName, schema, strict: true } },
      reasoning: { effort: "low" },
      store: false,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new GrokError(`xAI answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }

  const text = outputText(await response.json());
  if (text === null) throw new GrokError("xAI response had no output text");
  try {
    return JSON.parse(text);
  } catch {
    throw new GrokError("xAI output was not JSON");
  }
}
