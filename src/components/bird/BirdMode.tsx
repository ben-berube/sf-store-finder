"use client";

import { ArrowLeft, BookOpen, Camera, CameraOff, ImagePlus, RotateCcw, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ZOOM_LEVELS, type Zoom } from "@/lib/bird/frame";
import { BIRD_LOG_KEY, addToLog, parseLog, type BirdLogEntry } from "@/lib/bird/log";
import { setAppMode } from "@/lib/bird/mode";
import { ageLabel, type BirdId } from "@/lib/bird/types";
import { accentFromHex } from "@/lib/solar/theme";
import { solar } from "@/lib/solar/store";
import { readStored, writeStored } from "@/lib/storage";
import { cx } from "@/lib/utils";
import BirdResult from "./BirdResult";
import SecretSign from "./SecretSign";
import { captureFrame, fileToPhoto, thumbnail } from "./photo";
import { useCamera, type CameraStatus } from "./useCamera";

const BIRD_ACCENT = accentFromHex("#2f8a57", "#7be3a4");
// The viewfinder is a camera, black in every solar phase, with white camera chrome on it.
const CAMERA_BLACK = "#000";
const CHROME = "rgba(255, 255, 255, 0.9)";

type Phase = "live" | "identifying" | "result" | "error";

interface Still {
  src: string;
  /** A camera frame was cropped to the screen; a picked photo is shown whole. */
  fit: "cover" | "contain";
}

const CAMERA_MESSAGE: Record<Exclude<CameraStatus, "live">, string> = {
  starting: "Opening the camera…",
  denied: "Camera access is off. Allow it in Settings, or pick a photo instead.",
  unavailable: "No camera here. Pick a photo instead.",
  error: "The camera stopped. Try again, or pick a photo instead.",
};

export default function BirdMode() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const camera = useCamera(videoRef, true);

  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [zoom, setZoom] = useState<Zoom>(1);
  const [phase, setPhase] = useState<Phase>("live");
  const [still, setStill] = useState<Still | null>(null);
  const [result, setResult] = useState<BirdId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<BirdLogEntry[]>(() => parseLog(readStored<unknown>(BIRD_LOG_KEY, [])));
  const [logOpen, setLogOpen] = useState(false);

  useEffect(() => solar.start(), []);
  useEffect(() => solar.setAccent(BIRD_ACCENT), []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/bird-id")
      .then((response) => response.json())
      .then((body: { enabled?: boolean }) => !cancelled && setEnabled(Boolean(body.enabled)))
      .catch(() => !cancelled && setEnabled(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const remember = async (photo: string, found: BirdId) => {
    const thumb = await thumbnail(photo).catch(() => null);
    if (!thumb) return;
    setLog((current) => {
      const next = addToLog(current, { id: crypto.randomUUID(), at: Date.now(), thumb, result: found });
      writeStored(BIRD_LOG_KEY, next);
      return next;
    });
  };

  const identify = async (next: Still) => {
    const id = ++request.current;
    setStill(next);
    setResult(null);
    setError(null);
    setPhase("identifying");
    try {
      const response = await fetch("/api/bird-id", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photo: next.src }),
      });
      const body = (await response.json().catch(() => ({}))) as { result?: BirdId; error?: string };
      if (!response.ok || !body.result)
        throw new Error(body.error ?? "Couldn't identify that one right now.");
      if (id !== request.current) return;
      setResult(body.result);
      setPhase("result");
      if (body.result.birdFound && body.result.species) void remember(next.src, body.result);
    } catch (failure) {
      if (id !== request.current) return;
      setError(failure instanceof Error ? failure.message : "Couldn't identify that one right now.");
      setPhase("error");
    }
  };

  const shoot = () => {
    const video = videoRef.current;
    if (!video || camera.status !== "live" || !video.videoWidth) return;
    void identify({ src: captureFrame(video, zoom), fit: "cover" });
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      void identify({ src: await fileToPhoto(file), fit: "contain" });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't open that photo.");
      setPhase("error");
    }
  };

  const reset = () => {
    request.current += 1;
    setStill(null);
    setResult(null);
    setError(null);
    setPhase("live");
  };

  const openEntry = (entry: BirdLogEntry) => {
    request.current += 1;
    setStill({ src: entry.thumb, fit: "contain" });
    setResult(entry.result);
    setError(null);
    setPhase("result");
    setLogOpen(false);
  };

  const ready = enabled === true;
  const live = phase === "live";

  return (
    <main className="relative h-dvh w-full overflow-hidden" style={{ background: CAMERA_BLACK }}>
      <div className="absolute inset-0 overflow-hidden">
        <video
          ref={videoRef}
          data-testid="bird-camera"
          className="h-full w-full object-cover transition-transform duration-200"
          style={{ transform: `scale(${zoom})` }}
          playsInline
          muted
          autoPlay
        />
        {still && (
          // A data URL from the camera or a picked file; there is nothing for next/image to optimize.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={still.src}
            alt="The photo being identified"
            className={cx(
              "absolute inset-0 h-full w-full",
              still.fit === "cover" ? "object-cover" : "object-contain",
            )}
            style={{ background: CAMERA_BLACK }}
          />
        )}
        {live && camera.status === "live" && (
          <div className="pointer-events-none absolute left-1/2 top-[42%] h-48 w-48 -translate-x-1/2 -translate-y-1/2">
            {[
              "left-0 top-0 border-l-2 border-t-2",
              "right-0 top-0 border-r-2 border-t-2",
              "bottom-0 left-0 border-b-2 border-l-2",
              "bottom-0 right-0 border-b-2 border-r-2",
            ].map((corner) => (
              <span
                key={corner}
                className={cx("absolute h-7 w-7 rounded-[3px]", corner)}
                style={{ borderColor: CHROME }}
              />
            ))}
          </div>
        )}
        {phase === "identifying" && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <motion.div
              className="absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-accent/35 to-transparent"
              initial={{ top: "-15%" }}
              animate={{ top: "105%" }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>
        )}
      </div>

      <header className="safe-top absolute inset-x-0 top-0 z-20 px-2.5 pt-2.5">
        <div className="glass flex items-center gap-2 rounded-[24px] px-3 py-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <SecretSign to="zap" className="sign text-[26px] leading-none">
                BIRD
              </SecretSign>
              <span className="eyebrow truncate">Bird mode</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLogOpen(true)}
            aria-label="Field log"
            className="btn-ghost relative grid h-10 w-10 flex-none place-items-center rounded-full"
          >
            <BookOpen size={17} className="text-accent-ink" />
            {log.length > 0 && (
              <span className="tnum absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9.5px] font-bold text-on-accent">
                {log.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setAppMode("zap")}
            data-testid="back-to-zap"
            className="btn-ghost flex h-10 flex-none items-center gap-1 rounded-full pl-2.5 pr-3.5 text-sm font-semibold"
          >
            <ArrowLeft size={15} /> Zap
          </button>
        </div>
      </header>

      {live && camera.status !== "live" && (
        <div className="absolute inset-x-6 top-1/2 z-10 -translate-y-1/2">
          <div className="glass-solid mx-auto max-w-sm rounded-3xl p-5 text-center">
            {camera.status === "starting" ? (
              <Camera size={22} className="mx-auto text-accent-ink" />
            ) : (
              <CameraOff size={22} className="mx-auto text-accent-ink" />
            )}
            <p className="mt-2 text-sm text-ink">{CAMERA_MESSAGE[camera.status]}</p>
            {camera.status !== "starting" && camera.status !== "unavailable" && (
              <button
                type="button"
                onClick={() => void camera.retry()}
                className="btn-ghost mt-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
              >
                <RotateCcw size={13} /> Try the camera again
              </button>
            )}
          </div>
        </div>
      )}

      <AnimatePresence>
        {live && (
          <motion.div
            key="controls"
            className="safe-bottom absolute inset-x-0 bottom-0 z-20 px-4 pb-5"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
          >
            {enabled === false && (
              <p className="glass-solid mx-auto mb-3 max-w-sm rounded-2xl px-3 py-2 text-center text-xs text-ink">
                Bird ID is offline on this server for now. The camera works, but photos can&apos;t be
                identified yet.
              </p>
            )}
            <div className="mb-4 flex justify-center">
              <div className="glass flex gap-1 rounded-full p-1" role="group" aria-label="Zoom">
                {ZOOM_LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setZoom(level)}
                    aria-pressed={zoom === level}
                    className={cx(
                      "tnum h-8 min-w-11 rounded-full px-2 text-xs font-bold",
                      zoom === level ? "bg-accent text-on-accent" : "text-ink",
                    )}
                  >
                    {level}×
                  </button>
                ))}
              </div>
            </div>
            <div className="mx-auto flex max-w-sm items-center justify-between">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={!ready}
                aria-label="Pick a photo"
                className="glass-solid grid h-12 w-12 place-items-center rounded-full text-ink transition-transform active:scale-95"
                style={{ opacity: ready ? 1 : 0.5 }}
              >
                <ImagePlus size={19} />
              </button>
              <button
                type="button"
                onClick={shoot}
                disabled={!ready || camera.status !== "live"}
                aria-label="Identify the bird"
                data-testid="bird-shutter"
                className="grid h-[76px] w-[76px] place-items-center rounded-full border-4 shadow-lg transition-transform active:scale-95"
                style={{ borderColor: CHROME, opacity: ready && camera.status === "live" ? 1 : 0.4 }}
              >
                <span className="h-[58px] w-[58px] rounded-full" style={{ background: CHROME }} />
              </button>
              <span className="h-12 w-12" aria-hidden />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {phase !== "live" && (
          <motion.section
            key="sheet"
            className="glass-solid safe-bottom thin-scrollbar absolute inset-x-0 bottom-0 z-30 max-h-[74dvh] overflow-y-auto rounded-t-[28px] px-5 pb-6 pt-5"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 38 }}
          >
            {phase === "identifying" && (
              <div className="flex items-center gap-3" role="status">
                <span className="h-5 w-5 flex-none animate-spin rounded-full border-2 border-accent border-t-transparent" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">Looking closely…</p>
                  <p className="text-xs text-ink-dim">Species, field marks and age class</p>
                </div>
                <button
                  type="button"
                  onClick={reset}
                  className="btn-ghost rounded-full px-3 py-1.5 text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            )}
            {phase === "result" && result && <BirdResult result={result} onAgain={reset} />}
            {phase === "error" && (
              <div role="alert">
                <p className="eyebrow">Bird ID</p>
                <p className="mt-1 text-sm text-ink">{error}</p>
                <div className="mt-4 flex gap-2">
                  {still && (
                    <button
                      type="button"
                      onClick={() => void identify(still)}
                      className="btn-accent flex-1 rounded-2xl py-3 text-sm font-bold"
                    >
                      Try again
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={reset}
                    className="btn-ghost flex-1 rounded-2xl py-3 text-sm font-semibold"
                  >
                    New photo
                  </button>
                </div>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {logOpen && (
          <motion.section
            key="log"
            className="glass-solid safe-top safe-bottom absolute inset-0 z-40 flex flex-col"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
          >
            <div className="flex items-center justify-between px-5 pb-3 pt-4">
              <div>
                <p className="eyebrow">On this device</p>
                <h2 className="display text-[28px] leading-tight text-ink">Field log</h2>
              </div>
              <button
                type="button"
                onClick={() => setLogOpen(false)}
                aria-label="Close field log"
                className="btn-ghost grid h-10 w-10 place-items-center rounded-full"
              >
                <X size={17} />
              </button>
            </div>
            <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-6">
              {log.length === 0 ? (
                <p className="mt-6 text-center text-sm text-ink-dim">Birds you identify show up here.</p>
              ) : (
                <ul className="space-y-2">
                  {log.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() => openEntry(entry)}
                        className="well flex w-full items-center gap-3 rounded-2xl p-2 text-left"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={entry.thumb}
                          alt=""
                          className="h-14 w-14 flex-none rounded-xl object-cover"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">
                            {entry.result.species?.commonName ?? "Unknown bird"}
                          </span>
                          <span className="block truncate text-xs text-ink-dim">
                            {entry.result.age ? ageLabel(entry.result.age) : "Age unclear"} ·{" "}
                            {new Date(entry.at).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {log.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setLog([]);
                    writeStored(BIRD_LOG_KEY, []);
                  }}
                  className="mx-auto mt-4 block text-xs font-semibold text-ink-faint underline"
                >
                  Clear the log
                </button>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          void pick(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </main>
  );
}
