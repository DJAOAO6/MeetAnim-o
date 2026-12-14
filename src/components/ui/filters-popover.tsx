"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { useIsPhone } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { usePresence } from "@/components/ui/use-presence";

/**
 * Bouton « Filtres » et son panneau (refonte Clients / Relances / Carte,
 * décembre 2026). Un seul bouton par page regroupe filtres et tri : les
 * listes déroulantes alignées au-dessus de la liste ne prennent plus de place
 * tant qu'on ne s'en sert pas.
 *
 * - Le nombre de filtres actifs s'affiche sur le bouton (le tri n'en est pas
 *   un : il ne retire aucune ligne).
 * - Les choix s'appliquent tout de suite, la liste se met à jour derrière le
 *   panneau : pas de bouton « Appliquer » à oublier.
 * - Sur ordinateur, un panneau sous le bouton, fermé par Échap ou un clic
 *   ailleurs ; sur téléphone, une feuille en bas de l'écran, comme les menus.
 */
export function FiltersButton({ activeCount, canReset, onReset, resultLabel, children, align = "end", className = "" }: {
  /** Filtres qui retirent des lignes (pas le tri). */
  activeCount: number;
  /** Quelque chose à remettre à zéro, tri compris (par défaut : un filtre actif). */
  canReset?: boolean;
  /** Remet filtres et tri à leur valeur par défaut. */
  onReset: () => void;
  /** « 12 clients » : rappelé au pied du panneau, ce que l'on va voir. */
  resultLabel?: string;
  children: ReactNode;
  align?: "start" | "end";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const phone = useIsPhone();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const { mounted, closing } = usePresence(open && !phone);

  function close(refocus: boolean) {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open || phone) return;
    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    // Le focus entre dans le panneau, sur le premier choix.
    panelRef.current?.querySelector<HTMLElement>("input, select, button")?.focus();
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, phone]);

  const footer = (
    <div className="flex items-center justify-between gap-3">
      <Button type="button" variant="secondary" onClick={onReset} disabled={!(canReset ?? activeCount > 0)}>
        Réinitialiser
      </Button>
      {phone ? (
        <Button type="button" onClick={() => close(true)}>{resultLabel ? `Voir ${resultLabel}` : "Fermer"}</Button>
      ) : resultLabel ? (
        <span className="text-sm text-animeo-muted" aria-live="polite">{resultLabel}</span>
      ) : null}
    </div>
  );

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog"
        className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-3.5 text-sm font-semibold transition ${
          open || activeCount > 0 ? "border-animeo bg-animeo-soft text-animeo-dark" : "border-animeo-border-strong bg-animeo-surface text-animeo-dark hover:bg-animeo-soft"
        }`}
      >
        <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
        Filtres
        {activeCount > 0 ? (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-animeo px-1 text-xs font-semibold text-white">
            {activeCount}<span className="sr-only"> actif{activeCount > 1 ? "s" : ""}</span>
          </span>
        ) : null}
      </button>

      {phone && open ? (
        <Modal title="Filtres et tri" onClose={() => close(true)} size="sm" footer={footer}>
          <div id={panelId} className="grid gap-5">{children}</div>
        </Modal>
      ) : null}

      {!phone && mounted ? (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label="Filtres et tri"
          data-closing={closing || undefined}
          className={`anim-pop absolute top-[calc(100%+0.375rem)] z-[35] w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-animeo-border bg-animeo-surface p-4 text-left shadow-menu ${align === "end" ? "right-0 origin-top-right" : "left-0 origin-top-left"}`}
        >
          <div className="grid gap-4">{children}</div>
          <div className="mt-4 border-t border-animeo-border-soft pt-3">{footer}</div>
        </div>
      ) : null}
    </div>
  );
}

/** Une catégorie du panneau : « Espèce », « Statut », « Trier par ». */
export function FilterSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-animeo-muted">{title}</legend>
      {children}
    </fieldset>
  );
}

/**
 * Choix exclusif en pastilles (de vrais boutons radio, stylés) : tous les
 * choix sont visibles d'un coup d'œil, un clic suffit.
 */
export function FilterChoices<T extends string>({ name, value, options, onChange }: {
  name: string;
  value: T;
  options: Array<{ value: T; label: string; count?: number }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <label
          key={option.value}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-animeo-border bg-animeo-surface px-3 text-sm text-animeo-dark transition hover:border-animeo-border-strong has-[:checked]:border-animeo has-[:checked]:bg-animeo-soft has-[:checked]:font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-animeo sm:min-h-9"
        >
          <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="sr-only" />
          {option.label}
          {option.count !== undefined ? <span className="tabular-nums text-animeo-muted">{option.count}</span> : null}
        </label>
      ))}
    </div>
  );
}

/** Champ de recherche des pages de liste : même hauteur que les boutons voisins. */
export function SearchField({ label, value, onChange, placeholder, className = "" }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <label className={`relative block min-w-0 ${className}`}>
      <span className="sr-only">{label}</span>
      <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-animeo-muted" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-11 w-full rounded-lg border border-animeo-border bg-animeo-surface pl-10 pr-3 text-sm text-animeo-dark outline-none transition placeholder:text-animeo-subtle focus:border-animeo"
      />
    </label>
  );
}
