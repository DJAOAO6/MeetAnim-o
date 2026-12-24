"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { notify } from "@/lib/notify";

/**
 * Copier une information de la fiche. À la souris, le bouton n'apparaît qu'au
 * survol de la ligne (`group/copy` sur le parent) ou au clavier ; au doigt,
 * où rien ne se survole, il reste visible.
 */
export function CopyButton({ value, label, className = "" }: { value: string; /** Ce qui est copié : « le téléphone ». */ label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      notify.error("La copie n’a pas fonctionné. Sélectionnez le texte pour le copier.");
      return;
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  }

  const name = copied ? "Copié" : `Copier ${label}`;
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={name}
      title={name}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition hover:bg-animeo-bg hover:text-animeo-dark focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-animeo-dark group-hover/copy:opacity-100 handheld:h-11 handheld:w-11 handheld:opacity-100 ${copied ? "text-animeo-positive opacity-100" : "text-animeo-muted opacity-0"} ${className}`}
    >
      {copied ? <Check aria-hidden="true" className="h-4 w-4 handheld:h-5 handheld:w-5" /> : <Copy aria-hidden="true" className="h-4 w-4 handheld:h-5 handheld:w-5" strokeWidth={1.75} />}
      <span role="status" className="sr-only">{copied ? "Copié" : ""}</span>
    </button>
  );
}
