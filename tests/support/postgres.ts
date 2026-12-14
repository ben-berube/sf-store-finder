/**
 * Stand-in for `@vercel/postgres` under `node --test`: the same `sql` tagged
 * template, run against PGlite, which is Postgres itself compiled to
 * WebAssembly. Queries, constraints, casts and error codes are the real ones.
 */
import { PGlite } from "@electric-sql/pglite";

let database: PGlite | null = null;
let schemaLocked = false;

async function connection(): Promise<PGlite> {
  database ??= new PGlite();
  await database.waitReady;
  return database;
}

export async function sql(strings: TemplateStringsArray, ...values: unknown[]) {
  const text = strings.reduce((query, part, index) => `${query}$${index}${part}`);
  if (schemaLocked && /^\s*(CREATE|ALTER|DROP)\b/i.test(text)) {
    throw Object.assign(new Error("must be owner of table pins"), { code: "42501" });
  }
  const result = await (await connection()).query<Record<string, unknown>>(text, values);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
}

/** Runs plain SQL, bypassing the app: for arranging and inspecting state. */
export async function run(text: string, values: unknown[] = []): Promise<Record<string, unknown>[]> {
  return (await (await connection()).query<Record<string, unknown>>(text, values)).rows;
}

/** Drops everything the app creates. */
export async function resetDatabase(): Promise<void> {
  await (await connection()).exec(
    "DROP TABLE IF EXISTS wrapped_stories, group_members, zyn_groups, visits, pin_checkins, pins, scouts CASCADE;"
  );
}

/** Makes the connection behave like a role that may read and write rows but not change the schema. */
export function lockSchema(locked: boolean): void {
  schemaLocked = locked;
}

export async function closeDatabase(): Promise<void> {
  await database?.close();
  database = null;
}
