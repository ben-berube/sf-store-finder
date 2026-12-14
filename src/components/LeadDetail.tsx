"use client";

import { Ban, Clock, ExternalLink, Footprints, MapPin, Navigation, ScanSearch, X } from "lucide-react";
import { candidateSourceName, candidateSourceUrl, categoryLabel } from "@/lib/candidates";
import type { LeadView } from "@/lib/pin-view";
import { getDirectionsUrl } from "@/lib/types";
import { formatDistance, formatWalk } from "@/lib/utils";
import { IconButton, UnverifiedBadge } from "./ui";

export default function LeadDetail({
  view,
  onClose,
  onVerify,
}: {
  view: LeadView;
  onClose: () => void;
  /** Opens the sighting form prefilled with this store. */
  onVerify: (preset?: "not_carried") => void;
}) {
  const { lead, hood, distanceMi } = view;
  const sourceName = candidateSourceName(lead);

  return (
    <article className="flex h-full min-h-0 flex-col">
      <header className="flex items-start gap-2 px-5 pt-4">
        <div className="min-w-0 flex-1">
          <UnverifiedBadge />
          <h2 className="display mt-2 text-[26px] leading-[1.05] text-ink">{lead.name}</h2>
          <p className="mt-0.5 text-[13px] text-ink-dim">
            {[categoryLabel(lead.category), hood].filter(Boolean).join(" · ")}
          </p>
        </div>
        <IconButton label="Close" onClick={onClose} className="-mr-2 -mt-1">
          <X size={18} />
        </IconButton>
      </header>

      <div className="thin-scrollbar mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-5">
        <p className="rounded-2xl border border-dashed border-ink-faint px-3.5 py-3 text-[13px] leading-relaxed text-ink-dim">
          Nobody has checked this store yet.{" "}
          <strong className="font-semibold text-ink">
            We don&apos;t know whether it sells Zyn, which flavors, or at what price.
          </strong>{" "}
          It&apos;s listed only because {sourceName} maps a{" "}
          {categoryLabel(lead.category)?.toLowerCase()} here.
        </p>

        <button
          type="button"
          onClick={() => onVerify()}
          className="btn-accent flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold"
        >
          <ScanSearch size={16} />
          I&apos;m here — verify this store
        </button>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onVerify("not_carried")}
            className="btn-ghost flex flex-1 items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-semibold text-ink-dim"
          >
            <Ban size={13} /> Confirmed: Doesn&apos;t carry
          </button>
          <a
            href={getDirectionsUrl(lead.lat, lead.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-ghost flex flex-1 items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-semibold"
          >
            <Navigation size={13} /> Directions
          </a>
        </div>

        <section>
          <p className="eyebrow mb-2">What the source says</p>
          <dl className="well divide-y divide-line rounded-2xl text-[13px]">
            <Row icon={<MapPin size={14} />} term="Address">
              {lead.address ?? <span className="text-ink-faint">No street address in {sourceName}</span>}
            </Row>
            {lead.openingHours && (
              <Row icon={<Clock size={14} />} term={`Hours per ${sourceName}`}>
                <span className="font-mono text-xs">{lead.openingHours}</span>
              </Row>
            )}
            {distanceMi !== null && (
              <Row icon={<Footprints size={14} />} term="From you">
                {formatDistance(distanceMi)} · {formatWalk(distanceMi)}
              </Row>
            )}
            <Row icon={<span className="font-mono text-[10px]">GPS</span>} term="Coordinates">
              <span className="tnum font-mono text-xs">
                {lead.lat.toFixed(5)}, {lead.lng.toFixed(5)}
              </span>
            </Row>
          </dl>
        </section>

        <a
          href={candidateSourceUrl(lead)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-xs text-ink-faint hover:text-ink-dim"
        >
          <ExternalLink size={12} />
          Source: {sourceName}
          {lead.source === "osm" && " · © OpenStreetMap contributors"}
        </a>
      </div>
    </article>
  );
}

function Row({
  icon,
  term,
  children,
}: {
  icon: React.ReactNode;
  term: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-3.5 py-2.5">
      <span className="mt-0.5 grid w-5 flex-none place-items-center text-ink-faint">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-[10.5px] uppercase tracking-wider text-ink-faint">{term}</dt>
        <dd className="break-words text-ink">{children}</dd>
      </div>
    </div>
  );
}
