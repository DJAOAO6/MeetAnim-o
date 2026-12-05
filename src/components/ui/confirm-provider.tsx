"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { ConfirmModal } from "@/components/ui/confirm-modal";

export type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Rouge plein pour ce qui supprime ou annule ; la couleur principale pour un déplacement. */
  destructive?: boolean;
};

type ConfirmRequest = ConfirmOptions & { resolve: (confirmed: boolean) => void };

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

/**
 * Une seule fenêtre de confirmation pour tout l'espace professionnel.
 * Toute action importante (supprimer, annuler, décaler un rendez-vous,
 * refuser une demande…) attend la réponse avant d'agir :
 *
 *   if (!(await confirm({ title, message, confirmLabel }))) return;
 *
 * Fermer par Échap, par « Annuler » ou à côté vaut un refus.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    setRequest({ ...options, resolve });
  }), []);

  function settle(confirmed: boolean) {
    request?.resolve(confirmed);
    setRequest(null);
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request ? (
        <ConfirmModal
          title={request.title}
          message={request.message}
          confirmLabel={request.confirmLabel}
          cancelLabel={request.cancelLabel}
          destructive={request.destructive}
          onConfirm={() => settle(true)}
          onClose={() => settle(false)}
        />
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm doit être utilisé sous ConfirmProvider.");
  return confirm;
}
