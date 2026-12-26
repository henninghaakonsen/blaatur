"use client";
import { useLinkStatus } from "next/link";
import { useEffect, useState, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

// Synlig ventetilstand for alt som tar tid. Nye skjemaer bruker SubmitButton, så følger resten med.

/** Snurrende ring i samme farge og størrelse som teksten rundt. */
export function Spinner({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`spinner ${className}`} />;
}

type PendingButtonProps = Omit<ComponentProps<"button">, "disabled"> & {
  pending: boolean;
  /** Det som skjer mens man venter, f.eks. «Lagrer …». Leses også opp av skjermlesere. */
  pendingLabel?: string;
  /** Bare plass til et ikon: vis ringen uten tekst. */
  icon?: boolean;
};

/**
 * Knapp som viser at noe pågår, og som ikke kan trykkes på igjen imens. Bruker aria-disabled i stedet for disabled,
 * så tastatur- og skjermleserbrukere ikke mister fokus.
 */
export function PendingButton({ pending, pendingLabel = "Lagrer …", icon = false, children, onClick, "aria-label": label, ...rest }: PendingButtonProps) {
  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    if (pending) return e.preventDefault(); // stopper også Enter i et skjemafelt
    onClick?.(e);
  }
  return (
    <>
      <button {...rest} onClick={handleClick} aria-disabled={pending} aria-busy={pending} aria-label={pending ? pendingLabel : label}>
        {pending ? <><Spinner />{!icon && pendingLabel}</> : children}
      </button>
      <span role="status" className="sr-only">{pending && pendingLabel}</span>
    </>
  );
}

/** Send-knapp for `<form action={serverAction}>`. Finner selv ut om skjemaet er på vei. */
export function SubmitButton(props: Omit<PendingButtonProps, "pending" | "type">) {
  const { pending } = useFormStatus();
  return <PendingButton {...props} type="submit" pending={pending} />;
}

/** Sant fra nettleseren er på vei til en ny side. Nullstilles hvis brukeren kommer tilbake til en side som lå i minnet. */
export function useLeaving() {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setLeaving(false); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  return [leaving, setLeaving] as const;
}

/** Vanlig skjema til en API-rute. Virker uten JavaScript, og viser ventetilstand når det er lastet. */
export function PostForm({ action, className, buttonClassName, label, pendingLabel, before, after }: {
  action: string; className?: string; buttonClassName: string; label: string; pendingLabel: string; before?: ReactNode; after?: ReactNode;
}) {
  const [leaving, setLeaving] = useLeaving();
  return (
    <form action={action} method="post" className={className} onSubmit={() => setLeaving(true)}>
      {before}
      <PendingButton type="submit" pending={leaving} pendingLabel={pendingLabel} className={buttonClassName}>{label}</PendingButton>
      {after}
    </form>
  );
}

/** Innholdet i en `<Link>`. Byttes med en ring mens neste side hentes, uten at lenken endrer størrelse. */
export function LinkContent({ children }: { children: ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span className="relative inline-grid place-items-center">
      <span className={pending ? "opacity-0" : ""}>{children}</span>
      {pending && <Spinner className="absolute" />}
    </span>
  );
}
