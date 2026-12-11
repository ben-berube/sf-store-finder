import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Tilt_Neon } from "next/font/google";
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

export const metadata: Metadata = {
  title: "Zap — SF Zyn Radar",
  description:
    "Community-powered radar for Zyn in San Francisco corner stores. Verified prices, flavors and stock by neighborhood, plus unverified leads waiting for a scout.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Zap",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#05060a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${tiltNeon.variable} font-sans antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
