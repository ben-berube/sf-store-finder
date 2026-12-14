/**
 * Minimal server-only client for xAI's Responses API with strict JSON output.
 * The key comes from `XAI_API_KEY` and never leaves the server.
 */

export const XAI_DEFAULT_BASE_URL = "https://api.x.ai/v1";
export const XAI_DEFAULT_MODEL = "grok-4.7";

export class XaiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "XaiError";
    this.status = status;
  }
}

export function xaiKey(): string | null {
  return process.env.XAI_API_KEY?.trim() || null;
}

export function xaiBaseUrl(): string {
  return (process.env.XAI_BASE_URL?.trim() || XAI_DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export interface XaiStructuredRequest {
  model: string;
  system: string;
  /** User content parts: `{ type: "input_text", text }` or `{ type: "input_image", image_url, detail }`. */
  content: unknown[];
  schemaName: string;
  schema: Record<string, unknown>;
  reasoningEffort: "low" | "medium" | "high";
  timeoutMs: number;
}

export function structuredRequestBody(request: XaiStructuredRequest) {
  return {
    model: request.model,
    input: [
      { role: "system", content: request.system },
      { role: "user", content: request.content },
    ],
    text: {
      format: { type: "json_schema", name: request.schemaName, schema: request.schema, strict: true },
    },
    reasoning: { effort: request.reasoningEffort },
    store: false,
  };
}

/** The text the model wrote, from either the `output_text` shortcut or the output items. */
export function responseText(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const record = data as { output_text?: unknown; output?: unknown };
  if (typeof record.output_text === "string" && record.output_text.trim()) return record.output_text;
  if (!Array.isArray(record.output)) return null;
  for (const item of record.output) {
    const content = (item as { content?: unknown })?.content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      const { type, text } = (part ?? {}) as { type?: unknown; text?: unknown };
      if (type === "output_text" && typeof text === "string") return text;
    }
  }
  return null;
}

export async function xaiStructured(request: XaiStructuredRequest): Promise<unknown> {
  const key = xaiKey();
  if (!key) throw new XaiError("XAI_API_KEY is not set");

  let response: Response;
  try {
    response = await fetch(`${xaiBaseUrl()}/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(structuredRequestBody(request)),
      signal: AbortSignal.timeout(request.timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    throw new XaiError(`xAI request failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    throw new XaiError(`xAI answered ${response.status}: ${detail}`, response.status);
  }

  const text = responseText(await response.json().catch(() => null));
  if (!text) throw new XaiError("xAI returned no output text");
  try {
    return JSON.parse(text);
  } catch {
    throw new XaiError("xAI returned text that is not JSON");
  }
}
