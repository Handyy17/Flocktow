import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// Adapted from shadcn/ui Alert to use Flocktow's display tokens.
export function Alert({ className, variant = "default", ...props }: ComponentProps<"div"> & {
  variant?: "default" | "destructive";
}) {
  return <div data-slot="alert" role="alert"
    className={cn("relative w-full rounded-lg border border-solid border-border bg-background px-4 py-3",
      variant === "destructive" && "border-destructive/50 text-destructive", className)}
    {...props} />;
}
