"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export type CameraStatus = "starting" | "live" | "denied" | "unavailable" | "error";

const CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: { ideal: "environment" },
    width: { ideal: 3840 },
    height: { ideal: 2160 },
  },
};

function describe(error: unknown): CameraStatus {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "unavailable";
  return "error";
}

/**
 * The rear camera, streamed into `videoRef`. iOS freezes a home-screen web
 * app's camera when it goes to the background, so the stream is released when
 * the page is hidden and opened again when it comes back.
 */
export function useCamera(videoRef: RefObject<HTMLVideoElement | null>, active: boolean) {
  const [status, setStatus] = useState<CameraStatus>("starting");
  const stream = useRef<MediaStream | null>(null);
  const attempt = useRef(0);

  const stop = useCallback(() => {
    attempt.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, [videoRef]);

  const start = useCallback(async () => {
    stop();
    const id = attempt.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      return;
    }
    setStatus("starting");
    try {
      const media = await navigator.mediaDevices.getUserMedia(CONSTRAINTS);
      if (id !== attempt.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      media.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (id === attempt.current) setStatus("error");
      });
      const video = videoRef.current;
      if (video) {
        video.srcObject = media;
        video.muted = true;
        video.setAttribute("playsinline", "");
        await video.play().catch(() => undefined);
      }
      setStatus("live");
    } catch (error) {
      if (id === attempt.current) setStatus(describe(error));
    }
  }, [stop, videoRef]);

  useEffect(() => {
    if (!active) {
      stop();
      return;
    }
    // Opening the camera is the external system this effect syncs with.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void start();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") stop();
      else void start();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, [active, start, stop]);

  return { status, retry: start };
}
