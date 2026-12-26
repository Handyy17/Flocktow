import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import { AppToaster } from "@/components/ui/sonner";
import { configuredLogo } from "@/lib/branding/logo";
import { themeKey } from "@/lib/storage";
import "@/styles/flocktow.css";
import "@/styles/smart-import.css";
import "@/styles/branding.css";
import "@/styles/chrome.css";
import "@/styles/ui.css";

export const metadata: Metadata = { title: "Flocktow — Business Dashboard" };
export const viewport: Viewport = { themeColor: "#111115" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const branding = { "--flocktow-logo": await configuredLogo() } as CSSProperties;
  // Extensions such as Tag Assistant can add attributes to <html> before hydration.
  return (
    <html lang="id" suppressHydrationWarning>
      <body style={branding} suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html:
          `try { document.body.classList.toggle('light', localStorage.getItem(${JSON.stringify(themeKey)}) === 'light') } catch {}` }} />
        {children}
        <AppToaster />
      </body>
    </html>
  );
}
