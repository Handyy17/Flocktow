import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const variants = {
  default: "border-primary bg-primary text-primary-foreground hover:opacity-90",
  outline: "border-border bg-control text-foreground hover:border-muted-foreground",
  destructive: "border-destructive/50 bg-control text-destructive hover:bg-destructive/10",
};

export function Button({ className, variant = "default", type = "button", ...props }: ComponentProps<"button"> & {
  variant?: keyof typeof variants;
}) {
  return <button type={type} data-slot="button"
    className={cn("inline-flex min-h-9 items-center justify-center rounded-lg border border-solid px-4 py-2 text-xs font-semibold",
      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-disabled:cursor-wait aria-disabled:opacity-60",
      variants[variant], className)}
    {...props} />;
}
