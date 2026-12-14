"use client";

import { ChevronLeft, ChevronRight, Copy, Crown, Gift, LogOut, Plus, Search, Share2, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Notify } from "@/hooks/useToasts";
import {
  GROUP_NAME_MAX,
  MAX_GROUPS_PER_SCOUT,
  POINTS_RULES,
  inviteUrl,
  normalizeGroupCode,
  tierFor,
  type GroupDetail,
  type GroupSummary,
} from "@/lib/groups";
import { scoutFetch } from "@/lib/scout-client";
import { cx } from "@/lib/utils";

async function errorOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return body.error ?? `Request failed (${response.status})`;
}

export default function GroupsPanel({
  meId,
  pendingCode,
  onPendingHandled,
  version,
  notify,
}: {
  meId: string | null;
  /** A code from an invite link (`/?group=CODE`), offered for one-tap joining. */
  pendingCode: string | null;
  onPendingHandled: () => void;
  /** Bumped when the scout earns points, so totals refresh. */
  version: number;
  notify: Notify;
}) {
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [code, setCode] = useState(pendingCode ?? "");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const search = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
    scoutFetch(`/api/groups${search}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(await errorOf(response));
        const body = (await response.json()) as { groups: GroupSummary[] };
        if (!cancelled) {
          setGroups(body.groups);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Couldn't load groups");
      });
    return () => {
      cancelled = true;
    };
  }, [query, version, reload]);

  useEffect(() => {
    if (!openId) return;
    let cancelled = false;
    scoutFetch(`/api/groups/${openId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(await errorOf(response));
        const body = (await response.json()) as { group: GroupDetail };
        if (!cancelled) setDetail(body.group);
      })
      .catch((cause: unknown) => {
        if (!cancelled) notify(cause instanceof Error ? cause.message : "Couldn't load the group", "error");
      });
    return () => {
      cancelled = true;
    };
  }, [openId, version, reload, notify]);

  const join = useCallback(
    async (target: { id: string } | { code: string }) => {
      setBusy(true);
      try {
        const response = await scoutFetch("/api/groups/join", { method: "POST", body: JSON.stringify(target) });
        if (!response.ok) throw new Error(await errorOf(response));
        const body = (await response.json()) as { group: GroupDetail; already_member: boolean };
        notify(body.already_member ? `You're already in ${body.group.name}.` : `Joined ${body.group.name}.`, "success");
        setDetail(body.group);
        setOpenId(body.group.id);
        setCode("");
        onPendingHandled();
        setReload((value) => value + 1);
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : "Couldn't join", "error");
      } finally {
        setBusy(false);
      }
    },
    [notify, onPendingHandled]
  );

  const create = async () => {
    setBusy(true);
    try {
      const response = await scoutFetch("/api/groups", { method: "POST", body: JSON.stringify({ name }) });
      if (!response.ok) throw new Error(await errorOf(response));
      const body = (await response.json()) as { group: GroupSummary };
      notify(`Created ${body.group.name}. Share code ${body.group.code} to invite friends.`, "success");
      setName("");
      setOpenId(body.group.id);
      setReload((value) => value + 1);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "Couldn't create the group", "error");
    } finally {
      setBusy(false);
    }
  };

  const leave = async (group: GroupDetail) => {
    setBusy(true);
    try {
      const response = await scoutFetch(`/api/groups/${group.id}/members/me`, { method: "DELETE" });
      if (!response.ok) throw new Error(await errorOf(response));
      notify(`Left ${group.name}.`, "info");
      setOpenId(null);
      setDetail(null);
      setReload((value) => value + 1);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "Couldn't leave", "error");
    } finally {
      setBusy(false);
    }
  };

  if (openId) {
    return detail && detail.id === openId ? (
      <GroupView
        group={detail}
        meId={meId}
        busy={busy}
        onBack={() => {
          setOpenId(null);
          setDetail(null);
        }}
        onJoin={() => void join({ id: detail.id })}
        onLeave={() => void leave(detail)}
        notify={notify}
      />
    ) : (
      <div className="space-y-2">
        <div className="shimmer h-24 rounded-2xl" />
        <div className="shimmer h-40 rounded-2xl" />
      </div>
    );
  }

  const mine = groups?.filter((group) => group.joined) ?? [];
  const others = groups?.filter((group) => !group.joined) ?? [];
  const normalizedCode = normalizeGroupCode(code);

  return (
    <div className="space-y-4">
      <form
        className="well rounded-2xl p-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (normalizedCode) void join({ code: normalizedCode });
        }}
      >
        <label htmlFor="group-code" className="text-xs font-semibold text-ink">
          {pendingCode ? "You were invited to a Zyn group" : "Have a join code?"}
        </label>
        <div className="mt-2 flex gap-2">
          <input
            id="group-code"
            className="input flex-1 font-mono uppercase tracking-[0.3em]"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="K7M2PQ"
            maxLength={8}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
          <button
            type="submit"
            disabled={!normalizedCode || busy}
            className="btn-accent rounded-xl px-4 text-sm font-bold"
          >
            Join
          </button>
        </div>
      </form>

      {mine.length > 0 && (
        <section>
          <p className="eyebrow mb-2">Your groups</p>
          <ul className="space-y-2">
            {mine.map((group) => (
              <li key={group.id}>
                <GroupRow group={group} onOpen={() => setOpenId(group.id)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim().length >= 3) void create();
        }}
      >
        <input
          aria-label="New group name"
          className="input flex-1"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Start a group, e.g. Mission Mints"
          maxLength={GROUP_NAME_MAX}
        />
        <button
          type="submit"
          disabled={name.trim().length < 3 || busy || mine.length >= MAX_GROUPS_PER_SCOUT}
          className="btn-ghost flex items-center gap-1 rounded-xl px-3 text-sm font-semibold"
        >
          <Plus size={15} /> Create
        </button>
      </form>

      <section>
        <div className="mb-2 flex items-center gap-2">
          <p className="eyebrow">All groups · ranked</p>
          <label className="ml-auto flex items-center gap-1.5 rounded-full bg-hover px-2.5 py-1">
            <Search size={12} className="text-ink-faint" />
            <input
              aria-label="Search groups"
              className="w-28 bg-transparent text-xs text-ink outline-none placeholder:text-ink-faint"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
            />
          </label>
        </div>
        {error ? (
          <p className="text-xs text-stock-out-ink">{error}</p>
        ) : groups === null ? (
          <div className="shimmer h-24 rounded-2xl" />
        ) : others.length === 0 ? (
          <p className="px-1 py-4 text-center text-xs text-ink-faint">
            {query ? "No groups match." : "No other groups yet. Start one and share the code."}
          </p>
        ) : (
          <ul className="space-y-2">
            {others.map((group) => (
              <li key={group.id}>
                <GroupRow
                  group={group}
                  onOpen={() => setOpenId(group.id)}
                  action={
                    <button
                      type="button"
                      disabled={busy}
                      onClick={(event) => {
                        event.stopPropagation();
                        void join({ id: group.id });
                      }}
                      className="btn-accent rounded-full px-3.5 py-1.5 text-xs font-bold"
                    >
                      Join
                    </button>
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function GroupRow({ group, onOpen, action }: { group: GroupSummary; onOpen: () => void; action?: React.ReactNode }) {
  const tier = tierFor(group.points);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className="flex items-center gap-3 rounded-2xl border border-line bg-raised p-3 hover:border-line-strong"
    >
      <span className="tnum grid h-9 w-9 flex-none place-items-center rounded-full bg-hover font-mono text-xs font-bold text-ink">
        #{group.rank}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">{group.name}</span>
        <span className="block truncate text-[11px] text-ink-faint">
          {tier.tier.name} · {group.members} {group.members === 1 ? "member" : "members"}
        </span>
      </span>
      <span className="tnum flex-none font-mono text-sm font-bold text-accent-ink">{group.points} pts</span>
      {action ?? <ChevronRight size={16} className="flex-none text-ink-faint" />}
    </div>
  );
}

function GroupView({
  group,
  meId,
  busy,
  onBack,
  onJoin,
  onLeave,
  notify,
}: {
  group: GroupDetail;
  meId: string | null;
  busy: boolean;
  onBack: () => void;
  onJoin: () => void;
  onLeave: () => void;
  notify: Notify;
}) {
  const tier = tierFor(group.points);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const share = async () => {
    const url = inviteUrl(window.location.origin, group.code);
    const text = `Join my Zyn group "${group.name}" on Zap. Code: ${group.code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Zap Zyn group", text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      notify("Invite copied.", "success");
    } catch {
      // Share sheet dismissed.
    }
  };

  return (
    <div className="space-y-4" data-testid="group-view">
      <button
        type="button"
        onClick={onBack}
        className="btn-ghost flex items-center gap-1 rounded-full py-1 pl-2 pr-3 text-xs font-semibold text-ink-dim"
      >
        <ChevronLeft size={14} /> All groups
      </button>

      <header>
        <p className="eyebrow">Zyn group · {tier.tier.name}</p>
        <h3 className="display text-[28px] leading-tight text-ink">{group.name}</h3>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Stat label="Points" value={String(group.points)} />
          <Stat label="Rank" value={`#${group.rank}`} hint={`of ${group.groupCount}`} />
          <Stat label="Members" value={String(group.members)} />
        </div>
        <div className="mt-3">
          <div className="flex justify-between text-[11px] text-ink-faint">
            <span>{tier.tier.name}</span>
            <span>{tier.next ? `${tier.toNext} pts to ${tier.next.name}` : "Top tier"}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-hover">
            <div className="h-full rounded-full bg-accent-fill" style={{ width: `${Math.round(tier.progress * 100)}%` }} />
          </div>
        </div>
      </header>

      {group.joined ? (
        <div className="well flex items-center gap-3 rounded-2xl p-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-ink-faint">Join code</p>
            <p className="tnum font-mono text-2xl font-bold tracking-[0.25em] text-ink">{group.code}</p>
            <p className="text-[10.5px] text-ink-faint">On an iPhone home-screen app, friends type this in Groups.</p>
          </div>
          <button
            type="button"
            onClick={() => void share()}
            className="btn-ghost flex flex-none items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
          >
            {typeof navigator !== "undefined" && "share" in navigator ? <Share2 size={14} /> : <Copy size={14} />}
            Invite
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onJoin}
          disabled={busy}
          className="btn-accent flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold"
        >
          <Users size={16} /> Join {group.name}
        </button>
      )}

      <section>
        <p className="eyebrow mb-2">Leaderboard</p>
        <ol className="space-y-1.5" data-testid="leaderboard">
          {group.leaderboard.map((member) => {
            const me = member.scout_id === meId;
            return (
              <li
                key={member.scout_id}
                className={cx(
                  "flex items-center gap-3 rounded-xl px-3 py-2",
                  me ? "bg-accent-wash shadow-[inset_0_0_0_1px_var(--accent-line)]" : "bg-raised shadow-[inset_0_0_0_1px_var(--line)]"
                )}
              >
                <span className="tnum w-6 flex-none text-center font-mono text-sm font-bold text-ink-dim">
                  {member.rank === 1 && member.points > 0 ? <Crown size={15} className="mx-auto text-amber-ink" /> : member.rank}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">
                    {member.handle}
                    {me && <span className="font-normal text-ink-dim"> (you)</span>}
                  </span>
                  <span className="block text-[11px] text-ink-faint">
                    {member.visits} {member.visits === 1 ? "store visit" : "store visits"} since joining
                  </span>
                </span>
                <span className="tnum flex-none font-mono text-sm font-bold text-accent-ink">{member.points}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="well rounded-2xl p-3">
        <p className="text-xs font-semibold text-ink">How members earn points</p>
        <ul className="mt-1.5 space-y-1">
          {POINTS_RULES.map((rule) => (
            <li key={rule.text} className="flex gap-2 text-[11.5px] text-ink-dim">
              <span className="tnum w-8 flex-none font-mono font-bold text-accent-ink">+{rule.points}</span>
              {rule.text}
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-[11px] text-ink-faint">
          Your location is checked once, when you tap. Only visits after you join count for this group.
        </p>
      </section>

      <section
        className="flex items-start gap-3 rounded-2xl border border-dashed border-line-strong p-3"
        data-testid="rewards-placeholder"
      >
        <Gift size={18} className="mt-0.5 flex-none text-ink-faint" />
        <div>
          <p className="text-xs font-semibold text-ink">Rewards: coming later</p>
          <p className="text-[11.5px] leading-snug text-ink-faint">
            Group rewards for ranking up aren&apos;t built yet. There&apos;s nothing to claim, and points don&apos;t
            expire in the meantime.
          </p>
        </div>
      </section>

      {group.joined &&
        (confirmLeave ? (
          <div className="flex items-center gap-2">
            <p className="flex-1 text-xs text-ink-dim">Leave {group.name}? Your points stay yours.</p>
            <button type="button" onClick={() => setConfirmLeave(false)} className="btn-ghost rounded-xl px-3 py-2 text-xs font-semibold">
              Stay
            </button>
            <button
              type="button"
              onClick={onLeave}
              disabled={busy}
              className="rounded-xl bg-stock-out-wash px-3 py-2 text-xs font-semibold text-stock-out-ink ring-1 ring-inset ring-stock-out"
            >
              Leave
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmLeave(true)}
            className="flex items-center gap-1.5 text-xs font-medium text-ink-faint hover:text-ink-dim"
          >
            <LogOut size={12} /> Leave group
          </button>
        ))}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-raised px-2.5 py-2 shadow-[inset_0_0_0_1px_var(--line)]">
      <p className="eyebrow">{label}</p>
      <p className="tnum font-mono text-lg font-bold text-ink">
        {value}
        {hint && <span className="ml-1 text-[11px] font-normal text-ink-faint">{hint}</span>}
      </p>
    </div>
  );
}
