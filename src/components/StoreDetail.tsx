"use client";

import {
  ArrowLeft,
  Check,
  Crown,
  ExternalLink,
  Navigation,
  Pencil,
  RefreshCcw,
  Share2,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { CATEGORY_META, type CandidateCategory } from "@/lib/candidates";
import { distanceFrom } from "@/lib/filters";
import { parseFlavors } from "@/lib/flavors";
import { formatPrice } from "@/lib/pricing";
import {
  getDirectionsUrl,
  pinStatus,
  STATUS_META,
  type LatLng,
  type Pin,
  type PinStatus,
  type VerifyInput,
} from "@/lib/types";
import { cx, formatDistance, freshnessOf, lastVerifiedAt, timeAgo, type Freshness } from "@/lib/utils";
import { FlavorChip, SampleBadge, StatusBadge } from "./ui";

interface StoreDetailProps {
  pin: Pin;
  best: boolean;
  userLocation: LatLng | null;
  now: number;
  onClose(): void;
  onVerify(pin: Pin, input: VerifyInput): void;
  onEdit(pin: Pin): void;
  onDelete(pin: Pin): void;
  onShare(pin: Pin): void;
}

const CONFIRM_LABEL: Record<PinStatus, string> = {
  in_stock: "Confirm still in stock",
  limited: "Confirm still limited",
  out_of_stock: "Confirm still out",
  not_carried: "Confirm doesn't carry",
  unknown: "Confirm seen here",
};

const FRESHNESS_NOTE: Record<Freshness, string | null> = {
  fresh: null,
  recent: null,
  aging: "Over three days old — worth a re-check.",
  stale: "Over ten days old. Treat as a lead, not a promise.",
};

const UPDATE_OPTIONS: Array<{ status: Exclude<PinStatus, "unknown">; input: VerifyInput }> = [
  { status: "in_stock", input: { availability: "in_stock" } },
  { status: "limited", input: { availability: "limited" } },
  { status: "out_of_stock", input: { availability: "out_of_stock", carries: true } },
  { status: "not_carried", input: { carries: false } },
];

function categoryLabel(category: string | null | undefined): string | null {
  if (!category) return null;
  return category in CATEGORY_META ? CATEGORY_META[category as CandidateCategory].label : category;
}

function sourceUrl(source: string | null | undefined): string | null {
  return source?.startsWith("osm:") ? `https://www.openstreetmap.org/${source.slice(4)}` : null;
}

/** Everything the community has verified about one store, plus one-tap updates. */
export function StoreDetail({
  pin,
  best,
  userLocation,
  now,
  onClose,
  onVerify,
  onEdit,
  onDelete,
  onShare,
}: StoreDetailProps) {
  const [updating, setUpdating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const updateRef = useRef<HTMLDivElement>(null);

  const status = pinStatus(pin);
  const price = status === "not_carried" ? null : formatPrice(pin.price);
  const flavors = status === "not_carried" ? [] : parseFlavors(pin.flavors);
  const strengths = status === "not_carried" ? [] : parseFlavors(pin.strength);
  const verifiedAt = lastVerifiedAt(pin);
  const freshness = freshnessOf(verifiedAt, now);
  const distance = distanceFrom(userLocation, pin);
  const confirmations = pin.confirmations ?? 0;
  const osmUrl = sourceUrl(pin.source);
  const category = categoryLabel(pin.category);

  return (
    <article className="flex flex-col">
      <div className="flex items-center justify-between">
        <button type="button" className="btn btn-ghost btn-sm -ml-2" onClick={onClose}>
          <ArrowLeft size={15} strokeWidth={2.2} />
          All sightings
        </button>
        <div className="flex items-center">
          <button
            type="button"
            className="icon-btn"
            aria-label="Share this store"
            onClick={() => onShare(pin)}
          >
            <Share2 size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Edit sighting"
            disabled={pin.pending}
            onClick={() => onEdit(pin)}
          >
            <Pencil size={16} />
          </button>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <span className="label">
          Verified sighting{pin.neighborhood ? ` · ${pin.neighborhood}` : ""}
        </span>
        {pin.sample && <SampleBadge />}
      </div>
      <h2 className="display mt-2 text-[34px] text-balance text-ink">{pin.name}</h2>
      <p className="mt-2 text-[13.5px] leading-snug text-ink-2">
        {[pin.address, category, distance !== null ? `${formatDistance(distance)} away` : null]
          .filter(Boolean)
          .join(" · ") || "No address on file"}
      </p>

      {pin.sample && (
        <p className="mt-3 rounded-xl border border-[rgba(160,110,0,0.3)] bg-[#FBF4DC] px-3 py-2.5 text-[12.5px] leading-relaxed text-[#6D4A00]">
          Sample preview data. This is not a real store or a real stock report — it marks an
          intersection so you can try the app. Connect Postgres for live sightings.
        </p>
      )}

      <div className="card mt-4 rounded-[20px] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <StatusBadge status={status} className="!h-7 !rounded-[9px] !px-2.5 !text-[13px]" />
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-2">
              <span>
                {pin.pending ? "Saving…" : `Verified ${timeAgo(verifiedAt, now).toLowerCase()}`}
              </span>
              {confirmations > 0 && (
                <span className="num inline-flex items-center gap-1 text-ink-3">
                  <ThumbsUp size={12} strokeWidth={2.2} />
                  {confirmations} {confirmations === 1 ? "report" : "reports"}
                </span>
              )}
            </div>
          </div>
          <div className="flex-none text-right">
            {price ? (
              <>
                <div className="num text-[30px] leading-none font-semibold tracking-tight text-ink">
                  {price}
                </div>
                <div className="mt-1.5 text-[11.5px] text-ink-3">per can, reported</div>
              </>
            ) : (
              <div className="text-[12.5px] text-ink-3">
                {status === "not_carried" ? "Not sold here" : "No price reported"}
              </div>
            )}
            {best && (
              <span className="badge mt-2 bg-accent text-white">
                <Crown size={11} strokeWidth={2.4} /> Best price
              </span>
            )}
          </div>
        </div>

        {FRESHNESS_NOTE[freshness] && (
          <p className="mt-3 border-t border-line pt-3 text-[12px] text-ink-3">
            {FRESHNESS_NOTE[freshness]}
          </p>
        )}
      </div>

      {flavors.length > 0 && (
        <section className="mt-5">
          <div className="label">Flavors seen</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {flavors.map((name) => (
              <FlavorChip key={name} name={name} />
            ))}
          </div>
        </section>
      )}

      {strengths.length > 0 && (
        <section className="mt-4">
          <div className="label">Strength</div>
          <div className="mt-2 flex gap-1.5">
            {strengths.map((s) => (
              <span
                key={s}
                className="num inline-flex h-7 items-center rounded-full border border-line-strong bg-raised px-2.5 text-[12px] font-medium"
              >
                {s}
              </span>
            ))}
          </div>
        </section>
      )}

      {pin.notes && (
        <section className="mt-4">
          <div className="label">Notes</div>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-2">{pin.notes}</p>
        </section>
      )}

      <div className="mt-5 flex flex-col gap-2">
        <button
          type="button"
          className="btn btn-accent h-12 w-full"
          disabled={pin.pending}
          onClick={() => onVerify(pin, {})}
        >
          <Check size={17} strokeWidth={2.6} />
          {CONFIRM_LABEL[status]}
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="btn btn-plain"
            aria-expanded={updating}
            disabled={pin.pending}
            onClick={() => setUpdating(!updating)}
          >
            <RefreshCcw size={15} />
            Update stock
          </button>
          <a
            className="btn btn-ink"
            href={getDirectionsUrl(pin.lat, pin.lng)}
            target="_blank"
            rel="noreferrer"
          >
            <Navigation size={15} />
            Directions
          </a>
        </div>

        <AnimatePresence initial={false}>
          {updating && (
            <motion.div
              ref={updateRef}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 36 }}
              onAnimationComplete={() =>
                updateRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
              }
              className="overflow-hidden"
            >
              <div className="well grid grid-cols-2 gap-1.5 rounded-[16px] p-1.5">
                {UPDATE_OPTIONS.map(({ status: option, input }) => {
                  const meta = STATUS_META[option];
                  const current = option === status;
                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={current}
                      onClick={() => {
                        setUpdating(false);
                        onVerify(pin, input);
                      }}
                      className={cx(
                        "flex h-11 items-center gap-2 rounded-[11px] px-3 text-[13px] font-medium transition-all",
                        current
                          ? "bg-transparent text-ink-3"
                          : "bg-raised text-ink shadow-soft hover:-translate-y-px active:scale-[0.98]"
                      )}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={
                          option === "not_carried"
                            ? { boxShadow: `inset 0 0 0 1.5px ${meta.color}` }
                            : { background: meta.color }
                        }
                      />
                      {meta.label}
                      {current && <span className="ml-auto text-[11px]">now</span>}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-line pt-3 text-[12px] text-ink-3">
        {osmUrl ? (
          <a
            href={osmUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-ink"
          >
            Store record on OpenStreetMap <ExternalLink size={11} />
          </a>
        ) : (
          <span>Added {timeAgo(pin.created_at, now).toLowerCase()}</span>
        )}
        <button
          type="button"
          disabled={pin.pending}
          onClick={() => (confirmDelete ? onDelete(pin) : setConfirmDelete(true))}
          onBlur={() => setConfirmDelete(false)}
          className={cx(
            "inline-flex items-center gap-1 rounded-md px-1.5 py-1 transition-colors",
            confirmDelete ? "bg-[#F8E6E1] font-medium text-out" : "hover:text-out"
          )}
        >
          <Trash2 size={12} />
          {confirmDelete ? "Tap again to remove" : "Remove"}
        </button>
      </div>
    </article>
  );
}
