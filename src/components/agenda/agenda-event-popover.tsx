"use client";

import { useBackToClose } from "@/lib/overlay-history";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useFreshClientDirectory } from "@/components/search/client-directory-context";
import { createPortal } from "react-dom";
import { overlayRoot } from "@/components/ui/overlay-portal";
import { useClosingTransition } from "@/components/ui/use-presence";
import { AppointmentForm } from "@/components/appointments/appointment-form";
import { AppointmentSheet } from "@/components/appointments/appointment-sheet";
import { AppointmentSummary } from "@/components/appointments/appointment-summary";
import { useBottomSheet } from "@/components/ui/use-bottom-sheet";
import { useHandheld } from "@/components/ui/use-handheld";
import { CancelAppointmentDialog } from "@/components/appointments/visit-dialogs";
import type { Appointment } from "@/data/appointments";
import type { SaveAppointmentInput } from "@/lib/appointments-actions";
import { deNom } from "@/lib/format";

type AgendaEventPopoverProps = {
  appointment: Appointment;
  anchorRect?: DOMRect;
  onSave: (input: SaveAppointmentInput) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
};

/** Le formulaire de modification, une fois l'annuaire des clients relu (RGPD-08 : il ne part plus avec la page). */
function AppointmentFormWithDirectory(props: Omit<ComponentProps<typeof AppointmentForm>, "clients">) {
  const { clients, fresh } = useFreshClientDirectory();
  if (!fresh) return <p role="status" className="p-5 text-sm font-semibold text-animeo-muted">Chargement…</p>;
  return <AppointmentForm {...props} clients={clients} />;
}

/**
 * Fiche d'un rendez-vous ouverte depuis l'agenda ou le planning du jour.
 * Lot 2 (A10, maquette validée) : un panneau ancré à droite sur toute la
 * hauteur, plutôt qu'une bulle posée sur la grille — l'agenda reste visible
 * à gauche, le créneau choisi entouré. Plein écran sur téléphone.
 * `anchorRect` reste accepté (appelants), il ne sert plus au placement.
 */
export function AgendaEventPopover({ appointment, onSave, onClose: closeNow }: AgendaEventPopoverProps) {
  // Échap, clic à côté, croix : le panneau coulisse avant de partir.
  const { closing, close: onClose } = useClosingTransition(closeNow);
  useBackToClose(onClose);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const popoverRef = useRef<HTMLDivElement>(null);
  // Au doigt, la fiche est une feuille du bas ; la modification, elle, garde tout l'écran.
  const asSheet = useHandheld() && mode === "view";
  const sheet = useBottomSheet(popoverRef, onClose);
  // Confirmation d'annulation ouverte : la fiche ne se referme ni au clic
  // dans la confirmation, ni à Échap (qui ne ferme que la confirmation).
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const confirmingRef = useRef(false);
  useEffect(() => { confirmingRef.current = confirmingCancel; }, [confirmingCancel]);

  // La fiche prend le focus à l'ouverture et le rend en se fermant (audit du
  // 2026-12-07, A13 : « Modifier » n'était pas atteignable au clavier). Tab
  // reste dans la fiche, comme dans toute fenêtre.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => {
      popoverRef.current?.querySelector<HTMLElement>("button:not([disabled]), a[href], input, select, textarea")?.focus({ preventScroll: true });
    });
    return () => { cancelAnimationFrame(frame); opener?.focus({ preventScroll: true }); };
  }, []);

  useEffect(() => {
    // Une fenêtre ouverte par-dessus la fiche (« Consultation réalisée ? »,
    // « Déplacer ce rendez-vous ? », rappel à programmer…) : ses clics et son
    // Échap la concernent, pas la fiche, qui reste ouverte derrière.
    function otherWindowOpen() {
      return Array.from(document.querySelectorAll('[aria-modal="true"]')).some((element) => !popoverRef.current?.contains(element));
    }
    function handlePointerDown(event: MouseEvent) {
      if (confirmingRef.current || otherWindowOpen()) return;
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) onClose();
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (confirmingRef.current || otherWindowOpen()) return;
      if (event.key === "Escape") { onClose(); return; }
      if (event.key !== "Tab" || !popoverRef.current) return;
      const items = Array.from(popoverRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!popoverRef.current.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  async function handleSave(input: SaveAppointmentInput) {
    const result = await onSave(input);
    if (!result.ok) return result;
    // Annulé depuis le formulaire : la fiche se ferme, le créneau libéré
    // apparaît aussitôt dans l'agenda.
    if (input.status === "cancelled" && appointment.status !== "cancelled") { closeNow(); return result; }
    setMode("view");
    return result;
  }

  return createPortal(
    <div data-closing={closing || undefined} className={`anim-veil fixed inset-0 z-[70] ${asSheet ? "bg-animeo-veil/45" : "bg-animeo-veil/20"}`} role="presentation">
      <div
        ref={popoverRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Rendez-vous ${deNom(appointment.animalName)}`}
        {...(asSheet ? sheet.sheetProps : {})}
        className={asSheet
          ? `anim-rise absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[560px] flex-col overflow-hidden rounded-t-[28px] bg-animeo-surface shadow-[0_-16px_40px_rgb(var(--theme-shadow-rgb)/0.2)] ${sheet.expanded ? "max-h-[92dvh]" : "max-h-[68dvh]"}`
          : "anim-panel absolute inset-y-0 right-0 flex h-[100dvh] w-full flex-col overflow-hidden bg-animeo-surface shadow-[-16px_0_40px_rgb(var(--theme-shadow-rgb)/0.18)] sm:w-[440px] sm:border-l sm:border-animeo-border"}
      >
        {asSheet ? (
          <AppointmentSheet appointment={appointment} expanded={sheet.expanded} onToggle={sheet.toggle} onEdit={() => setMode("edit")} onBack={onClose} onCancel={() => setConfirmingCancel(true)} />
        ) : mode === "view" ? (
          <AppointmentSummary appointment={appointment} onEdit={() => setMode("edit")} onBack={onClose} onCancel={() => setConfirmingCancel(true)} />
        ) : (
          <AppointmentFormWithDirectory appointment={appointment} onSave={handleSave} onBack={() => setMode("view")} backLabel="Retour à la fiche" />
        )}
      </div>
      {/* Hors de la fiche : elle est transformée (animation), ce qui
          confinerait une fenêtre fixe à ses propres dimensions. */}
      {confirmingCancel ? (
        // Dans une visite (chantier C6) : toute la visite, ou seulement celui-ci.
        <CancelAppointmentDialog
          appointment={appointment}
          title={appointment.status === "pending" ? "Refuser cette demande ?" : appointment.status === "completed" ? "Client absent ?" : "Annuler ce rendez-vous ?"}
          message={appointment.status === "completed"
            ? `${appointment.animalName} (${appointment.clientName}), ${appointment.start}. Le rendez-vous passe en « annulé » et sa consultation est retirée du dossier de l’animal.`
            : `${appointment.animalName} (${appointment.clientName}), ${appointment.start}. Le rendez-vous reste dans l’historique, le créneau redevient libre, et le client en est prévenu.`}
          confirmLabel={appointment.status === "pending" ? "Refuser la demande" : "Annuler le rendez-vous"}
          onCancelled={closeNow}
          onClose={() => setConfirmingCancel(false)}
        />
      ) : null}
    </div>,
    overlayRoot(),
  );
}
