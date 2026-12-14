"use client";

import dynamic from "next/dynamic";
import Splash from "./Splash";

// The app is a live map driven by browser state (viewport, geolocation,
// local storage), so it renders on the client only. The server sends the splash.
const ZapApp = dynamic(() => import("./ZapApp"), {
  ssr: false,
  loading: () => <Splash />,
});

export default function AppLoader() {
  return <ZapApp />;
}
