import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/AppShell";
import { ThemeProvider } from "@/hooks/useTheme";
import { ToastProvider } from "@/hooks/useToast";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "MiniOS — OS Resource Management Simulator",
    template: "%s · MiniOS",
  },
  description:
    "An operating-system resource management and systems engineering simulator: CPU scheduling, memory allocation, page replacement, process lifecycles and deadlock analysis, backed by a compiled C++ engine.",
  applicationName: "MiniOS",
};

const themeScript = `(function(){try{var t=localStorage.getItem('minios-theme');var d=t==='dark'||((!t||t==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');}document.documentElement.style.colorScheme=d?'dark':'light';}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="bg-slate-50 font-sans text-slate-950 antialiased dark:bg-slate-950 dark:text-slate-100">
        <ThemeProvider>
          <ToastProvider>
            <AppShell>{children}</AppShell>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
