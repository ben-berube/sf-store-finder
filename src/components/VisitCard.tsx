"use client";

import { Check, Footprints, Sparkles } from "lucide-react";
import { useState } from "react";
import { FLAVORS, parseFlavors } from "@/lib/flavors";
import { MAX_BOUGHT_FLAVORS, type Visit } from "@/lib/visits";
import { WALK_STATUS_TEXT, formatMiles } from "@/lib/walks";
import { FlavorPuck } from "./ui";

/**
 * Confirms a visit (points and walk) and lets the scout log what they bought,
 * for their own Wrapped. The purchase never changes the store's sighting.
 */
export default function VisitCard({
  visit,
  onLogBought,
}: {
  visit: Visit;
  onLogBought: (flavors: string[]) => Promise<boolean>;
}) {
  const saved = parseFlavors(visit.flavors);
  const [picked, setPicked] = useState<string[]>(saved);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(saved.length === 0);

  const toggle = (name: string) =>
    setPicked((current) =>
      current.includes(name)
        ? current.filter((entry) => entry !== name)
        : current.length >= MAX_BOUGHT_FLAVORS
          ? current
          : [...current, name]
    );

  const save = async () => {
    setSaving(true);
    const ok = await onLogBought(picked);
    setSaving(false);
    if (ok) setEditing(false);
  };

  return (
    <div className="well mt-3 rounded-2xl p-3" data-testid="visit-card">
      <div className="flex items-center gap-2">
        <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-accent-wash text-accent-ink">
          <Sparkles size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">
            Visit logged{visit.points > 0 ? ` · +${visit.points} pts` : " · no new points today"}
          </p>
          <p className="flex items-center gap-1 text-[11px] text-ink-faint">
            <Footprints size={11} className="flex-none" />
            {visit.walk_status === "counted"
              ? `${formatMiles(visit.miles)} mi walked here (estimated)`
              : WALK_STATUS_TEXT[visit.walk_status]}
          </p>
        </div>
      </div>

      {editing ? (
        <div className="mt-3">
          <p className="text-xs font-semibold text-ink">What did you buy?</p>
          <p className="text-[11px] text-ink-faint">For your Zyn Wrapped only. It isn&apos;t posted to this store.</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {FLAVORS.map((flavor) => {
              const on = picked.includes(flavor.name);
              return (
                <li key={flavor.id}>
                  <button
                    type="button"
                    onClick={() => toggle(flavor.name)}
                    aria-pressed={on}
                    className="pill flex items-center gap-1.5 rounded-full py-1 pl-1 pr-2.5 text-[11px] font-semibold"
                  >
                    <FlavorPuck flavor={flavor} size={18} />
                    {flavor.name}
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || picked.length === 0}
            className="btn-accent mt-3 w-full rounded-xl py-2.5 text-xs font-bold"
          >
            {saving ? "Saving…" : picked.length ? `Log ${picked.join(", ")}` : "Pick what you bought"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-2 flex w-full items-center gap-1.5 rounded-xl px-1 py-1 text-left text-xs text-ink-dim hover:bg-hover"
        >
          <Check size={13} className="flex-none text-stock-in-ink" />
          <span className="min-w-0 flex-1 truncate">Bought: {saved.join(", ")}</span>
          <span className="font-semibold text-accent-ink">Change</span>
        </button>
      )}
    </div>
  );
}
