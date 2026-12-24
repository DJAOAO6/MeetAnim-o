"use client";

import { useModalFocusTrap } from "@/components/ui/use-modal-focus-trap";
import { useClosingTransition } from "@/components/ui/use-presence";
import { OverlayPortal } from "@/components/ui/overlay-portal";
import { Button } from "@/components/ui/button";

export type Choice = { label: string; onSelect: () => void; tone?: "primary" | "danger" | "neutral" };

/** Une question à plusieurs réponses (ConfirmModal n'en a que deux). La première est le choix par défaut. */
export function ChoiceModal({ title, message, choices, cancelLabel = "Annuler", onClose }: { title: string; message: string; choices: Choice[]; cancelLabel?: string; onClose: () => void }) {
  const { closing, close } = useClosingTransition(onClose);
  const dialogRef = useModalFocusTrap<HTMLElement>(close);
  // Dans une fenêtre de confirmation, le geste destructeur est plein.
  const variants = { primary: "primary", danger: "dangerSolid", neutral: "secondary" } as const;
  return (
    <OverlayPortal>
      <div data-closing={closing || undefined} className="anim-veil fixed inset-0 z-[75] flex items-center justify-center bg-animeo-veil/60 p-4" role="presentation">
        <section ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="choice-dialog-title" aria-describedby="choice-dialog-message" className="anim-dialog w-full max-w-md rounded-xl bg-white shadow-[0_24px_70px_rgb(var(--theme-shadow-rgb)/0.3)] outline-none">
          <div className="p-6">
            <h2 id="choice-dialog-title" className="text-lg font-semibold text-animeo-dark">{title}</h2>
            <p id="choice-dialog-message" className="mt-2 whitespace-pre-line text-sm leading-relaxed text-animeo-muted">{message}</p>
          </div>
          <div className="grid gap-2 border-t border-animeo-border-soft p-5">
            {choices.map((choice) => (
              <Button key={choice.label} type="button" variant={variants[choice.tone ?? "neutral"]} onClick={choice.onSelect}>
                {choice.label}
              </Button>
            ))}
            <Button type="button" variant="secondary" onClick={close}>{cancelLabel}</Button>
          </div>
        </section>
      </div>
    </OverlayPortal>
  );
}
