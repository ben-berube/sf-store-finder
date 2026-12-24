import { createHash, randomBytes } from "node:crypto";
import { sql, withScoutSchema } from "@/lib/db";
import { TOKEN_PREFIX, generateHandle, tokenFromHeader, type Scout } from "@/lib/scouts";

const UNIQUE_VIOLATION = "23505";

export function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === UNIQUE_VIOLATION;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

/** Issues a new scout with a generated handle. Only the token's hash is stored. */
export async function createScout(): Promise<{ token: string; scout: Scout }> {
  const token = newToken();
  const tokenHash = hashToken(token);
  for (let attempt = 0; ; attempt += 1) {
    const handle = generateHandle();
    try {
      const scout = await withScoutSchema(async () => {
        const { rows } = await sql`
          INSERT INTO scouts (handle, token_hash) VALUES (${handle}, ${tokenHash})
          RETURNING id, handle, created_at
        `;
        return rows[0] as Scout;
      });
      return { token, scout };
    } catch (error) {
      if (!isUniqueViolation(error) || attempt >= 6) throw error;
    }
  }
}

export async function findScoutByToken(token: string): Promise<Scout | null> {
  return withScoutSchema(async () => {
    const { rows } = await sql`
      UPDATE scouts SET last_seen_at = now()
      WHERE token_hash = ${hashToken(token)}
      RETURNING id, handle, created_at
    `;
    return (rows[0] as Scout | undefined) ?? null;
  });
}

/** The scout behind `Authorization: Bearer …`, or null for anonymous requests. */
export async function scoutFromRequest(request: Request): Promise<Scout | null> {
  const token = tokenFromHeader(request.headers.get("authorization"));
  return token ? findScoutByToken(token) : null;
}

/**
 * Like `scoutFromRequest`, but a failure to look the scout up (for example a
 * database role that can't create the scout tables) never blocks the write it
 * accompanies: the contribution is saved uncredited.
 */
export async function optionalScout(request: Request): Promise<Scout | null> {
  try {
    return await scoutFromRequest(request);
  } catch {
    return null;
  }
}

export type RenameResult = { ok: true; scout: Scout } | { ok: false; taken: true };

export async function renameScout(id: string, handle: string): Promise<RenameResult> {
  try {
    const { rows } = await sql`
      UPDATE scouts SET handle = ${handle} WHERE id = ${id}
      RETURNING id, handle, created_at
    `;
    return { ok: true, scout: rows[0] as Scout };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, taken: true };
    throw error;
  }
}
