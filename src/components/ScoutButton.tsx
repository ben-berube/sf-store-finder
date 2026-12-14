"use client";

import { UserRound } from "lucide-react";
import { useScout } from "@/hooks/useScout";
import { handleInitials } from "@/lib/scouts";
import { cx } from "@/lib/utils";

/** The scout's monogram. Opens the hub: your handle, miles, groups and Wrapped. */
export default function ScoutButton({ onClick, wide = false }: { onClick: () => void; wide?: boolean }) {
  const scout = useScout();
  const handle = scout.status === "ready" ? scout.scout.handle : null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={handle ? `Your scout profile: ${handle}` : "Scout profile, groups and Wrapped"}
      title={handle ?? "Scout profile"}
      className={cx(
        "btn-ghost flex flex-none items-center gap-2 rounded-full",
        wide ? "w-full py-1.5 pl-1.5 pr-3 text-left" : "h-10 w-10 justify-center"
      )}
    >
      <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-accent-fill font-mono text-[11px] font-bold text-on-accent">
        {handle ? handleInitials(handle) : <UserRound size={14} />}
      </span>
      {wide && (
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold text-ink">{handle ?? "Become a scout"}</span>
          <span className="block truncate text-[10.5px] text-ink-faint">Miles · Zyn groups · Wrapped</span>
        </span>
      )}
    </button>
  );
}
