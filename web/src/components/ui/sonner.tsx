"use client";

import { Toaster } from "sonner";

export function AppToaster() {
  return <Toaster
    className="flocktow-toaster"
    containerAriaLabel="Pemberitahuan"
    position="bottom-right"
    offset={20}
    mobileOffset={12}
    toastOptions={{
      duration: 4100,
      className: "flocktow-toast",
      closeButtonAriaLabel: "Tutup pemberitahuan",
    }}
    closeButton
  />;
}
