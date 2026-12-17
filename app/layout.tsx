import type { Metadata } from "next";
import { Roboto, Roboto_Condensed } from "next/font/google";
import "./globals.css";

const roboto = Roboto({ subsets: ["latin"], weight: ["300", "400", "500", "700"], display: "swap", variable: "--font-roboto" });
// Display face for page titles only: the brand's web stand-in for Trade Gothic Bold No.2.
const condensed = Roboto_Condensed({ subsets: ["latin"], weight: ["700"], display: "swap", variable: "--font-condensed" });

export const metadata: Metadata = {
  title: "Producer Portal | Ai Insurance Organization",
  description: "Internal portal for Ai Insurance Organization producers: daily plan, book of business, cross-sell intake and service tickets.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA" className={`${roboto.variable} ${condensed.variable}`}>
      <body style={{ fontFamily: "var(--font-roboto), Roboto, 'Helvetica Neue', Arial, sans-serif" }}>{children}</body>
    </html>
  );
}
