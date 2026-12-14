"use client";

import { BookOpen, ChevronLeft, ChevronRight, Footprints, MapPin, Pause, Play, Sparkles, Star, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import { flavorByName } from "@/lib/flavors";
import { nightStyle } from "@/lib/night-sky";
import { scoutFetch } from "@/lib/scout-client";
import type { Scout } from "@/lib/scouts";
import { cx } from "@/lib/utils";
import { formatMiles } from "@/lib/walks";
import { MADE_UP_LABEL, type WrappedData, type WrappedMonth, type WrappedStory } from "@/lib/wrapped";
import Constellation, { StarDust } from "./Constellation";
import { FlavorPuck } from "./ui";

const SLIDE_MS = 8000;
const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" });

type Slide =
  | { kind: "intro" }
  | { kind: "numbers" }
  | { kind: "sky" }
  | { kind: "month"; month: WrappedMonth }
  | { kind: "flavor" }
  | { kind: "outro" };

function slideKey(slide: Slide): string {
  return slide.kind === "month" ? `month-${slide.month.month}` : slide.kind;
}

/** Zyn Wrapped as a full-screen story: tap to advance, swipe-free, safe-area aware for iPhone home-screen apps. */
export default function WrappedPlayer({ year, onClose }: { year: number; onClose: () => void }) {
  const [data, setData] = useState<WrappedData | null>(null);
  const [scout, setScout] = useState<Scout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stories, setStories] = useState<WrappedStory[] | null>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await scoutFetch(`/api/wrapped?year=${year}`);
        const body = (await response.json()) as { wrapped?: WrappedData; scout?: Scout; error?: string };
        if (!response.ok || !body.wrapped) throw new Error(body.error ?? "Couldn't load your Wrapped");
        if (cancelled) return;
        setData(body.wrapped);
        setScout(body.scout ?? null);
        const active = body.wrapped.months.filter((m) => m.visits.length > 0).length;
        if (body.wrapped.stories.length >= active) {
          setStories(body.wrapped.stories);
          return;
        }
        const written = await scoutFetch("/api/wrapped/stories", { method: "POST", body: JSON.stringify({ year }) });
        const storiesBody = (await written.json()) as { stories?: WrappedStory[] };
        if (!cancelled) setStories(storiesBody.stories ?? []);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Couldn't load your Wrapped");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [year]);

  const slides = useMemo<Slide[]>(() => {
    if (!data) return [{ kind: "intro" }];
    const months = data.months.filter((m) => m.visits.length > 0).map((month) => ({ kind: "month" as const, month }));
    if (months.length === 0) return [{ kind: "intro" }, { kind: "outro" }];
    return [
      { kind: "intro" },
      { kind: "numbers" },
      { kind: "sky" },
      ...months,
      ...(data.topFlavor ? [{ kind: "flavor" as const }] : []),
      { kind: "outro" },
    ];
  }, [data]);

  const last = slides.length - 1;
  const current = slides[Math.min(index, last)];
  const go = useCallback((delta: number) => setIndex((value) => Math.max(0, Math.min(last, value + delta))), [last]);

  useEffect(() => {
    if (paused || !data || index >= last) return;
    const timer = window.setTimeout(() => go(1), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [index, paused, data, last, go]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "ArrowRight" || event.key === " ") go(1);
    else if (event.key === "ArrowLeft") go(-1);
    else if (event.key === "Escape") onClose();
    else return;
    event.preventDefault();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const style = useMemo(
    () => nightStyle(data?.topFlavor ? (flavorByName(data.topFlavor.name) ?? null) : null),
    [data]
  );

  return (
    <motion.div
      className="night-sky fixed inset-0 z-[80] flex flex-col text-ink"
      style={style}
      role="dialog"
      aria-modal="true"
      aria-label={`Zyn Wrapped ${year}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      data-testid="wrapped-player"
    >
      <StarDust seed={year + index} count={90} />

      <div className="safe-top relative z-10 px-3 pt-3">
        <div className="flex gap-1" aria-hidden>
          {slides.map((slide, i) => (
            <div key={slideKey(slide)} className="h-[3px] flex-1 overflow-hidden rounded-full bg-hover">
              {i < index ? (
                <div className="h-full w-full bg-ink" />
              ) : i === index ? (
                <motion.div
                  key={`${index}-${paused}`}
                  className="h-full bg-ink"
                  initial={{ width: paused || !data || i === last ? "100%" : "0%" }}
                  animate={{ width: "100%" }}
                  transition={{ duration: paused || !data || i === last ? 0 : SLIDE_MS / 1000, ease: "linear" }}
                />
              ) : null}
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <span className="sign text-[20px] leading-none">ZAP</span>
          <span className="eyebrow">Zyn Wrapped {year}</span>
          <button
            type="button"
            onClick={() => setPaused(!paused)}
            aria-label={paused ? "Play" : "Pause"}
            className="ml-auto grid h-9 w-9 place-items-center rounded-full text-ink-dim hover:bg-hover"
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Wrapped"
            className="grid h-9 w-9 place-items-center rounded-full text-ink-dim hover:bg-hover"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="relative z-0 min-h-0 flex-1">
        <button type="button" aria-label="Previous" className="absolute inset-y-0 left-0 z-10 w-1/4" onClick={() => go(-1)} />
        <button type="button" aria-label="Next" className="absolute inset-y-0 right-0 z-10 w-3/4" onClick={() => go(1)} />
        <AnimatePresence mode="wait">
          <motion.div
            key={slideKey(current)}
            className="pointer-events-none absolute inset-0 flex flex-col justify-center overflow-hidden px-6 pb-6"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.35 }}
          >
            {error ? (
              <p className="text-center text-sm text-stock-out-ink">{error}</p>
            ) : (
              <SlideBody slide={current} data={data} scout={scout} stories={stories} year={year} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="safe-bottom relative z-20 flex items-center justify-between px-4 pb-3">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={index === 0}
          aria-label="Previous slide"
          className="grid h-10 w-10 place-items-center rounded-full text-ink-dim hover:bg-hover disabled:invisible"
        >
          <ChevronLeft size={18} />
        </button>
        <span className="tnum font-mono text-[11px] text-ink-faint">
          {index + 1} / {slides.length}
        </span>
        {index < last ? (
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="Next slide"
            className="grid h-10 w-10 place-items-center rounded-full text-ink-dim hover:bg-hover"
          >
            <ChevronRight size={18} />
          </button>
        ) : (
          <button type="button" onClick={onClose} className="btn-accent rounded-full px-4 py-2 text-xs font-bold">
            Back to the map
          </button>
        )}
      </div>
    </motion.div>
  );
}

function SlideBody({
  slide,
  data,
  scout,
  stories,
  year,
}: {
  slide: Slide;
  data: WrappedData | null;
  scout: Scout | null;
  stories: WrappedStory[] | null;
  year: number;
}) {
  switch (slide.kind) {
    case "intro":
      return (
        <div className="text-center">
          <p className="eyebrow">{scout?.handle ?? "Scout"}</p>
          <h2 className="display mt-3 text-[52px] leading-[0.95] text-ink">Your {year} in Zyn</h2>
          <p className="mx-auto mt-4 max-w-[30ch] text-[15px] leading-snug text-ink-dim">
            {!data
              ? "Charting your sky…"
              : data.totals.visits === 0
                ? "No store visits logged this year yet. Check in at a Zap store and your sky starts filling in."
                : "Every store run became a star. Here's the sky you drew."}
          </p>
          {data && data.totals.visits > 0 && <p className="mt-8 text-xs text-ink-faint">Tap to begin</p>}
        </div>
      );
    case "numbers": {
      const busiest = data?.busiestMonth ? data.months[data.busiestMonth - 1] : null;
      return (
        <div>
          <p className="eyebrow">The year in numbers</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Big label="store visits" value={String(data?.totals.visits ?? 0)} icon={<MapPin size={16} />} />
            <Big label="different stores" value={String(data?.totals.stores ?? 0)} icon={<Star size={16} />} />
            <Big label="miles walked (est.)" value={formatMiles(data?.totals.miles ?? 0)} icon={<Footprints size={16} />} />
            <Big label="points earned" value={String(data?.totals.points ?? 0)} icon={<Sparkles size={16} />} />
          </div>
          {busiest && (
            <p className="mt-5 text-[15px] leading-snug text-ink-dim">
              Your busiest sky was <span className="font-semibold text-ink">{busiest.name}</span>, with{" "}
              {busiest.visits.length} visits.
            </p>
          )}
        </div>
      );
    }
    case "sky":
      return (
        <div>
          <p className="eyebrow">Twelve skies</p>
          <h2 className="display mt-1 text-[30px] leading-tight text-ink">Each month, a constellation</h2>
          <p className="mt-1 text-xs text-ink-faint">Stars are the stores you visited, where they are in SF. Color is the flavor you logged.</p>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {data?.months.map((month) => (
              <div key={month.month} className="rounded-xl bg-sunk p-1.5 text-center shadow-[inset_0_0_0_1px_var(--line)]">
                {month.stars.length > 0 ? (
                  <Constellation month={month} className="aspect-square w-full" />
                ) : (
                  <div className="grid aspect-square w-full place-items-center text-[9px] text-ink-faint">quiet sky</div>
                )}
                <p className="mt-0.5 text-[10px] font-semibold text-ink-dim">{month.name.slice(0, 3)}</p>
              </div>
            ))}
          </div>
        </div>
      );
    case "month": {
      const { month } = slide;
      const story = stories?.find((s) => s.month === month.month) ?? null;
      const flavorsByDay = month.visits.filter((v) => v.flavors.length > 0);
      return (
        <div className="flex h-full flex-col justify-center gap-3" data-testid={`wrapped-month-${month.month}`}>
          <div>
            <p className="eyebrow">{month.name}</p>
            <h2 className="display text-[30px] leading-tight text-ink">{month.constellation}</h2>
            <p className="text-xs text-ink-faint">
              {month.visits.length} {month.visits.length === 1 ? "visit" : "visits"} · {month.stars.length}{" "}
              {month.stars.length === 1 ? "store" : "stores"} · {formatMiles(month.miles)} mi walked
            </p>
          </div>
          <Constellation month={month} labels className="mx-auto aspect-square w-full max-w-[300px] max-h-[36dvh]" />
          <div>
            <p className="eyebrow mb-1.5">What you bought</p>
            {flavorsByDay.length === 0 ? (
              <p className="text-xs text-ink-faint">No flavors logged this month.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {flavorsByDay.slice(0, 6).flatMap((visit) =>
                  visit.flavors.map((name) => {
                    const flavor = flavorByName(name);
                    return (
                      <li key={`${visit.id}-${name}`} className="flex items-center gap-1.5 rounded-full bg-hover py-0.5 pl-0.5 pr-2.5 text-[11px]">
                        {flavor && <FlavorPuck flavor={flavor} size={18} />}
                        <span className="font-semibold text-ink">{name}</span>
                        <span className="text-ink-faint">{DAY.format(new Date(visit.at))}</span>
                      </li>
                    );
                  })
                )}
              </ul>
            )}
          </div>
          <StoryCard story={story} loading={stories === null} />
        </div>
      );
    }
    case "flavor": {
      const top = data?.topFlavor;
      const flavor = top ? flavorByName(top.name) : undefined;
      return (
        <div className="text-center">
          <p className="eyebrow">Brightest star of {year}</p>
          <div className="mt-6 flex justify-center">{flavor && <FlavorPuck flavor={flavor} size={120} ping />}</div>
          <h2 className="display mt-6 text-[44px] leading-none text-ink">{top?.name}</h2>
          <p className="mt-2 text-[15px] text-ink-dim">
            Logged {top?.count} {top?.count === 1 ? "time" : "times"} across your visits.
          </p>
        </div>
      );
    }
    case "outro":
      return (
        <div className="text-center">
          <h2 className="display text-[40px] leading-tight text-ink">That&apos;s your sky.</h2>
          <p className="mx-auto mt-3 max-w-[32ch] text-[15px] leading-snug text-ink-dim">
            Keep checking in at Zap stores: next year&apos;s constellations start with your next visit.
          </p>
          <p className="mx-auto mt-6 max-w-[34ch] text-[11px] leading-snug text-ink-faint">
            Store names, dates, miles and flavors come from your own visits. The stories are invented for fun.
          </p>
        </div>
      );
    default: {
      const unreachable: never = slide;
      return unreachable;
    }
  }
}

function Big({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-hover p-3.5">
      <span className="text-accent-ink">{icon}</span>
      <p className="tnum mt-1 font-mono text-[34px] font-bold leading-none text-ink">{value}</p>
      <p className="mt-1 text-[11px] text-ink-faint">{label}</p>
    </div>
  );
}

function StoryCard({ story, loading }: { story: WrappedStory | null; loading: boolean }) {
  return (
    <figure className={cx("rounded-2xl border border-dashed border-line-strong bg-hover p-3")} data-testid="made-up-story">
      <figcaption className="mb-1.5 flex items-center gap-1.5">
        <span className="flex items-center gap-1 rounded-full bg-accent-wash px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent-ink">
          <BookOpen size={11} /> {MADE_UP_LABEL}
        </span>
        {story && (
          <span className="text-[10px] text-ink-faint">{story.source === "grok" ? "written by Grok" : "Zap template"}</span>
        )}
      </figcaption>
      {loading || !story ? (
        <div className="space-y-1.5">
          <div className="shimmer h-3 rounded" />
          <div className="shimmer h-3 w-4/5 rounded" />
          <p className="text-[10px] text-ink-faint">Writing a tall tale…</p>
        </div>
      ) : (
        <blockquote className="font-serif text-[16px] italic leading-snug text-ink">{story.text}</blockquote>
      )}
    </figure>
  );
}
