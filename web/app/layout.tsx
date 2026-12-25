import type { Metadata } from "next";
import "@fontsource/space-grotesk/400.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "LIGHT & GRAIN — Personal DSLR Photographic Archive",
  description:
    "Matte editorial photography monograph and Nikon D3000 archive served from an always-on Raspberry Pi 4 edge media node.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#FAF7F0] text-[#111811] antialiased selection:bg-[#111811] selection:text-[#FAF7F0]">
        <div
          aria-hidden="true"
          className="paper-grain pointer-events-none fixed inset-0 z-0"
        />
        <div className="relative z-10">{children}</div>
      </body>
    </html>
  );
}
