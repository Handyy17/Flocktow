import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@/styles/flocktow.css";
import "@/styles/smart-import.css";

export const metadata: Metadata = { title: "Flocktow — Business Dashboard" };
export const viewport: Viewport = { themeColor: "#111115" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html:
          `try { document.body.classList.toggle('light', localStorage.getItem('flocktow_theme') === 'light') } catch {}` }} />
        {children}
      </body>
    </html>
  );
}
