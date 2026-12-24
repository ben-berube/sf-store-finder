"use client";

import {
  Ban,
  CircleCheck,
  CircleSlash,
  ExternalLink,
  Footprints,
  Navigation,
  Pencil,
  Trash2,
  TriangleAlert,
  UserRound,
  X,
} from "lucide-react";
import { useState } from "react";
import { useCheckins } from "@/hooks/useCheckins";
import { categoryLabel } from "@/lib/candidates";
import { FLAVORS, hasFlavor, otherFlavors } from "@/lib/flavors";
import type { PinView } from "@/lib/pin-view";
import { formatDollars } from "@/lib/pricing";
import { SAMPLE_DATA_LABEL } from "@/lib/sample-pins";
import { LEGACY_CONTRIBUTOR, creditLabel } from "@/lib/scouts";
import { STOCK_META, checkinStockKey, type StockKey } from "@/lib/status";
import { getDirectionsUrl, type CheckIn, type CheckInReport } from "@/lib/types";
import { cx, formatDistance, formatWalk, timeAgo } from "@/lib/utils";
import type { Visit } from "@/lib/visits";
import { FlavorPuck, IconButton, StockBadge } from "./ui";
import VisitCard from "./VisitCard";

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function sourceLink(sourceRef: string | null | undefined): { label: string; url: string } | null {
  if (!sourceRef) return null;
  if (sourceRef.startsWith("osm:")) {
    return { label: "OpenStreetMap", url: `https://www.openstreetmap.org/${sourceRef.slice(4)}` };
  }
  if (sourceRef.startsWith("google:")) {
    return {
      label: "Google Maps",
      url: `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(sourceRef.slice(7))}`,
    };
  }
  return null;
}

export default function StoreDetail({
  view,
  now,
  cityAvg,
  localCheckins,
  historyVersion,
  onClose,
  onCheckIn,
  onEdit,
  onDelete,
  meId,
  visit,
  onLogBought,
}: {
  view: PinView;
  now: number;
  /** Estimated citywide average, for the price comparison. */
  cityAvg: number | null;
  localCheckins: CheckIn[] | undefined;
  historyVersion: number;
  onClose: () => void;
  onCheckIn: (report: CheckInReport) => void;
  onEdit: () => void;
  onDelete: () => void;
  /** The scout on this device, to credit their own contributions as "you". */
  meId: string | null;
  /** The visit just recorded at this store, if any. */
  visit: Visit | null;
  onLogBought: (flavors: string[]) => Promise<boolean>;
}) {
  const { pin, tier, stock, hood, fresh, distanceMi } = view;
  const { entries, loading } = useCheckins(pin, localCheckins, historyVersion);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const notCarried = stock === "not_carried";
  const extras = otherFlavors(pin.flavors);
  const reportedCount = FLAVORS.filter((flavor) => hasFlavor(pin.flavors, flavor)).length;
  const delta = tier && cityAvg !== null ? tier.mid - cityAvg : null;
  const source = sourceLink(pin.source_ref);
  const category = categoryLabel(pin.category);
  const pinnedBy = creditLabel(pin.scout_id, pin.scout_handle, meId);

  return (
    <article className="flex h-full min-h-0 flex-col">
      <header className="flex items-start gap-2 px-5 pt-4">
        <div className="min-w-0 flex-1">
          <p className="eyebrow flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-stock-in shadow-[0_0_calc(8px*var(--halo))_var(--stock-in)]" />
            Verified sighting{category && <> · {category}</>}
          </p>
          <h2 className="display mt-1 text-[26px] leading-[1.05] text-ink">{pin.name}</h2>
          <p className="mt-0.5 text-[13px] text-ink-dim">
            {[hood, pin.address].filter(Boolean).join(" · ") || "San Francisco"}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-faint">
            <UserRound size={12} className="flex-none" />
            {pin.sample ? (
              "Sample entry · no scout"
            ) : pin.local ? (
              "Pinned by you, on this device"
            ) : (
              <span className="min-w-0 truncate">
                {pinnedBy ? (
                  <>
                    Pinned by <span className="font-semibold text-ink-dim">{pinnedBy}</span>
                  </>
                ) : (
                  `Pinned ${LEGACY_CONTRIBUTOR}`
                )}
                {" · "}
                {timeAgo(pin.created_at, now).toLowerCase()}
              </span>
            )}
          </p>
        </div>
        <IconButton label="Close" onClick={onClose} className="-mr-2 -mt-1">
          <X size={18} />
        </IconButton>
      </header>

      <div className="thin-scrollbar mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-5">
        {pin.sample && (
          <p className="badge-sample flex items-start gap-2 rounded-xl px-3 py-2 text-xs leading-snug">
            <TriangleAlert size={14} className="mt-0.5 flex-none" />
            <span>
              <strong className="font-semibold">{SAMPLE_DATA_LABEL}.</strong> This store, its stock and
              its price are invented to demonstrate the app.
            </span>
          </p>
        )}
        {pin.local && (
          <p className="well rounded-xl px-3 py-2 text-xs leading-snug text-ink-dim">
            Saved on this device only — no database is connected, so other people can&apos;t see it.
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div className="well rounded-2xl p-3">
            <p className="eyebrow">Stock</p>
            <div className="mt-1.5">
              <StockBadge stock={stock} />
            </div>
            <p className="mt-1.5 text-xs text-ink-faint">
              {fresh ? "Fresh · " : ""}
              {pin.availability ? "confirmed " : "added "}
              {timeAgo(view.verifiedAt, now).toLowerCase()}
            </p>
          </div>
          <div className="well rounded-2xl p-3">
            <p className="eyebrow">Price per tin</p>
            {notCarried ? (
              <p className="mt-1.5 text-sm text-ink-faint">Not sold here</p>
            ) : tier ? (
              <>
                <p className="tnum mt-1 font-mono text-xl font-bold" style={{ color: tier.ink }}>
                  {tier.range}
                </p>
                {delta !== null && (
                  <p className="text-xs text-ink-faint">
                    {Math.abs(delta) < 0.25
                      ? "about the SF average"
                      : `~${formatDollars(Math.abs(delta))} ${delta < 0 ? "under" : "over"} SF avg`}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-1.5 text-sm text-ink-faint">Not reported</p>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          <a
            href={getDirectionsUrl(pin.lat, pin.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-accent flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold"
          >
            <Navigation size={16} />
            Directions
          </a>
          {distanceMi !== null && (
            <div className="well flex flex-none flex-col items-center justify-center rounded-2xl px-3.5 text-center">
              <span className="tnum font-mono text-sm font-bold text-ink">{formatDistance(distanceMi)}</span>
              <span className="flex items-center gap-1 text-[10px] text-ink-faint">
                <Footprints size={10} /> {formatWalk(distanceMi)}
              </span>
            </div>
          )}
        </div>

        <section>
          <p className="eyebrow mb-2">There now? One-tap check-in</p>
          <div className="grid grid-cols-3 gap-2">
            <CheckInButton
              label="Just saw it"
              stock="in_stock"
              active={stock === "in_stock"}
              onClick={() => onCheckIn("in_stock")}
            >
              <CircleCheck size={16} />
            </CheckInButton>
            <CheckInButton
              label="Low"
              stock="limited"
              active={stock === "limited"}
              onClick={() => onCheckIn("limited")}
            >
              <TriangleAlert size={16} />
            </CheckInButton>
            <CheckInButton
              label="Out"
              stock="out_of_stock"
              active={stock === "out_of_stock"}
              onClick={() => onCheckIn("out_of_stock")}
            >
              <CircleSlash size={16} />
            </CheckInButton>
          </div>
          <button
            type="button"
            onClick={() => onCheckIn("not_carried")}
            disabled={notCarried}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium text-ink-faint transition-colors hover:bg-hover hover:text-ink-dim"
          >
            <Ban size={12} />
            {notCarried ? "Marked: this store doesn't carry Zyn" : "This store doesn't carry Zyn at all"}
          </button>
          {visit && <VisitCard key={visit.id} visit={visit} onLogBought={onLogBought} />}
        </section>

        {!notCarried && (
          <section>
            <div className="mb-2 flex items-baseline justify-between">
              <p className="eyebrow">Flavor matrix</p>
              <p className="text-[10.5px] text-ink-faint">
                {reportedCount > 0 ? "lit = reported here" : "no flavors reported yet"}
              </p>
            </div>
            <ul className="grid grid-cols-4 gap-x-1 gap-y-2.5">
              {FLAVORS.map((flavor) => {
                const reported = hasFlavor(pin.flavors, flavor);
                return (
                  <li
                    key={flavor.id}
                    className="flex flex-col items-center gap-1"
                    title={`${flavor.name}: ${reported ? "reported here" : "not reported"}`}
                  >
                    <FlavorPuck flavor={flavor} size={34} dim={!reported} />
                    <span
                      className={cx(
                        "max-w-full truncate text-[10px] leading-none",
                        reported ? "font-medium text-ink" : "text-ink-faint"
                      )}
                    >
                      {flavor.name}
                    </span>
                  </li>
                );
              })}
            </ul>
            {extras.length > 0 && (
              <p className="mt-2 text-xs text-ink-dim">Also noted: {extras.join(", ")}</p>
            )}
          </section>
        )}

        {pin.notes && (
          <section>
            <p className="eyebrow mb-1.5">Scout notes</p>
            <p className="well whitespace-pre-wrap rounded-xl px-3 py-2.5 text-[13px] leading-relaxed text-ink-dim">
              {pin.notes}
            </p>
          </section>
        )}

        <section>
          <p className="eyebrow mb-2">Stock timeline</p>
          {loading ? (
            <div className="shimmer h-14 rounded-xl" />
          ) : entries.length === 0 ? (
            <p className="text-xs text-ink-faint">
              No check-ins yet. First reported {timeAgo(pin.created_at, now).toLowerCase()}.
            </p>
          ) : (
            <ol className="relative ml-1.5 space-y-3 border-l border-line pl-4">
              {entries.slice(0, 8).map((entry, index) => {
                const key = checkinStockKey(entry);
                const entryMeta = STOCK_META[key];
                return (
                  <li key={entry.id} className="relative">
                    <span
                      className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-surface"
                      style={{
                        background: entryMeta.color,
                        boxShadow: index === 0 ? `0 0 calc(10px * var(--halo)) ${entryMeta.color}` : undefined,
                      }}
                    />
                    <p className="text-[13px] font-medium" style={{ color: entryMeta.ink }}>
                      {entryMeta.label}
                    </p>
                    <p className="text-[11px] text-ink-faint">
                      {timeAgo(entry.created_at, now)} · {DATE_FORMAT.format(new Date(entry.created_at))}
                      {!entry.sample && !pin.local && (
                        <>
                          {" · "}
                          <CheckinCredit label={creditLabel(entry.scout_id, entry.scout_handle, meId)} />
                        </>
                      )}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <footer className="space-y-3 border-t border-line pt-3">
          {source && (
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-xs text-ink-faint hover:text-ink-dim"
            >
              <ExternalLink size={12} />
              Store located via {source.label}
            </a>
          )}
          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <p className="flex-1 text-xs text-ink-dim">Remove this sighting for everyone?</p>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="btn-ghost rounded-xl px-3 py-2 text-xs font-semibold"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="rounded-xl bg-stock-out-wash px-3 py-2 text-xs font-semibold text-stock-out-ink ring-1 ring-inset ring-stock-out"
              >
                Delete
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onEdit}
                className="btn-ghost flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold"
              >
                <Pencil size={13} /> Edit details
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="btn-ghost flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold text-ink-dim"
              >
                <Trash2 size={13} /> Delete
              </button>
            </div>
          )}
        </footer>
      </div>
    </article>
  );
}

function CheckinCredit({ label }: { label: string | null }) {
  return label ? (
    <>
      by <span className="font-medium text-ink-dim">{label}</span>
    </>
  ) : (
    <>{LEGACY_CONTRIBUTOR}</>
  );
}

function CheckInButton({
  label,
  stock,
  active,
  onClick,
  children,
}: {
  label: string;
  stock: StockKey;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const meta = STOCK_META[stock];
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1 rounded-2xl py-2.5 text-xs font-semibold transition-transform active:scale-95"
      aria-pressed={active}
      style={{
        color: meta.ink,
        background: active ? meta.wash : "var(--hover)",
        boxShadow: `inset 0 0 0 ${active ? 1.5 : 1}px color-mix(in srgb, ${meta.color} ${active ? 100 : 45}%, transparent)`,
      }}
    >
      {children}
      {label}
    </button>
  );
}
