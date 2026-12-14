"use client";

import dynamic from "next/dynamic";
import { useAppMode } from "@/lib/bird/mode";
import Splash from "./Splash";

// The app is a live map driven by browser state (viewport, geolocation,
// local storage), so it renders on the client only. The server sends the splash.
const ZapApp = dynamic(() => import("./ZapApp"), {
  ssr: false,
  loading: () => <Splash />,
});

const BirdMode = dynamic(() => import("./bird/BirdMode"), {
  ssr: false,
  loading: () => <Splash label="Waking the birds" />,
});

export default function AppLoader() {
  return useAppMode() === "bird" ? <BirdMode /> : <ZapApp />;
}
