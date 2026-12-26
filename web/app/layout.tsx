import type { Metadata, Viewport } from "next";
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
    "Matte editorial photography monograph and Nikon D3000 archive served locally on Raspberry Pi 4.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const THEME_INIT_SCRIPT = `(() => {
  try {
    const stored = localStorage.getItem("photocol-theme");
    const theme = stored === "dark" || stored === "light"
      ? stored
      : (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.dataset.theme = theme;
  } catch (e) {}
})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen overflow-x-clip bg-[var(--bg-paper)] text-[var(--ink-primary)] antialiased">
        <div
          aria-hidden="true"
          className="paper-grain pointer-events-none fixed inset-0 z-0"
        />
        <div className="relative z-10">{children}</div>
      </body>
    </html>
  );
}
