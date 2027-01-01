"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Alert } from "./ui/alert";
import { Button } from "./ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogTitle,
} from "./ui/alert-dialog";

type Confirmation = {
  title: string;
  description: string;
  actionLabel: string;
  destructive?: boolean;
  run: () => void | Promise<void>;
};

type Request = { action: Confirmation; trigger: HTMLElement | null };
const ConfirmContext = createContext<((action: Confirmation) => void) | null>(null);

export function useConfirmation() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("Dialog konfirmasi belum siap.");
  return confirm;
}

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request>();
  const active = useRef<Request | null>(null);
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const open = useCallback((action: Confirmation) => {
    if (active.current) return;
    const trigger = document.activeElement;
    active.current = { action, trigger: trigger instanceof HTMLElement ? trigger : null };
    setError("");
    setRequest(active.current);
  }, []);

  function dismiss() {
    if (running.current) return;
    active.current = null;
    setRequest(undefined);
  }

  async function execute() {
    if (!active.current || running.current) return;
    running.current = true;
    setError("");
    setPending(true);
    try {
      await active.current.action.run();
      active.current = null;
      setRequest(undefined);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Tindakan belum dapat diselesaikan. Coba lagi.");
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return <ConfirmContext.Provider value={open}>
    {children}
    <AlertDialog open={!!request} onOpenChange={next => { if (!next) dismiss(); }}>
      {request && <AlertDialogContent aria-busy={pending}
        onEscapeKeyDown={event => { event.preventDefault(); dismiss(); }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          request.trigger?.focus({ preventScroll: true });
          // The action can replace its own button. Stay in the dialog below.
          if (document.activeElement === document.body) {
            (document.querySelector<HTMLElement>('[role="dialog"] button:enabled') ?? document.querySelector<HTMLElement>("h1"))
              ?.focus({ preventScroll: true });
          }
        }}>
        <AlertDialogTitle>{request.action.title}</AlertDialogTitle>
        <AlertDialogDescription>{request.action.description}</AlertDialogDescription>
        {error && <Alert variant="destructive">{error}</Alert>}
        <AlertDialogFooter>
          <AlertDialogCancel asChild><Button variant="outline" disabled={pending}>Batal</Button></AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button variant={request.action.destructive ? "destructive" : "default"} aria-disabled={pending}
              onClick={event => { event.preventDefault(); void execute(); }}>
              {pending ? "Memproses…" : request.action.actionLabel}
            </Button>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>}
    </AlertDialog>
  </ConfirmContext.Provider>;
}
