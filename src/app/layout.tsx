import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BalkanExpatHub",
  description: "Taxes and compliance for expats freelancing and running companies in Bulgaria.",
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
