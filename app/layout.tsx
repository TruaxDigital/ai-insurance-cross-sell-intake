import type { Metadata } from "next";
import { Roboto } from "next/font/google";
import "./globals.css";

const roboto = Roboto({ subsets: ["latin"], weight: ["300", "400", "500", "700"], display: "swap", variable: "--font-roboto" });

export const metadata: Metadata = {
  title: "Cross-Sell Intake | Ai Insurance Organization",
  description: "Internal tool for logging every line of business and X-date on an account.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA" className={roboto.variable}>
      <body style={{ fontFamily: "var(--font-roboto), Roboto, 'Helvetica Neue', Arial, sans-serif" }}>{children}</body>
    </html>
  );
}
