"use client";

import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { useFreshClientDirectory } from "@/components/search/client-directory-context";
import { createPortal } from "react-dom";
import { overlayRoot } from "@/components/ui/overlay-portal";
import { AppointmentForm } from "@/components/appointments/appointment-form";
import { AppointmentSummary } from "@/components/appointments/appointment-summary";
import { CancelAppointmentDialog } from "@/components/appointments/visit-dialogs";
import type { Appointment } from "@/data/appointments";
import type { SaveAppointmentInput } from "@/lib/appointments-actions";

type AgendaEventPopoverProps = {
  appointment: Appointment;
  anchorRect: DOMRect;
  onSave: (input: SaveAppointmentInput) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
};

const POPOVER_WIDTH = 400;
const POPOVER_MIN_HEIGHT = 600;
const MARGIN = 14;

/** Le formulaire de modification, une fois l'annuaire des clients relu (RGPD-08 : il ne part plus avec la page). */
function AppointmentFormWithDirectory(props: Omit<ComponentProps<typeof AppointmentForm>, "clients">) {
  const { clients, fresh } = useFreshClientDirectory();
  if (!fresh) return <p role="status" className="p-5 text-sm font-semibold text-animeo-muted">Chargement…</p>;
  return <AppointmentForm {...props} clients={clients} />;
}

export function AgendaEventPopover({ appointment, anchorRect, onSave, onClose }: AgendaEventPopoverProps) {
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const popoverRef = useRef<HTMLDivElement>(null);
  // Confirmation d'annulation ouverte : la fiche ne se referme ni au clic
  // dans la confirmation, ni à Échap (qui ne ferme que la confirmation).
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const confirmingRef = useRef(false);
  useEffect(() => { confirmingRef.current = confirmingCancel; }, [confirmingCancel]);

  const placement = useMemo(() => {
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - MARGIN * 2);
    const left = Math.min(Math.max(anchorRect.left, MARGIN), window.innerWidth - width - MARGIN);
    const desiredHeight = Math.min(POPOVER_MIN_HEIGHT, window.innerHeight - MARGIN * 2);
    const top = Math.max(MARGIN, Math.min(anchorRect.bottom + 8, window.innerHeight - desiredHeight - MARGIN));
    const maxHeight = window.innerHeight - top - MARGIN;
    return { top, left, width, maxHeight };
  }, [anchorRect]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frame);
  }, []);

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
    function handlePointerDown(event: MouseEvent) {
      if (confirmingRef.current) return;
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) onClose();
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (confirmingRef.current) return;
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
    function handleScroll(event: Event) {
      if (confirmingRef.current) return;
      if (popoverRef.current && event.target instanceof Node && popoverRef.current.contains(event.target)) return;
      onClose();
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  async function handleSave(input: SaveAppointmentInput) {
    const result = await onSave(input);
    if (!result.ok) return result;
    // Annulé depuis le formulaire : la fiche se ferme, le créneau libéré
    // apparaît aussitôt dans l'agenda.
    if (input.status === "cancelled" && appointment.status !== "cancelled") { onClose(); return result; }
    setMode("view");
    return result;
  }

  return createPortal(
    <div className="fixed inset-0 z-[70]" role="presentation">
      <div
        ref={popoverRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Rendez-vous de ${appointment.animalName}`}
        style={{ top: placement.top, left: placement.left, width: placement.width, maxHeight: placement.maxHeight }}
        className={`absolute flex origin-top flex-col overflow-hidden rounded-lg border border-animeo-border bg-animeo-bg shadow-menu transition duration-200 ease-out ${
          visible ? "translate-y-0 scale-100 opacity-100" : "-translate-y-2 scale-95 opacity-0"
        }`}
      >
        {mode === "view" ? (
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
          onCancelled={onClose}
          onClose={() => setConfirmingCancel(false)}
        />
      ) : null}
    </div>,
    overlayRoot(),
  );
}
