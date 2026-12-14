"use client";

import { Camera, CircleHelp, Eye, Feather, ScanSearch } from "lucide-react";
import { CONFIDENCE_LABEL, ageLabel, type BirdId, type Confidence } from "@/lib/bird/types";
import { cx } from "@/lib/utils";

function ConfidenceChip({ confidence }: { confidence: Confidence }) {
  return (
    <span
      data-confidence={confidence}
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
        confidence === "high" && "bg-accent-wash text-accent-ink",
        confidence === "medium" && "well text-ink",
        confidence === "low" && "well text-ink-dim",
      )}
    >
      <span
        className={cx(
          "h-1.5 w-1.5 rounded-full",
          confidence === "high" ? "bg-accent" : confidence === "medium" ? "bg-amber" : "bg-ink-faint",
        )}
      />
      {CONFIDENCE_LABEL[confidence]}
    </span>
  );
}

function Cues({ items }: { items: string[] }) {
  return (
    <ul className="mt-1.5 space-y-1">
      {items.map((item) => (
        <li key={item} className="flex gap-2 text-[13px] leading-snug text-ink">
          <span className="mt-[7px] h-1 w-1 flex-none rounded-full bg-accent" />
          {item}
        </li>
      ))}
    </ul>
  );
}

export default function BirdResult({ result, onAgain }: { result: BirdId; onAgain: () => void }) {
  const again = (
    <button
      type="button"
      onClick={onAgain}
      className="btn-accent mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold"
    >
      <Camera size={16} /> New photo
    </button>
  );

  if (!result.birdFound || !result.species) {
    return (
      <div data-testid="bird-result" className="space-y-2">
        <p className="eyebrow">Bird ID</p>
        <h2 className="display text-[28px] leading-tight text-ink">
          {result.birdFound ? "Can't tell which bird" : "No bird spotted"}
        </h2>
        <p className="text-sm text-ink-dim">
          {result.birdFound
            ? "There's a bird here, but not enough of it shows to name the species."
            : "Get closer or use zoom so the bird fills more of the frame."}
        </p>
        {result.imageIssues.length > 0 && <Cues items={result.imageIssues} />}
        {again}
      </div>
    );
  }

  const { species, age } = result;
  return (
    <div data-testid="bird-result">
      <p className="eyebrow">Bird ID</p>
      <h2 className="display mt-1 text-[30px] leading-[1.05] text-ink">{species.commonName}</h2>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        {species.scientificName && (
          <span className="text-sm italic text-ink-dim">{species.scientificName}</span>
        )}
        <ConfidenceChip confidence={species.confidence} />
      </div>

      {age && (
        <section data-testid="bird-age" className="well mt-4 rounded-2xl p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-dim">
              <Feather size={13} className="text-accent-ink" /> Age class
            </p>
            <ConfidenceChip confidence={age.confidence} />
          </div>
          <p className="mt-1 text-lg font-bold text-ink">{ageLabel(age)}</p>
          {age.cues.length > 0 && <Cues items={age.cues} />}
          <p className="mt-2 text-[12px] leading-snug text-ink-faint">
            {age.limits} Read from plumage; a photo can&apos;t show age in years.
          </p>
        </section>
      )}

      {species.fieldMarks.length > 0 && (
        <section className="mt-4">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-dim">
            <Eye size={13} className="text-accent-ink" /> Field marks seen
          </p>
          <Cues items={species.fieldMarks} />
        </section>
      )}

      {result.alternatives.length > 0 && (
        <section className="mt-4">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-dim">
            <CircleHelp size={13} className="text-accent-ink" /> Could also be
          </p>
          <ul className="mt-1.5 space-y-2">
            {result.alternatives.map((alt) => (
              <li key={alt.commonName} className="text-[13px] leading-snug">
                <span className="font-semibold text-ink">{alt.commonName}</span>
                {alt.scientificName && <span className="italic text-ink-faint"> {alt.scientificName}</span>}
                {alt.distinguishing && <span className="block text-ink-dim">{alt.distinguishing}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.imageIssues.length > 0 && (
        <section className="mt-4">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-dim">
            <ScanSearch size={13} className="text-accent-ink" /> Photo limits
          </p>
          <Cues items={result.imageIssues} />
        </section>
      )}

      {again}
    </div>
  );
}
