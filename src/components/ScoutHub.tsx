"use client";

import { Check, Copy, KeyRound, Pencil, Sparkles, Star, Users, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { useNow } from "@/hooks/useNow";
import { useScout } from "@/hooks/useScout";
import type { Notify } from "@/hooks/useToasts";
import { ensureScout, scoutFetch, switchToDeviceKey, updateScout } from "@/lib/scout-client";
import { SCOUT_HANDLE_MAX, normalizeHandle, type Scout } from "@/lib/scouts";
import { cx, timeAgo } from "@/lib/utils";
import type { Visit } from "@/lib/visits";
import { WALK_STATUS_TEXT, formatMiles, type MilesSummary } from "@/lib/walks";
import { NIGHT_STYLE } from "@/lib/night-sky";
import { wrappedWindow } from "@/lib/wrapped";
import { StarDust } from "./Constellation";
import GroupsPanel from "./GroupsPanel";
import MilesCard from "./MilesCard";
import { IconButton } from "./ui";

export type HubTab = "you" | "groups" | "wrapped";

interface Stats {
  points: number;
  visits: number;
  stores: number;
  miles: MilesSummary;
  recent: Visit[];
}

export default function ScoutHub({
  initialTab,
  pendingGroupCode,
  onPendingGroupHandled,
  version,
  preview,
  fullscreen,
  notify,
  onClose,
  onPlayWrapped,
}: {
  initialTab: HubTab;
  pendingGroupCode: string | null;
  onPendingGroupHandled: () => void;
  version: number;
  preview: boolean;
  fullscreen: boolean;
  notify: Notify;
  onClose: () => void;
  onPlayWrapped: (year: number) => void;
}) {
  const scout = useScout();
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    if (!preview) void ensureScout();
  }, [preview]);

  const scoutId = scout.status === "ready" ? scout.scout.id : null;

  useEffect(() => {
    if (!scoutId) return;
    let cancelled = false;
    scoutFetch("/api/scouts/me")
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { scout: Scout; stats: Stats };
        if (cancelled) return;
        setStats(body.stats);
        updateScout(body.scout);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [scoutId, version]);

  const unavailable = preview || scout.status === "unavailable";

  return (
    <motion.div
      className={cx("fixed inset-0 z-50 flex justify-center scrim", fullscreen ? "items-end" : "items-center p-4")}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Scout hub"
        className={cx(
          "glass-solid flex w-full flex-col overflow-hidden",
          fullscreen ? "h-[94dvh] rounded-t-[28px]" : "h-[min(860px,92vh)] max-w-[480px] rounded-[28px]"
        )}
        initial={fullscreen ? { y: "100%" } : { opacity: 0, y: 16, scale: 0.98 }}
        animate={fullscreen ? { y: 0 } : { opacity: 1, y: 0, scale: 1 }}
        exit={fullscreen ? { y: "100%" } : { opacity: 0, y: 12, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 38 }}
      >
        <header className="flex items-center gap-3 px-5 pb-2 pt-4">
          <div className="min-w-0 flex-1">
            <p className="eyebrow">Scout · no sign-in</p>
            <h2 className="display truncate text-[26px] leading-tight text-ink">
              {scout.status === "ready" ? scout.scout.handle : unavailable ? "Scout" : "Setting you up…"}
            </h2>
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <X size={18} />
          </IconButton>
        </header>

        <div className="mx-5 flex gap-1 rounded-2xl bg-sunk p-1" role="tablist">
          {(
            [
              ["you", "You", <Star key="i" size={13} />],
              ["groups", "Groups", <Users key="i" size={13} />],
              ["wrapped", "Wrapped", <Sparkles key="i" size={13} />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cx(
                "flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors",
                tab === id
                  ? "bg-raised text-ink shadow-[inset_0_1px_0_var(--edge),var(--shadow-sm)]"
                  : "text-ink-faint hover:text-ink-dim"
              )}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>

        <div className="thin-scrollbar safe-bottom mt-3 min-h-0 flex-1 overflow-y-auto px-5 pb-6">
          {unavailable ? (
            <div className="well rounded-2xl p-4 text-sm text-ink-dim">
              {preview
                ? "Scout accounts, miles, groups and Wrapped need the live database. This preview has no database connected."
                : `Couldn't set up your scout account: ${scout.status === "unavailable" ? scout.message : ""}`}
            </div>
          ) : scout.status !== "ready" ? (
            <div className="space-y-2">
              <div className="shimmer h-20 rounded-2xl" />
              <div className="shimmer h-40 rounded-2xl" />
            </div>
          ) : tab === "you" ? (
            <YouTab scout={scout.scout} token={scout.token} stats={stats} notify={notify} />
          ) : tab === "groups" ? (
            <GroupsPanel
              meId={scout.scout.id}
              pendingCode={pendingGroupCode}
              onPendingHandled={onPendingGroupHandled}
              version={version}
              notify={notify}
            />
          ) : (
            <WrappedTab stats={stats} onPlay={onPlayWrapped} />
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

function YouTab({ scout, token, stats, notify }: { scout: Scout; token: string; stats: Stats | null; notify: Notify }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(scout.handle);
  const [saving, setSaving] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const [pasted, setPasted] = useState("");

  const rename = async () => {
    const check = normalizeHandle(draft);
    if (!check.ok) {
      notify(check.error, "error");
      return;
    }
    setSaving(true);
    try {
      const response = await scoutFetch("/api/scouts/me", { method: "PATCH", body: JSON.stringify({ handle: check.handle }) });
      const body = (await response.json()) as { scout?: Scout; error?: string };
      if (!response.ok || !body.scout) throw new Error(body.error ?? "Couldn't rename");
      updateScout(body.scout);
      setEditing(false);
      notify(`You're ${body.scout.handle} now.`, "success");
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "Couldn't rename", "error");
    } finally {
      setSaving(false);
    }
  };

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(token);
      notify("Device key copied. Keep it private: it is your account.", "success");
    } catch {
      notify("Couldn't copy. Select the key and copy it by hand.", "error");
    }
  };

  const applyKey = async () => {
    const error = await switchToDeviceKey(pasted);
    if (error) notify(error, "error");
    else {
      setPasted("");
      setKeyOpen(false);
      notify("This device now uses that scout account.", "success");
    }
  };

  return (
    <div className="space-y-4">
      <section className="well rounded-2xl p-3.5">
        {editing ? (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void rename();
            }}
          >
            <input
              aria-label="Your handle"
              className="input flex-1"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={SCOUT_HANDLE_MAX}
              autoFocus
            />
            <button type="submit" disabled={saving} className="btn-accent rounded-xl px-3 text-sm font-bold">
              <Check size={16} />
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-ink-faint">Your pins and check-ins are credited to</p>
              <p className="truncate text-base font-semibold text-ink">{scout.handle}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDraft(scout.handle);
                setEditing(true);
              }}
              className="btn-ghost flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
            >
              <Pencil size={13} /> Rename
            </button>
          </div>
        )}
        <p className="mt-2 text-[11px] leading-snug text-ink-faint">
          No email, no password. This phone holds your account; other scouts only see your handle.
        </p>
      </section>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["Points", stats?.points],
            ["Visits", stats?.visits],
            ["Stores", stats?.stores],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-xl bg-raised px-2.5 py-2 shadow-[inset_0_0_0_1px_var(--line)]">
            <p className="eyebrow">{label}</p>
            <p className="tnum font-mono text-lg font-bold text-ink">{value ?? "–"}</p>
          </div>
        ))}
      </div>

      <MilesCard miles={stats?.miles ?? null} />

      <section>
        <p className="eyebrow mb-2">Recent visits</p>
        {!stats ? (
          <div className="shimmer h-16 rounded-xl" />
        ) : stats.recent.length === 0 ? (
          <p className="text-xs leading-snug text-ink-faint">
            No visits yet. At a Zap store, open it on the map and check in: you&apos;ll get points, and the walk there
            counts toward your miles.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {stats.recent.map((visit) => (
              <li key={visit.id} className="flex items-center gap-3 rounded-xl bg-raised px-3 py-2 shadow-[inset_0_0_0_1px_var(--line)]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-ink">{visit.store_name}</span>
                  <span className="block truncate text-[11px] text-ink-faint">
                    {timeAgo(visit.created_at)} ·{" "}
                    {visit.walk_status === "counted" ? `${formatMiles(visit.miles)} mi walked` : WALK_STATUS_TEXT[visit.walk_status]}
                    {visit.flavors && <> · {visit.flavors}</>}
                  </span>
                </span>
                <span className="tnum flex-none font-mono text-xs font-bold text-accent-ink">
                  {visit.points > 0 ? `+${visit.points}` : "0"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-line p-3">
        <button
          type="button"
          onClick={() => setKeyOpen(!keyOpen)}
          aria-expanded={keyOpen}
          className="flex w-full items-center gap-2 text-left text-xs font-semibold text-ink"
        >
          <KeyRound size={14} className="text-ink-faint" /> Use Zap on another device
        </button>
        {keyOpen && (
          <div className="mt-2 space-y-2 text-[11.5px] leading-snug text-ink-dim">
            <p>
              Your account is a device key. On iPhone, Safari and the home-screen app keep separate storage, so copy the
              key here and paste it there (or on a new phone) to stay the same scout.
            </p>
            <div className="flex gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-sunk px-2 py-1.5 font-mono text-[11px] text-ink">
                {token.slice(0, 10)}…{token.slice(-4)}
              </code>
              <button type="button" onClick={() => void copyKey()} className="btn-ghost flex items-center gap-1 rounded-lg px-2.5 text-xs font-semibold">
                <Copy size={12} /> Copy
              </button>
            </div>
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void applyKey();
              }}
            >
              <input
                aria-label="Paste a device key"
                className="input flex-1 font-mono text-xs"
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
                placeholder="Paste a key from your other device"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="submit" disabled={!pasted.trim()} className="btn-ghost rounded-lg px-3 text-xs font-semibold">
                Use
              </button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}

function WrappedTab({ stats, onPlay }: { stats: Stats | null; onPlay: (year: number) => void }) {
  const now = useNow(60_000);
  const season = wrappedWindow(now);
  return (
    <div className="space-y-4">
      <section className="night-sky relative overflow-hidden rounded-[24px] p-5 text-ink" style={NIGHT_STYLE}>
        <StarDust seed={season.year} count={40} />
        <p className="eyebrow relative">Zyn Wrapped</p>
        <h3 className="display relative mt-1 text-[34px] leading-none text-ink">Your {season.year} in constellations</h3>
        <p className="relative mt-2 text-sm leading-snug text-ink-dim">
          Every month of store runs, drawn as a star map of the stores you visited and the flavors you logged, plus
          made-up stories about what you were up to.
        </p>
        {season.open ? (
          <button
            type="button"
            onClick={() => onPlay(season.year)}
            className="btn-accent relative mt-4 flex items-center gap-2 rounded-full px-5 py-3 text-sm font-bold"
          >
            <Sparkles size={16} /> Play my Wrapped
          </button>
        ) : (
          <p className="relative mt-4 text-sm font-semibold text-ink">Unlocks December 1.</p>
        )}
      </section>
      <p className="text-[11.5px] leading-snug text-ink-faint">
        Built from your visits ({stats?.visits ?? 0} so far) and the flavors you log after checking in. The stories are
        invented for fun and always labeled as made up; store facts stay factual.
      </p>
    </div>
  );
}
