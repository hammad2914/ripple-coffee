import type { Metadata, Viewport } from "next";
import { Host_Grotesk } from "next/font/google";
import "./globals.css";

const host = Host_Grotesk({ variable: "--font-host", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Ripple, specialty coffee in Lahore",
  description:
    "Single-origin espresso, a slow bar and a bakery at three addresses in Lahore: M.M. Alam Road, DHA Phase 3 and Main Boulevard.",
  openGraph: {
    title: "Ripple Coffee Co.",
    description: "What time is it in Lahore? There’s a coffee for that.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#cbb99a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${host.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
