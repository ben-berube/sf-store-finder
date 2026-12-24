import { sql, withScoutSchema } from "@/lib/db";
import {
  MAX_GROUPS_PER_SCOUT,
  generateGroupCode,
  type GroupDetail,
  type GroupMember,
  type GroupSummary,
} from "@/lib/groups";
import { isUniqueViolation } from "./scouts-repo";

/*
 * A member's group score is the points of their visits made since they joined
 * that group, so joining a group can't import points earned elsewhere.
 */

interface SummaryRow {
  id: string;
  name: string;
  code: string;
  created_at: string;
  members: number;
  points: number;
  rank: number;
  joined: boolean | null;
}

function toSummary(row: SummaryRow, withJoined: boolean): GroupSummary {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    created_at: new Date(row.created_at).toISOString(),
    members: Number(row.members),
    points: Number(row.points),
    rank: Number(row.rank),
    ...(withJoined ? { joined: Boolean(row.joined) } : {}),
  };
}

/** Every group with its total and rank. Ranks are over all groups, before any search filter. */
export async function listGroups(options: {
  scoutId: string | null;
  query?: string;
  limit?: number;
}): Promise<GroupSummary[]> {
  const pattern = options.query ? `%${options.query.replace(/[\\%_]/g, "\\$&")}%` : null;
  return withScoutSchema(async () => {
    const { rows } = await sql`
      WITH totals AS (
        SELECT g.id, g.name, g.code, g.created_at,
          (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id)::int AS members,
          COALESCE((
            SELECT SUM(v.points) FROM group_members m
            JOIN visits v ON v.scout_id = m.scout_id AND v.created_at >= m.joined_at
            WHERE m.group_id = g.id
          ), 0)::int AS points
        FROM zyn_groups g
      ),
      ranked AS (
        SELECT *, RANK() OVER (ORDER BY points DESC)::int AS rank FROM totals
      )
      SELECT r.*,
        EXISTS (
          SELECT 1 FROM group_members m WHERE m.group_id = r.id AND m.scout_id = ${options.scoutId}::uuid
        ) AS joined
      FROM ranked r
      WHERE ${pattern}::text IS NULL OR r.name ILIKE ${pattern}::text OR r.code = upper(${options.query ?? ""})
      ORDER BY joined DESC, r.points DESC, r.created_at ASC
      LIMIT ${options.limit ?? 50}
    `;
    return (rows as SummaryRow[]).map((row) => toSummary(row, options.scoutId !== null));
  });
}

export async function groupDetail(id: string, scoutId: string | null): Promise<GroupDetail | null> {
  return withScoutSchema(async () => {
    const all = await listGroupsById(scoutId);
    const summary = all.find((group) => group.id === id);
    if (!summary) return null;
    const { rows } = await sql`
      SELECT s.id AS scout_id, s.handle, m.joined_at,
        COALESCE(SUM(v.points), 0)::int AS points,
        COUNT(v.id) FILTER (WHERE v.points > 0)::int AS visits
      FROM group_members m
      JOIN scouts s ON s.id = m.scout_id
      LEFT JOIN visits v ON v.scout_id = m.scout_id AND v.created_at >= m.joined_at
      WHERE m.group_id = ${id}
      GROUP BY s.id, s.handle, m.joined_at
      ORDER BY points DESC, m.joined_at ASC
    `;
    let rank = 0;
    let previous: number | null = null;
    const leaderboard: GroupMember[] = (
      rows as Array<Omit<GroupMember, "rank">>
    ).map((row, index) => {
      const points = Number(row.points);
      if (points !== previous) rank = index + 1;
      previous = points;
      return {
        scout_id: row.scout_id,
        handle: row.handle,
        joined_at: new Date(row.joined_at).toISOString(),
        points,
        visits: Number(row.visits),
        rank,
      };
    });
    return { ...summary, groupCount: all.length, leaderboard };
  });
}

async function listGroupsById(scoutId: string | null): Promise<GroupSummary[]> {
  return listGroups({ scoutId, limit: 10_000 });
}

export type CreateGroupResult =
  | { ok: true; group: GroupSummary }
  | { ok: false; reason: "name_taken" | "too_many" };

export async function createGroup(scoutId: string, name: string): Promise<CreateGroupResult> {
  return withScoutSchema(async () => {
    if ((await membershipCount(scoutId)) >= MAX_GROUPS_PER_SCOUT) return { ok: false, reason: "too_many" };
    for (let attempt = 0; ; attempt += 1) {
      try {
        const { rows } = await sql`
          WITH created AS (
            INSERT INTO zyn_groups (name, code, created_by)
            VALUES (${name}, ${generateGroupCode()}, ${scoutId})
            RETURNING id, name, code, created_at
          ),
          joined AS (
            INSERT INTO group_members (group_id, scout_id) SELECT id, ${scoutId} FROM created
            RETURNING group_id
          )
          SELECT created.*, (SELECT COUNT(*) FROM joined)::int AS members, 0 AS points,
            (SELECT COUNT(*) + 1 FROM zyn_groups)::int AS rank, TRUE AS joined
          FROM created
        `;
        return { ok: true, group: toSummary(rows[0] as SummaryRow, true) };
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        const taken = await sql`SELECT 1 FROM zyn_groups WHERE lower(name) = lower(${name})`;
        if (taken.rows.length > 0) return { ok: false, reason: "name_taken" };
        if (attempt >= 6) throw error;
      }
    }
  });
}

async function membershipCount(scoutId: string): Promise<number> {
  const { rows } = await sql`SELECT COUNT(*)::int AS count FROM group_members WHERE scout_id = ${scoutId}`;
  return Number((rows[0] as { count: number }).count);
}

export type JoinResult =
  | { ok: true; groupId: string; alreadyMember: boolean }
  | { ok: false; reason: "not_found" | "too_many" };

export async function joinGroup(
  scoutId: string,
  target: { id: string } | { code: string }
): Promise<JoinResult> {
  return withScoutSchema(async () => {
    const found =
      "id" in target
        ? await sql`SELECT id FROM zyn_groups WHERE id = ${target.id}`
        : await sql`SELECT id FROM zyn_groups WHERE code = ${target.code}`;
    const groupId = (found.rows[0] as { id: string } | undefined)?.id;
    if (!groupId) return { ok: false, reason: "not_found" };
    const existing = await sql`
      SELECT 1 FROM group_members WHERE group_id = ${groupId} AND scout_id = ${scoutId}
    `;
    if (existing.rows.length > 0) return { ok: true, groupId, alreadyMember: true };
    if ((await membershipCount(scoutId)) >= MAX_GROUPS_PER_SCOUT) return { ok: false, reason: "too_many" };
    await sql`
      INSERT INTO group_members (group_id, scout_id) VALUES (${groupId}, ${scoutId})
      ON CONFLICT DO NOTHING
    `;
    return { ok: true, groupId, alreadyMember: false };
  });
}

export async function leaveGroup(scoutId: string, groupId: string): Promise<boolean> {
  return withScoutSchema(async () => {
    const { rows } = await sql`
      DELETE FROM group_members WHERE group_id = ${groupId} AND scout_id = ${scoutId} RETURNING group_id
    `;
    return rows.length > 0;
  });
}
