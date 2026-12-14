import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif, Tilt_Neon } from "next/font/google";
import { themeToCss } from "@/lib/solar/apply";
import { SOLAR_BOOT_SCRIPT } from "@/lib/solar/boot-script.generated";
import { T_SUNLIT } from "@/lib/solar/phase";
import { buildTheme } from "@/lib/solar/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const tiltNeon = Tilt_Neon({
  variable: "--font-tilt-neon",
  subsets: ["latin"],
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

// The server has no clock it can trust for the visitor, so it renders steady
// daylight. The inline script below runs before the first paint and replaces
// it with the theme for the San Francisco sun at that moment.
const DAYLIGHT = buildTheme({ t: T_SUNLIT });
const DAYLIGHT_CSS = themeToCss(DAYLIGHT);

export const metadata: Metadata = {
  title: "Zap — SF Zyn Radar",
  description:
    "Community-powered radar for Zyn in San Francisco corner stores. Verified prices, flavors and stock by neighborhood, plus unverified leads waiting for a scout, in a theme that follows the real San Francisco sun from porcelain noon to neon fog.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Zap",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: DAYLIGHT.themeColor,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The boot script styles <html> before React hydrates it.
    <html lang="en" suppressHydrationWarning>
      <head>
        <style id="solar-daylight" dangerouslySetInnerHTML={{ __html: DAYLIGHT_CSS }} />
        <script id="solar-boot" dangerouslySetInnerHTML={{ __html: SOLAR_BOOT_SCRIPT }} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${tiltNeon.variable} ${instrumentSerif.variable} font-sans antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
