"use client";

import { Check, ExternalLink, MapPin, X } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { CATEGORY_META, SOURCE_LABEL, type Candidate } from "@/lib/candidates";
import { FLAVORS, parseFlavors } from "@/lib/flavors";
import { findNeighborhood } from "@/lib/neighborhoods";
import { PRICE_BANDS, priceBandOf } from "@/lib/pricing";
import {
  pinStatus,
  STATUS_META,
  STRENGTHS,
  type NewPin,
  type Pin,
  type PinStatus,
} from "@/lib/types";
import { cx } from "@/lib/utils";
import { PlaceSearch, type DraftPlace } from "./PlaceSearch";
import { PriceDial } from "./PriceDial";
import { LeadGlyph, Puck, UnverifiedBadge } from "./ui";

export type SheetMode =
  | { kind: "new" }
  | { kind: "edit"; pin: Pin }
  | { kind: "lead"; lead: Candidate };

type Outcome = Exclude<PinStatus, "unknown">;

interface AddPinSheetProps {
  mode: SheetMode;
  /** Where the sighting is. Owned by the parent so the map can set it. */
  place: DraftPlace | null;
  onPlaceChange(place: DraftPlace | null): void;
  leads: Candidate[];
  hasGoogle: boolean;
  desktop: boolean;
  /** Slid out of the way while the pin is being placed on the map. */
  hidden: boolean;
  /** No database: sightings last only for this preview session. */
  preview: boolean;
  onPlaceOnMap(): void;
  onPickLead(lead: Candidate): void;
  onSubmit(input: NewPin): void;
  onClose(): void;
}

const OUTCOMES: Array<{ value: Outcome; hint: string }> = [
  { value: "in_stock", hint: "Plenty on the shelf" },
  { value: "limited", hint: "Only a few cans left" },
  { value: "out_of_stock", hint: "Sells it, none today" },
  { value: "not_carried", hint: "They don't sell it" },
];

const TITLE: Record<SheetMode["kind"], string> = {
  new: "Drop a sighting",
  edit: "Edit sighting",
  lead: "Verify this store",
};

const SUBMIT: Record<SheetMode["kind"], string> = {
  new: "Drop sighting",
  edit: "Save changes",
  lead: "Mark as verified",
};

const SPRING = { type: "spring", stiffness: 380, damping: 38, mass: 0.9 } as const;

function initialOutcome(mode: SheetMode): Outcome | null {
  if (mode.kind !== "edit") return null;
  const status = pinStatus(mode.pin);
  return status === "unknown" ? null : status;
}

/**
 * The one form behind every report: a brand-new sighting, an edit, or the
 * verification of an unverified lead (prefilled with that store's details).
 */
export function AddPinSheet({
  mode,
  place,
  onPlaceChange,
  leads,
  hasGoogle,
  desktop,
  hidden,
  preview,
  onPlaceOnMap,
  onPickLead,
  onSubmit,
  onClose,
}: AddPinSheetProps) {
  const editing = mode.kind === "edit" ? mode.pin : null;
  const lead = mode.kind === "lead" ? mode.lead : null;

  const [name, setName] = useState(editing?.name ?? "");
  const [outcome, setOutcome] = useState<Outcome | null>(() => initialOutcome(mode));
  const [flavors, setFlavors] = useState<string[]>(() => parseFlavors(editing?.flavors));
  const [band, setBand] = useState<number | null>(
    () => priceBandOf(editing?.price)?.index ?? null
  );
  const [strengths, setStrengths] = useState<string[]>(() => parseFlavors(editing?.strength));
  const [notes, setNotes] = useState(editing?.notes ?? "");

  const location = lead ? { lat: lead.lat, lng: lead.lng, address: lead.address } : place;
  const neighborhood = location ? findNeighborhood(location.lat, location.lng) : null;
  const outsideCity = location !== null && neighborhood === null;
  const storeName = lead ? lead.name : name.trim();
  const sells = outcome !== null && outcome !== "not_carried";
  const ready = Boolean(location && !outsideCity && storeName && outcome);

  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  const submit = () => {
    if (!location || !outcome || !storeName || outsideCity) return;
    const ordered = FLAVORS.map((f) => f.name).filter((n) => flavors.includes(n));
    const input: NewPin = {
      name: storeName,
      lat: location.lat,
      lng: location.lng,
      address: location.address ?? undefined,
      availability: outcome === "not_carried" ? "out_of_stock" : outcome,
      carries: outcome !== "not_carried",
      notes: notes.trim() || undefined,
    };
    if (sells) {
      input.flavors = ordered.join(", ") || undefined;
      input.price = band === null ? undefined : PRICE_BANDS[band].label;
      input.strength = STRENGTHS.filter((s) => strengths.includes(s)).join(", ") || undefined;
    }
    if (lead) {
      input.category = lead.category;
      input.source = lead.id;
    }
    onSubmit(input);
  };

  const missing = !location
    ? "Choose where the store is"
    : outsideCity
      ? "That spot is outside San Francisco"
      : !storeName
        ? "Add the store's name"
        : !outcome
          ? "Say what you found"
          : null;

  return (
    <>
      {!desktop && (
        <motion.div
          className="fixed inset-0 z-40 bg-ink/30 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: hidden ? 0 : 1 }}
          exit={{ opacity: 0 }}
          style={{ pointerEvents: hidden ? "none" : "auto" }}
          onClick={onClose}
        />
      )}

      <motion.section
        role="dialog"
        aria-modal={!desktop}
        aria-label={TITLE[mode.kind]}
        aria-hidden={hidden}
        className={cx(
          "z-50 flex flex-col overflow-hidden",
          desktop
            ? "porcelain absolute top-4 right-4 bottom-4 w-[420px] rounded-[28px]"
            : "fixed inset-x-0 bottom-0 max-h-[calc(100dvh-env(safe-area-inset-top,0px)-28px)] rounded-t-[28px] border-t border-line bg-surface shadow-float"
        )}
        initial={desktop ? { x: 460, opacity: 0 } : { y: "100%" }}
        animate={
          desktop
            ? { x: hidden ? 460 : 0, opacity: hidden ? 0 : 1 }
            : { y: hidden ? "100%" : 0 }
        }
        exit={desktop ? { x: 460, opacity: 0 } : { y: "100%" }}
        transition={SPRING}
        style={{ pointerEvents: hidden ? "none" : "auto" }}
      >
        <header className="ambient flex flex-none items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div>
            <div className="label">
              {lead ? "Scout report" : editing ? "Community sighting" : "New community sighting"}
            </div>
            <h2 className="display mt-1.5 text-[30px] text-ink">{TITLE[mode.kind]}</h2>
          </div>
          <button type="button" className="icon-btn -mt-1 -mr-2" aria-label="Close" onClick={onClose}>
            <X size={19} />
          </button>
        </header>

        <div className="thin-scrollbar flex-1 overflow-y-auto overscroll-contain px-5 pt-1.5 pb-5">
          {lead ? (
            <LeadSummary lead={lead} />
          ) : (
            <section>
              <StepLabel n={1}>Where is it?</StepLabel>
              {location ? (
                <div className="card mt-2.5 flex items-center gap-3 rounded-[16px] p-3">
                  <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-accent-light text-accent-dark">
                    <MapPin size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">
                      {outsideCity ? "Outside San Francisco" : (neighborhood?.short ?? "")}
                    </span>
                    <span className="num block truncate text-[11.5px] text-ink-3">
                      {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onPlaceChange(null)}
                  >
                    Change
                  </button>
                </div>
              ) : (
                <div className="mt-2.5">
                  <PlaceSearch
                    leads={leads}
                    hasGoogle={hasGoogle}
                    onPickLead={onPickLead}
                    onPickPlace={(picked, pickedName) => {
                      onPlaceChange(picked);
                      if (pickedName && !name.trim()) setName(pickedName);
                    }}
                    onPlaceOnMap={onPlaceOnMap}
                  />
                </div>
              )}

              {outsideCity && (
                <p className="mt-2 text-[12.5px] text-out">
                  This map only covers San Francisco. Pick a spot inside the city.
                </p>
              )}

              <div className="mt-3 flex flex-col gap-2">
                <input
                  className="field"
                  placeholder="Store name"
                  aria-label="Store name"
                  maxLength={160}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                {location && (
                  <input
                    className="field"
                    placeholder="Street address (optional)"
                    aria-label="Street address"
                    maxLength={300}
                    value={location.address ?? ""}
                    onChange={(e) => onPlaceChange({ ...location, address: e.target.value || null })}
                  />
                )}
              </div>
            </section>
          )}

          <section className="mt-6">
            <StepLabel n={lead ? 1 : 2}>What did you find?</StepLabel>
            <div className="mt-2.5 grid grid-cols-2 gap-2" role="radiogroup">
              {OUTCOMES.map(({ value, hint }) => {
                const meta = STATUS_META[value];
                const selected = outcome === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setOutcome(value)}
                    className={cx(
                      "relative flex flex-col items-start rounded-[16px] border p-3 text-left transition-all duration-300 ease-out active:scale-[0.98]",
                      selected
                        ? "shadow-panel"
                        : "border-line-strong bg-raised shadow-[inset_0_1px_0_#fff] hover:border-ink/30"
                    )}
                    style={selected ? { borderColor: meta.color, background: meta.soft } : undefined}
                  >
                    <span className="flex w-full items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={
                          value === "not_carried"
                            ? { boxShadow: `inset 0 0 0 1.5px ${meta.color}` }
                            : { background: meta.color }
                        }
                      />
                      <span className="text-[14px] font-semibold tracking-tight">{meta.label}</span>
                      {selected && (
                        <Check size={15} strokeWidth={2.8} className="ml-auto" style={{ color: meta.color }} />
                      )}
                    </span>
                    <span className="mt-1 text-[12px] text-ink-2">{hint}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {sells && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            >
              <section className="mt-6">
                <StepLabel n={lead ? 2 : 3} optional>
                  {outcome === "out_of_stock" ? "Flavors they usually carry" : "Flavors on the shelf"}
                </StepLabel>
                <div className="mt-3 grid grid-cols-4 gap-x-1 gap-y-3">
                  {FLAVORS.map((flavor) => {
                    const selected = flavors.includes(flavor.name);
                    return (
                      <motion.button
                        key={flavor.id}
                        type="button"
                        aria-pressed={selected}
                        whileTap={{ scale: 0.9 }}
                        onClick={() => setFlavors(toggle(flavors, flavor.name))}
                        className="flex flex-col items-center gap-1.5 rounded-xl py-1"
                      >
                        <motion.span
                          className="relative block"
                          animate={{ scale: selected ? 1.06 : 1, y: selected ? -2 : 0 }}
                          transition={{ type: "spring", stiffness: 520, damping: 24 }}
                        >
                          <Puck flavor={flavor} size="sm" active={selected} />
                          {selected && (
                            <span className="absolute -right-1 -bottom-1 z-10 grid h-4 w-4 place-items-center rounded-full bg-ink text-white ring-2 ring-surface">
                              <Check size={10} strokeWidth={3.2} />
                            </span>
                          )}
                        </motion.span>
                        <span
                          className={cx(
                            "max-w-full truncate text-[11px] transition-colors",
                            selected ? "font-semibold text-ink" : "text-ink-2"
                          )}
                        >
                          {flavor.name}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </section>

              <section className="mt-6">
                <StepLabel n={lead ? 3 : 4} optional>
                  Price
                </StepLabel>
                <div className="card mt-2.5 rounded-[18px] px-4 pt-4 pb-3">
                  <PriceDial value={band} onChange={setBand} />
                </div>
              </section>

              <section className="mt-6">
                <StepLabel n={lead ? 4 : 5} optional>
                  Strength
                </StepLabel>
                <div className="mt-2.5 flex gap-2">
                  {STRENGTHS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="chip num !h-10 !px-4"
                      aria-pressed={strengths.includes(s)}
                      onClick={() => setStrengths(toggle(strengths, s))}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </section>
            </motion.div>
          )}

          <section className="mt-6">
            <div className="label">Notes · optional</div>
            <textarea
              className="field mt-2.5"
              rows={2}
              maxLength={600}
              placeholder={
                outcome === "not_carried"
                  ? "How do you know? (asked the clerk, checked the counter…)"
                  : "Behind the counter, cash only, restocks Fridays…"
              }
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </section>
        </div>

        <footer className="safe-bottom flex-none border-t border-line bg-surface/90 px-5 pt-3 backdrop-blur">
          <button
            type="button"
            className="btn btn-accent mb-3 h-[52px] w-full !rounded-2xl !text-[15px]"
            disabled={!ready}
            onClick={submit}
          >
            {ready ? <Check size={18} strokeWidth={2.6} /> : null}
            {ready ? SUBMIT[mode.kind] : missing}
          </button>
          {preview && (
            <p className="-mt-1 mb-3 text-center text-[11.5px] text-ink-3">
              Preview mode: kept for this session only. Connect Postgres to save sightings.
            </p>
          )}
        </footer>
      </motion.section>
    </>
  );
}

function StepLabel({
  n,
  optional,
  children,
}: {
  n: number;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="num grid h-5 w-5 place-items-center rounded-full bg-ink text-[10.5px] font-semibold text-white">
        {n}
      </span>
      <span className="text-[14px] font-semibold tracking-tight text-ink">{children}</span>
      {optional && <span className="text-[12px] text-ink-3">optional</span>}
    </div>
  );
}

/** The lead being verified: only what the source actually says about it. */
function LeadSummary({ lead }: { lead: Candidate }) {
  return (
    <div className="rounded-[18px] border border-dashed border-ink/30 p-4">
      <div className="flex items-start gap-3">
        <LeadGlyph className="mt-1" />
        <div className="min-w-0 flex-1">
          <div className="text-[17px] leading-tight font-semibold tracking-tight text-ink">
            {lead.name}
          </div>
          <div className="mt-1 text-[13px] text-ink-2">
            {[CATEGORY_META[lead.category].label, lead.neighborhood].filter(Boolean).join(" · ")}
          </div>
          <div className="mt-0.5 text-[13px] text-ink-3">
            {lead.address ?? `No street address in ${SOURCE_LABEL[lead.source]}`}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <UnverifiedBadge />
        <a
          href={lead.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[11.5px] text-ink-3 hover:text-ink"
        >
          Source: {SOURCE_LABEL[lead.source]} <ExternalLink size={11} />
        </a>
      </div>
      <p className="mt-3 border-t border-dashed border-ink/20 pt-3 text-[12.5px] leading-relaxed text-ink-2">
        Nobody has checked this store. Report what you actually saw — including if they
        don&apos;t carry it. That&apos;s just as useful.
      </p>
    </div>
  );
}
