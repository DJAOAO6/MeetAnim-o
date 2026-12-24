"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { ChoiceModal, type Choice } from "@/components/ui/choice-modal";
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

export type ChooseOptions = {
  title: string;
  message: string;
  /** La première est le choix par défaut. */
  choices: Array<Pick<Choice, "label" | "tone"> & { value: string }>;
};

type ChooseRequest = ChooseOptions & { resolve: (value: string | null) => void };

const ChooseContext = createContext<((options: ChooseOptions) => Promise<string | null>) | null>(null);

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

  const [question, setQuestion] = useState<ChooseRequest | null>(null);
  const choose = useCallback((options: ChooseOptions) => new Promise<string | null>((resolve) => {
    setQuestion({ ...options, resolve });
  }), []);

  function answer(value: string | null) {
    question?.resolve(value);
    setQuestion(null);
  }

  function settle(confirmed: boolean) {
    request?.resolve(confirmed);
    setRequest(null);
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      <ChooseContext.Provider value={choose}>{children}</ChooseContext.Provider>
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
      {question ? (
        <ChoiceModal
          title={question.title}
          message={question.message}
          choices={question.choices.map(({ value, label, tone }) => ({ label, tone, onSelect: () => answer(value) }))}
          onClose={() => answer(null)}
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

/** Une question à plusieurs réponses ; null si on referme sans choisir. */
export function useChoose() {
  const choose = useContext(ChooseContext);
  if (!choose) throw new Error("useChoose doit être utilisé sous ConfirmProvider.");
  return choose;
}
