import type { Metadata } from "next";
import "@fontsource-variable/rubik";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/spline-sans-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "AI Opportunity Radar", template: "%s · AI Opportunity Radar" },
  description: "Hackathons, conferences, workshops and AI/ML challenges, filtered for your eligibility and location.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-svh">{children}</body>
    </html>
  );
}
