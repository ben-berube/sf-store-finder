"use client";

import { ChevronRight, Crown, Eye, EyeOff, RefreshCw, ThumbsUp } from "lucide-react";
import { useState } from "react";
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  type Candidate,
  type CandidateCategory,
  type CandidateSourceMeta,
} from "@/lib/candidates";
import { distanceFrom } from "@/lib/filters";
import { parseFlavors } from "@/lib/flavors";
import { formatPrice } from "@/lib/pricing";
import { pinStatus, STATUS_META, type LatLng, type Pin } from "@/lib/types";
import { cx, formatDistance, lastVerifiedAt, timeAgo } from "@/lib/utils";
import type { LoadState } from "@/hooks/usePins";
import { FlavorDots, LeadGlyph, SampleBadge, UnverifiedBadge } from "./ui";

export type ListTab = "verified" | "leads";

interface StoreListProps {
  tab: ListTab;
  onTabChange(tab: ListTab): void;

  pins: Pin[];
  pinsState: LoadState;
  /** Whether any verified sighting exists before filtering. */
  hasAnyPins: boolean;
  bestPinId: string | null;
  selectedPinId: string | null;
  onSelectPin(pin: Pin): void;
  onClearFilters(): void;
  onReloadPins(): void;

  leads: Candidate[];
  leadsState: LoadState;
  leadSources: CandidateSourceMeta[];
  showLeads: boolean;
  category: CandidateCategory | null;
  onShowLeadsChange(show: boolean): void;
  onCategoryChange(category: CandidateCategory | null): void;
  onSelectLead(lead: Candidate): void;
  onRetryLeads(): void;

  /** The user's location, when shared. Distances are never estimated otherwise. */
  userLocation: LatLng | null;
  now: number;
}

const PAGE = 40;

export function StoreList(props: StoreListProps) {
  const { tab, onTabChange, pins, leads, leadsState } = props;

  return (
    <div>
      <div className="well grid grid-cols-2 gap-1 rounded-[14px] p-1" role="tablist">
        <TabButton
          selected={tab === "verified"}
          onClick={() => onTabChange("verified")}
          label="Verified"
          count={pins.length}
          glyph={<span className="h-2 w-2 rounded-full bg-in-stock" />}
        />
        <TabButton
          selected={tab === "leads"}
          onClick={() => onTabChange("leads")}
          label="Needs check"
          count={leadsState === "ready" ? leads.length : null}
          glyph={<LeadGlyph className="!h-3 !w-3 [&>span]:hidden" />}
        />
      </div>

      <div className="mt-3">
        {tab === "verified" ? <VerifiedList {...props} /> : <LeadList {...props} />}
      </div>
    </div>
  );
}

function TabButton({
  selected,
  onClick,
  label,
  count,
  glyph,
}: {
  selected: boolean;
  onClick(): void;
  label: string;
  count: number | null;
  glyph: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={cx(
        "flex h-9 items-center justify-center gap-2 rounded-[10px] text-[13px] font-medium transition-all duration-300",
        selected
          ? "bg-raised text-ink shadow-[inset_0_1px_0_#fff,0_1px_2px_rgba(23,22,20,0.14),0_3px_8px_-3px_rgba(23,22,20,0.18)]"
          : "text-ink-3 hover:text-ink"
      )}
    >
      {glyph}
      {label}
      {count !== null && <span className="num text-[11px] opacity-60">{count.toLocaleString()}</span>}
    </button>
  );
}

function ShowMore({ remaining, onClick }: { remaining: number; onClick(): void }) {
  return (
    <button type="button" className="btn btn-plain btn-sm mt-3 w-full" onClick={onClick}>
      Show {Math.min(PAGE, remaining)} more
      <span className="num text-[11px] text-ink-3">{remaining.toLocaleString()} left</span>
    </button>
  );
}

function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-[18px] border border-dashed border-line-strong px-5 py-8 text-center">
      <div className="display text-[24px] text-ink">{title}</div>
      <p className="mx-auto mt-2 max-w-[30ch] text-[13px] leading-relaxed text-ink-2">{body}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

function Skeletons() {
  return (
    <div className="flex flex-col gap-2" aria-busy>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skeleton h-[74px]" style={{ animationDelay: `${i * 90}ms` }} />
      ))}
    </div>
  );
}

function VerifiedList({
  pins,
  pinsState,
  hasAnyPins,
  bestPinId,
  selectedPinId,
  onSelectPin,
  onClearFilters,
  onReloadPins,
  onTabChange,
  userLocation,
  now,
}: StoreListProps) {
  const [limit, setLimit] = useState(PAGE);

  if (pinsState === "loading") return <Skeletons />;
  if (pinsState === "error") {
    return (
      <Empty
        title="Couldn't load sightings"
        body="The sightings service didn't answer. Nothing is shown rather than something stale."
        action={
          <button type="button" className="btn btn-plain btn-sm" onClick={onReloadPins}>
            <RefreshCw size={14} /> Try again
          </button>
        }
      />
    );
  }
  if (!hasAnyPins) {
    return (
      <Empty
        title="No sightings yet"
        body="Nobody has reported a store. Check one near you and be the first on the map."
        action={
          <button type="button" className="btn btn-ink btn-sm" onClick={() => onTabChange("leads")}>
            See stores to check
          </button>
        }
      />
    );
  }
  if (pins.length === 0) {
    return (
      <Empty
        title="Nothing matches"
        body="No verified sighting fits these filters. Loosen them, or scout a store in this area."
        action={
          <button type="button" className="btn btn-plain btn-sm" onClick={onClearFilters}>
            Clear filters
          </button>
        }
      />
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-2">
        {pins.slice(0, limit).map((pin) => (
          <li key={pin.id}>
            <PinCard
              pin={pin}
              best={pin.id === bestPinId}
              selected={pin.id === selectedPinId}
              distance={distanceFrom(userLocation, pin)}
              now={now}
              onSelect={onSelectPin}
            />
          </li>
        ))}
      </ul>
      {pins.length > limit && (
        <ShowMore remaining={pins.length - limit} onClick={() => setLimit(limit + PAGE)} />
      )}
    </>
  );
}

function PinCard({
  pin,
  best,
  selected,
  distance,
  now,
  onSelect,
}: {
  pin: Pin;
  best: boolean;
  selected: boolean;
  distance: number | null;
  now: number;
  onSelect(pin: Pin): void;
}) {
  const status = pinStatus(pin);
  const meta = STATUS_META[status];
  const price = status === "not_carried" ? null : formatPrice(pin.price);
  const flavors = status === "not_carried" ? [] : parseFlavors(pin.flavors);
  const muted = status === "not_carried" || status === "out_of_stock";

  return (
    <button
      type="button"
      onClick={() => onSelect(pin)}
      aria-current={selected}
      className={cx(
        "card group flex w-full items-stretch gap-3 rounded-[18px] p-3.5 text-left transition-[transform,box-shadow,border-color] duration-300 ease-out hover:-translate-y-px hover:border-line-strong hover:shadow-panel active:scale-[0.99]",
        selected && "!border-ink/40",
        pin.pending && "pulse-soft"
      )}
    >
      <span
        className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full"
        style={
          status === "not_carried"
            ? { boxShadow: `inset 0 0 0 1.5px ${meta.color}` }
            : { background: meta.color, boxShadow: `0 0 0 3px ${meta.soft}` }
        }
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cx("truncate text-[15px] font-semibold tracking-tight", muted && "text-ink-2")}>
            {pin.name}
          </span>
          {pin.sample && <SampleBadge className="!h-[18px] flex-none !px-1.5 !text-[9px]" />}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <span className="truncate">
            {[
              pin.neighborhood,
              distance !== null ? formatDistance(distance) : null,
              meta.label,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        <span className="mt-2 flex items-center gap-2.5 text-[11.5px] text-ink-3">
          <FlavorDots names={flavors} />
          <span className="truncate">
            {pin.pending ? "Saving…" : `Verified ${timeAgo(lastVerifiedAt(pin), now).toLowerCase()}`}
          </span>
          {(pin.confirmations ?? 0) > 1 && (
            <span className="num inline-flex flex-none items-center gap-1">
              <ThumbsUp size={11} strokeWidth={2.2} />
              {pin.confirmations}
            </span>
          )}
        </span>
      </span>
      <span className="flex flex-none flex-col items-end justify-between">
        {price ? (
          <span className="num text-[17px] font-semibold tracking-tight text-ink">{price}</span>
        ) : (
          <span className="text-[12px] text-ink-3">{status === "not_carried" ? "—" : "No price"}</span>
        )}
        {best ? (
          <span className="badge bg-accent text-white">
            <Crown size={11} strokeWidth={2.4} /> Best price
          </span>
        ) : (
          <ChevronRight
            size={16}
            className="text-ink-3 transition-transform group-hover:translate-x-0.5"
          />
        )}
      </span>
    </button>
  );
}

function sourceLine(source: CandidateSourceMeta, now: number): string {
  const when = source.fetchedAt ? timeAgo(source.fetchedAt, now).toLowerCase() : null;
  switch (source.status) {
    case "live":
    case "cached":
      return `${source.label} · ${source.count.toLocaleString()} stores · fetched ${when ?? "recently"}`;
    case "snapshot":
      return `${source.label} · saved snapshot from ${when ?? "earlier"}`;
    case "unavailable":
      return `${source.label} · not responding`;
    case "disabled":
      return `${source.label} · off`;
    default: {
      const unhandled: never = source.status;
      return unhandled;
    }
  }
}

function LeadList({
  leads,
  leadsState,
  leadSources,
  showLeads,
  category,
  onShowLeadsChange,
  onCategoryChange,
  onSelectLead,
  onRetryLeads,
  userLocation,
  now,
}: StoreListProps) {
  const [limit, setLimit] = useState(PAGE);

  return (
    <>
      <div className="rounded-[18px] border border-dashed border-ink/25 p-3.5">
        <div className="flex items-start gap-3">
          <LeadGlyph className="mt-0.5" />
          <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-ink-2">
            <span className="font-semibold text-ink">Real stores nobody has checked yet.</span> We
            don&apos;t know whether any of them carry Zyn. Go look, then tap the store to report
            what you found.
          </p>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="min-w-0 truncate text-[11px] text-ink-3">
            {leadSources.map((s) => sourceLine(s, now)).join("  ·  ") || "OpenStreetMap"}
          </span>
          <button
            type="button"
            className="btn btn-plain btn-sm flex-none"
            aria-pressed={showLeads}
            onClick={() => onShowLeadsChange(!showLeads)}
          >
            {showLeads ? <Eye size={14} /> : <EyeOff size={14} />}
            {showLeads ? "On map" : "Hidden"}
          </button>
        </div>
      </div>

      <div className="no-scrollbar fade-x-end -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4">
        <button
          type="button"
          className="chip"
          aria-pressed={category === null}
          onClick={() => onCategoryChange(null)}
        >
          All types
        </button>
        {CATEGORY_ORDER.map((c) => (
          <button
            key={c}
            type="button"
            className="chip"
            aria-pressed={category === c}
            onClick={() => onCategoryChange(category === c ? null : c)}
          >
            {CATEGORY_META[c].plural}
          </button>
        ))}
      </div>

      <div className="mt-3">
        {leadsState === "loading" ? (
          <Skeletons />
        ) : leadsState === "error" ? (
          <Empty
            title="Store list unavailable"
            body="OpenStreetMap didn't answer, so no stores are listed. We'd rather show nothing than guess."
            action={
              <button type="button" className="btn btn-plain btn-sm" onClick={onRetryLeads}>
                <RefreshCw size={14} /> Try again
              </button>
            }
          />
        ) : leads.length === 0 ? (
          <Empty
            title="All checked here"
            body="No unverified stores match. Try another neighborhood or store type."
          />
        ) : (
          <>
            <ul className="flex flex-col gap-2">
              {leads.slice(0, limit).map((lead) => (
                <li key={lead.id}>
                  <LeadCard
                    lead={lead}
                    distance={distanceFrom(userLocation, lead)}
                    onSelect={onSelectLead}
                  />
                </li>
              ))}
            </ul>
            {leads.length > limit && (
              <ShowMore remaining={leads.length - limit} onClick={() => setLimit(limit + PAGE)} />
            )}
          </>
        )}
      </div>
    </>
  );
}

function LeadCard({
  lead,
  distance,
  onSelect,
}: {
  lead: Candidate;
  distance: number | null;
  onSelect(lead: Candidate): void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(lead)}
      className="group flex w-full items-start gap-3 rounded-[18px] border border-dashed border-ink/25 bg-surface p-3.5 text-left transition-[transform,border-color,background-color] duration-300 ease-out hover:-translate-y-px hover:border-ink/50 hover:bg-raised active:scale-[0.99]"
    >
      <LeadGlyph className="mt-0.5" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold tracking-tight text-ink-2">
          {lead.name}
        </span>
        <span className="mt-0.5 block truncate text-[12.5px] text-ink-3">
          {[
            CATEGORY_META[lead.category].label,
            lead.neighborhood,
            distance !== null ? formatDistance(distance) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {lead.address && (
          <span className="mt-0.5 block truncate text-[12px] text-ink-3">{lead.address}</span>
        )}
        <UnverifiedBadge className="mt-2" />
      </span>
      <span className="mt-0.5 inline-flex flex-none items-center gap-0.5 text-[12px] font-medium text-ink-2">
        Check
        <ChevronRight size={15} className="transition-transform group-hover:translate-x-0.5" />
      </span>
    </button>
  );
}
