import type { Metadata, Viewport } from "next";
import { Roboto, Roboto_Condensed } from "next/font/google";
import { Toaster } from "@/components/shell/Toaster";
import { PwaSetup } from "@/components/shell/PwaSetup";
import "./globals.css";
// Every route's stylesheet loads here, once, in a fixed order. Pages switch
// without a full reload now, and route CSS stays loaded after a switch, so a
// fixed order keeps the cascade the same whatever page you came from.
import "./today.css";
import "./buddy/buddy.css";
import "./book/book.css";
import "./service/service.css";
import "./report/report.css";

const roboto = Roboto({ subsets: ["latin"], weight: ["300", "400", "500", "700"], display: "swap", variable: "--font-roboto" });
// Display face for page titles only: the brand's web stand-in for Trade Gothic Bold No.2.
const condensed = Roboto_Condensed({ subsets: ["latin"], weight: ["700"], display: "swap", variable: "--font-condensed" });

export const metadata: Metadata = {
  title: "Producer Portal | Ai Insurance Organization",
  description: "Internal portal for Ai Insurance Organization producers: daily plan, book of business, cross-sell intake and service tickets.",
  robots: { index: false, follow: false },
  applicationName: "Producer Portal",
  appleWebApp: { capable: true, title: "Portal", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#011326",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA" className={`${roboto.variable} ${condensed.variable}`}>
      <body style={{ fontFamily: "var(--font-roboto), Roboto, 'Helvetica Neue', Arial, sans-serif" }}>
        {children}
        <Toaster />
        <PwaSetup />
      </body>
    </html>
  );
}
