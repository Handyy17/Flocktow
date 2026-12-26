import type { Page } from "@playwright/test";

export const confirmation = (page: Page) => page.getByRole("alertdialog");

export function toastMessage(page: Page, type?: "error" | "warning" | "success" | "info") {
  return page.locator(type ? `[data-sonner-toast][data-type="${type}"]` : "[data-sonner-toast]");
}
