"use client";

import type { ComponentProps } from "react";
import * as Primitive from "@radix-ui/react-alert-dialog";
import { cn } from "@/lib/utils";

export const AlertDialog = Primitive.Root;
export const AlertDialogCancel = Primitive.Cancel;
export const AlertDialogAction = Primitive.Action;

export function AlertDialogContent({ className, ...props }: ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Portal>
    <Primitive.Overlay className="fixed inset-0 z-[60] bg-black/65" />
    <Primitive.Content data-slot="alert-dialog-content"
      className={cn("fixed top-1/2 left-1/2 z-[61] grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm",
        "-translate-x-1/2 -translate-y-1/2 gap-3 overflow-auto rounded-xl border border-solid border-border bg-background p-5 text-foreground shadow-lg",
        className)}
      {...props} />
  </Primitive.Portal>;
}

export function AlertDialogTitle(props: ComponentProps<typeof Primitive.Title>) {
  return <Primitive.Title className="m-0 text-base font-semibold" {...props} />;
}

export function AlertDialogDescription(props: ComponentProps<typeof Primitive.Description>) {
  return <Primitive.Description className="m-0 text-sm leading-relaxed text-muted-foreground" {...props} />;
}

export function AlertDialogFooter(props: ComponentProps<"div">) {
  return <div className="mt-2 flex flex-wrap justify-end gap-2" {...props} />;
}
