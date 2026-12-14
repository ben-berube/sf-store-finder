"use client";

import {
  Ban,
  CircleCheck,
  CircleSlash,
  Crosshair,
  Link2,
  LoaderCircle,
  LocateFixed,
  MapPin,
  Mic,
  Radar,
  TriangleAlert,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { useVoiceEnabled } from "@/hooks/useVoiceEnabled";
import { categoryLabel } from "@/lib/candidates";
import { FLAVORS, flavorByName } from "@/lib/flavors";
import { isInSFBounds } from "@/lib/geo";
import { neighborhoodAt } from "@/lib/neighborhoods";
import type { LeadView } from "@/lib/pin-view";
import { PRICE_TIERS } from "@/lib/pricing";
import { bestScore, isDirectMatch, normalizeQuery } from "@/lib/search";
import { STOCK_META, reportToFields } from "@/lib/status";
import type { CheckInReport, LatLng, NewPin } from "@/lib/types";
import { cx } from "@/lib/utils";
import { applyVoiceToDraft, type HeardField, type VoiceDraftFields } from "@/lib/voice-draft";
import type { VoiceExtraction } from "@/lib/voice-parse";
import AddressAutocomplete, { type PlaceResult } from "./AddressAutocomplete";
import AddressLookup from "./AddressLookup";
import { FlavorPuck, IconButton, UnverifiedBadge } from "./ui";
import VoiceNote from "./VoiceNote";

export interface SightingDraft {
  name: string;
  address: string;
  status: CheckInReport | null;
  price: string;
  flavors: string[];
  notes: string;
  category?: string;
  sourceRef?: string;
}

export const EMPTY_DRAFT: SightingDraft = {
  name: "",
  address: "",
  status: null,
  price: "",
  flavors: [],
  notes: "",
};

const STATUS_OPTIONS: Array<{
  value: CheckInReport;
  label: string;
  hint: string;
  icon: React.ReactNode;
}> = [
  {
    value: "in_stock",
    label: "In stock",
    hint: "Plenty on the shelf",
    icon: <CircleCheck size={16} />,
  },
  {
    value: "limited",
    label: "Running low",
    hint: "A few tins left",
    icon: <TriangleAlert size={16} />,
  },
  {
    value: "out_of_stock",
    label: "Out of stock",
    hint: "Sells it, none today",
    icon: <CircleSlash size={16} />,
  },
  {
    value: "not_carried",
    label: "Doesn't carry",
    hint: "Zyn isn't sold here",
    icon: <Ban size={16} />,
  },
];

export default function AddPinSheet({
  mode,
  initial,
  location,
  onLocationChange,
  collapsed,
  onRequestPlace,
  onLocate,
  leads,
  preview,
  googlePlaces,
  fullscreen,
  allowNoStatus,
  onClose,
  onSubmit,
}: {
  mode: "new" | "edit";
  initial: SightingDraft;
  location: LatLng | null;
  onLocationChange: (location: LatLng | null) => void;
  /** Hidden (but kept mounted) while the user is placing the pin on the map. */
  collapsed: boolean;
  onRequestPlace: () => void;
  onLocate: () => Promise<LatLng | null>;
  /** Unverified leads, offered as suggestions while typing the store name. */
  leads: LeadView[];
  /** No database: the sighting is stored in this browser only. */
  preview: boolean;
  googlePlaces: boolean;
  fullscreen: boolean;
  /** Editing a legacy row that never had a status. */
  allowNoStatus: boolean;
  onClose: () => void;
  onSubmit: (pin: NewPin) => Promise<boolean>;
}) {
  const [name, setName] = useState(initial.name);
  const [address, setAddress] = useState(initial.address);
  const [status, setStatus] = useState<CheckInReport | null>(initial.status);
  const [price, setPrice] = useState(initial.price);
  const [flavors, setFlavors] = useState<string[]>(initial.flavors);
  const [notes, setNotes] = useState(initial.notes);
  const [link, setLink] = useState<{ category?: string; sourceRef?: string }>({
    category: initial.category,
    sourceRef: initial.sourceRef,
  });
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locateFailed, setLocateFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const voiceEnabled = useVoiceEnabled();
  const [heard, setHeard] = useState<HeardField[]>([]);
  const [beforeVoice, setBeforeVoice] = useState<VoiceDraftFields | null>(null);
  const [spokenStore, setSpokenStore] = useState<{ name: string; hint: string | null } | null>(null);

  const notCarried = status === "not_carried";
  const hood = location ? neighborhoodAt(location.lat, location.lng) : null;
  const outsideSF = location !== null && !isInSFBounds(location.lat, location.lng);
  const customFlavors = flavors.filter((entry) => !flavorByName(entry));
  const canSubmit =
    name.trim().length > 0 &&
    location !== null &&
    !outsideSF &&
    (status !== null || allowNoStatus) &&
    !submitting;

  const suggestions = useMemo(() => {
    const query = normalizeQuery(name);
    if (mode !== "new" || link.sourceRef || query.length < 2) return [];
    return leads
      .map((view) => ({ view, score: bestScore(query, [view.lead.name, view.lead.address]) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((entry) => entry.view);
  }, [name, leads, mode, link.sourceRef]);

  // Stores Zap knows that match the spoken name. With a street, only stores on it;
  // without one, only when distance can rank them. Never picked automatically.
  const voiceMatches = useMemo(() => {
    if (!spokenStore || location || link.sourceRef) return [];
    const query = normalizeQuery(spokenStore.name);
    const street = spokenStore.hint ? normalizeQuery(spokenStore.hint) : null;
    return leads
      .filter((view) => isDirectMatch(bestScore(query, [view.lead.name])))
      .filter((view) =>
        street
          ? normalizeQuery(`${view.lead.address ?? ""} ${view.hood ?? ""}`).includes(street)
          : view.distanceMi !== null
      )
      .sort((a, b) => (a.distanceMi ?? 0) - (b.distanceMi ?? 0))
      .slice(0, 3);
  }, [spokenStore, location, link.sourceRef, leads]);

  const unhear = (field: HeardField) => setHeard((current) => current.filter((entry) => entry !== field));

  const fillFromVoice = (extraction: VoiceExtraction): HeardField[] => {
    const current: VoiceDraftFields = { name, status, price, flavors, notes };
    const result = applyVoiceToDraft(current, extraction, { linked: Boolean(link.sourceRef) });
    setBeforeVoice(current);
    setName(result.draft.name);
    setStatus(result.draft.status);
    setPrice(result.draft.price);
    setFlavors(result.draft.flavors);
    setNotes(result.draft.notes);
    setHeard(result.heard);
    setSpokenStore(extraction.name ? { name: extraction.name, hint: extraction.locationHint } : null);
    return result.heard;
  };

  const undoVoice = () => {
    if (beforeVoice) {
      setName(beforeVoice.name);
      setStatus(beforeVoice.status);
      setPrice(beforeVoice.price);
      setFlavors(beforeVoice.flavors);
      setNotes(beforeVoice.notes);
    }
    setBeforeVoice(null);
    setHeard([]);
    setSpokenStore(null);
  };

  const pickLead = (view: LeadView) => {
    setName(view.lead.name);
    setAddress(view.lead.address ?? "");
    setLink({ category: view.lead.category, sourceRef: view.lead.id });
    onLocationChange({ lat: view.lead.lat, lng: view.lead.lng });
    setSuggestOpen(false);
  };

  const unlink = () => setLink({});

  const handlePlace = (place: PlaceResult) => {
    setAddress(place.address);
    setName((current) => current || place.name);
    setLink({});
    onLocationChange({ lat: place.lat, lng: place.lng });
  };

  const locate = async () => {
    setLocating(true);
    setLocateFailed(false);
    const point = await onLocate();
    setLocating(false);
    if (point) {
      setLink({});
      onLocationChange(point);
    } else {
      setLocateFailed(true);
    }
  };

  const toggleFlavor = (flavorName: string) => {
    unhear("flavors");
    setFlavors((current) =>
      current.includes(flavorName)
        ? current.filter((entry) => entry !== flavorName)
        : [...current, flavorName]
    );
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || !location) return;
    const fields = status ? reportToFields(status) : null;
    setSubmitting(true);
    const ok = await onSubmit({
      name: name.trim(),
      address: address.trim() || undefined,
      lat: location.lat,
      lng: location.lng,
      price: notCarried ? undefined : price || undefined,
      availability: fields?.availability,
      flavors: notCarried ? undefined : flavors.join(", ") || undefined,
      notes: notes.trim() || undefined,
      carries: fields?.carries,
      category: link.category,
      source_ref: link.sourceRef,
    });
    if (!ok) setSubmitting(false);
  };

  const title =
    mode === "edit" ? "Edit sighting" : link.sourceRef ? "Verify this store" : "Drop a pin";
  const submitLabel =
    mode === "edit"
      ? "Save changes"
      : notCarried
        ? "Confirmed: Doesn't carry"
        : status === "out_of_stock"
          ? "Confirm: out of stock"
          : "Drop pin";

  return (
    <motion.div
      className={cx(
        "fixed inset-0 z-50 flex justify-center scrim",
        fullscreen ? "items-end" : "items-center p-4",
        collapsed && "hidden"
      )}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          "glass-solid flex w-full flex-col overflow-hidden",
          fullscreen ? "max-h-[92dvh] rounded-t-[28px]" : "max-h-[min(860px,92vh)] max-w-[540px] rounded-[28px]"
        )}
        initial={fullscreen ? { y: "100%" } : { opacity: 0, y: 16, scale: 0.98 }}
        animate={fullscreen ? { y: 0 } : { opacity: 1, y: 0, scale: 1 }}
        exit={fullscreen ? { y: "100%" } : { opacity: 0, y: 12, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 38 }}
      >
        <header className="flex items-center gap-3 px-5 pb-3 pt-4">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-hover text-accent-ink">
            <MapPin size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="display text-[24px] leading-tight text-ink">{title}</h2>
            <p className="text-xs text-ink-faint">Report only what you saw in person.</p>
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <X size={18} />
          </IconButton>
        </header>

        <div className="thin-scrollbar min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-4">
          {voiceEnabled && mode === "new" && (
            <VoiceNote
              matches={voiceMatches}
              onFill={fillFromVoice}
              onUndo={undoVoice}
              onPickMatch={pickLead}
            />
          )}

          {link.sourceRef && (
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-ink-faint px-3 py-2 text-xs text-ink-dim">
              <Link2 size={13} className="flex-none" />
              <span className="min-w-0 flex-1 truncate">
                Prefilled from an unverified lead
                {categoryLabel(link.category) && <> · {categoryLabel(link.category)}</>}
              </span>
              {mode === "new" && (
                <button type="button" onClick={unlink} className="font-semibold text-ink hover:underline">
                  Unlink
                </button>
              )}
            </div>
          )}

          <Field label="Store" htmlFor="pin-name" heard={heard.includes("name")}>
            <div className="relative">
              <input
                id="pin-name"
                className="input"
                value={name}
                onChange={(event) => {
                  unhear("name");
                  setName(event.target.value);
                  setSuggestOpen(true);
                }}
                onFocus={() => setSuggestOpen(true)}
                onBlur={() => window.setTimeout(() => setSuggestOpen(false), 120)}
                placeholder="Store name, e.g. the corner market you're in"
                maxLength={120}
                autoComplete="off"
                autoFocus={!fullscreen && mode === "new" && !initial.name}
              />
              {suggestOpen && suggestions.length > 0 && (
                <ul className="glass-solid absolute inset-x-0 top-full z-10 mt-1.5 overflow-hidden rounded-2xl p-1">
                  {suggestions.map((view) => (
                    <li key={view.lead.id}>
                      <button
                        type="button"
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={() => pickLead(view)}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-hover"
                      >
                        <Radar size={14} className="flex-none text-ink-faint" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-ink">{view.lead.name}</span>
                          <span className="block truncate text-[11px] text-ink-faint">
                            {[categoryLabel(view.lead.category), view.lead.address ?? view.hood]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        <UnverifiedBadge compact />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Field>

          <Field label="Location">
            <div className="well rounded-2xl p-3">
              <div className="flex items-center gap-3">
                <span
                  className={cx(
                    "grid h-9 w-9 flex-none place-items-center rounded-full",
                    location && !outsideSF ? "bg-press text-accent-ink" : "bg-hover text-ink-faint"
                  )}
                >
                  <MapPin size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  {location ? (
                    <>
                      <p className="truncate text-sm font-medium text-ink">
                        {outsideSF ? "Outside San Francisco" : (hood ?? "San Francisco")}
                      </p>
                      <p className="tnum font-mono text-[11px] text-ink-faint">
                        {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-medium text-ink">No location yet</p>
                      <p className="text-[11px] text-ink-faint">
                        Pick a suggested store, tap the map, or use your location.
                      </p>
                    </>
                  )}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onRequestPlace}
                  className="btn-ghost flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold"
                >
                  <Crosshair size={14} />
                  {location ? "Move on map" : "Place on map"}
                </button>
                <button
                  type="button"
                  onClick={locate}
                  disabled={locating}
                  className="btn-ghost flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold"
                >
                  {locating ? <LoaderCircle size={14} className="spin" /> : <LocateFixed size={14} />}
                  I&apos;m here now
                </button>
              </div>
              {outsideSF && (
                <p className="mt-2 text-xs text-stock-out-ink">
                  Zap only tracks stores inside San Francisco. Move the pin into the city.
                </p>
              )}
              {locateFailed && (
                <p className="mt-2 text-xs text-stock-low-ink">
                  Couldn&apos;t get your location. Place the pin on the map instead.
                </p>
              )}
            </div>
            <div className="mt-2">
              {googlePlaces ? (
                <AddressAutocomplete
                  value={address}
                  onChange={setAddress}
                  onPlaceSelect={handlePlace}
                  placeholder="Search an address or place (optional)"
                  className="input"
                />
              ) : (
                <AddressLookup
                  value={address}
                  onChange={setAddress}
                  onPick={(result) => {
                    setAddress(result.label);
                    setLink({});
                    onLocationChange({ lat: result.lat, lng: result.lng });
                  }}
                />
              )}
            </div>
          </Field>

          <Field label="What did you see?" heard={heard.includes("status")}>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Stock status">
              {STATUS_OPTIONS.map((option) => {
                const selected = status === option.value;
                const meta = STOCK_META[option.value];
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      unhear("status");
                      setStatus(selected && allowNoStatus ? null : option.value);
                    }}
                    className="flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left transition-transform active:scale-[0.97]"
                    style={{
                      background: selected ? meta.wash : "var(--hover)",
                      boxShadow: selected
                        ? `inset 0 0 0 1.5px ${meta.color}`
                        : "inset 0 0 0 1px var(--line)",
                    }}
                  >
                    <span style={{ color: meta.ink }}>{option.icon}</span>
                    <span className="min-w-0">
                      <span
                        className="block text-[13px] font-semibold"
                        style={{ color: selected ? meta.ink : "var(--ink)" }}
                      >
                        {option.label}
                      </span>
                      <span className="block truncate text-[11px] text-ink-dim">{option.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Field>

          {notCarried ? (
            <p className="well rounded-2xl px-3.5 py-3 text-[13px] leading-relaxed text-ink-dim">
              Thanks — this saves other people the trip. The store will show as{" "}
              <strong className="font-semibold text-ink">Doesn&apos;t carry</strong> with no price or
              flavors.
            </p>
          ) : (
            <>
              <Field label="Price per tin" optional heard={heard.includes("price")}>
                <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Price range">
                  {PRICE_TIERS.map((tier) => {
                    const selected = price === tier.range;
                    return (
                      <button
                        key={tier.range}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          unhear("price");
                          setPrice(selected ? "" : tier.range);
                        }}
                        className="tnum rounded-xl px-1 py-2.5 font-mono text-xs font-bold transition-transform active:scale-95"
                        style={{
                          color: tier.ink,
                          background: selected ? "var(--raised)" : "var(--hover)",
                          boxShadow: selected
                            ? `inset 0 0 0 2px ${tier.color}, 0 0 calc(18px * var(--halo)) -4px ${tier.color}, var(--shadow-sm)`
                            : "inset 0 0 0 1px var(--line)",
                        }}
                      >
                        {tier.range.replace(/\s/g, "")}
                      </button>
                    );
                  })}
                </div>
              </Field>

              <Field
                label="Flavors on the shelf"
                optional
                heard={heard.includes("flavors")}
                aside={flavors.length > 0 ? `${flavors.length} selected` : undefined}
              >
                <div className="grid grid-cols-4 gap-x-1 gap-y-3 sm:grid-cols-6">
                  {FLAVORS.map((flavor) => {
                    const selected = flavors.includes(flavor.name);
                    return (
                      <button
                        key={flavor.id}
                        type="button"
                        role="checkbox"
                        aria-checked={selected}
                        onClick={() => toggleFlavor(flavor.name)}
                        className="flex flex-col items-center gap-1.5 rounded-xl py-1"
                      >
                        <FlavorPuck flavor={flavor} size={40} active={selected} dim={!selected} />
                        <span
                          className={cx(
                            "max-w-full truncate text-[10px] leading-none",
                            selected ? "font-semibold text-ink" : "text-ink-faint"
                          )}
                        >
                          {flavor.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {customFlavors.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {customFlavors.map((entry) => (
                      <button
                        key={entry}
                        type="button"
                        onClick={() => toggleFlavor(entry)}
                        className="btn-ghost flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px]"
                        aria-label={`Remove ${entry}`}
                      >
                        {entry} <X size={11} />
                      </button>
                    ))}
                  </div>
                )}
              </Field>
            </>
          )}

          <Field label="Notes" optional htmlFor="pin-notes" heard={heard.includes("notes")}>
            <textarea
              id="pin-notes"
              className="input min-h-[72px] resize-none"
              value={notes}
              onChange={(event) => {
                unhear("notes");
                setNotes(event.target.value);
              }}
              placeholder="Behind the counter, ask for 6mg, cash only…"
              maxLength={600}
              rows={2}
            />
          </Field>
        </div>

        <footer className="safe-bottom border-t border-line px-5 pt-3">
          {preview && (
            <p className="mb-2 text-[11px] leading-snug text-ink-faint">
              No database is connected, so this sighting is saved on this device only.
            </p>
          )}
          <button
            type="submit"
            disabled={!canSubmit}
            className="btn-accent mb-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold"
          >
            {submitting && <LoaderCircle size={16} className="spin" />}
            {submitLabel}
          </button>
        </footer>
      </motion.form>
    </motion.div>
  );
}

function Field({
  label,
  optional = false,
  heard = false,
  aside,
  htmlFor,
  children,
}: {
  label: string;
  optional?: boolean;
  /** Filled from a voice note and not yet touched by hand. */
  heard?: boolean;
  aside?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-2 flex items-baseline gap-2">
        <label htmlFor={htmlFor} className="eyebrow">
          {label}
        </label>
        {heard ? (
          <span className="flex items-center gap-1 self-center rounded-full bg-press px-1.5 py-0.5 text-[10px] font-semibold text-accent-ink">
            <Mic size={10} /> heard
          </span>
        ) : (
          optional && <span className="text-[10px] text-ink-faint">optional</span>
        )}
        {aside && <span className="ml-auto text-[11px] font-medium text-accent-ink">{aside}</span>}
      </div>
      {children}
    </div>
  );
}
