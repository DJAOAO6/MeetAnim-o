"use client";

import type { ReactNode } from "react";
import { CircleAlert, CircleSlash, Eye, EyeOff, Info, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { PublicVisibility, VisibilityState } from "@/lib/public-visibility";

/**
 * Les pièces communes des Paramètres : un bloc avec son icône, une ligne
 * « ce qui est réglé aujourd'hui », son état de visibilité et la barre
 * d'enregistrement. Le professionnel voit d'abord la valeur en place, puis
 * l'action qui la change.
 */

export function IconTile({ icon: Icon, size = "md" }: { icon: LucideIcon; size?: "md" | "sm" }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-animeo-soft text-animeo ${size === "md" ? "h-10 w-10" : "h-9 w-9"}`}>
      <Icon className={size === "md" ? "h-5 w-5" : "h-4 w-4"} strokeWidth={1.8} />
    </span>
  );
}

/** Un groupe de réglages : icône, titre, effet concret, puis son contenu. */
export function SettingsBlock({ id, icon, title, description, action, children, testId }: {
  id?: string;
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  const titleId = id ? `${id}-title` : undefined;
  return (
    <Card className="scroll-mt-24 p-5 sm:p-6" id={id} role={titleId ? "region" : undefined} aria-labelledby={titleId} data-testid={testId}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <IconTile icon={icon} />
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-animeo-dark">{title}</h2>
            {description ? <p className="mt-0.5 text-sm text-animeo-muted">{description}</p> : null}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children ? <div className="mt-5">{children}</div> : null}
    </Card>
  );
}

const VISIBILITY: Record<VisibilityState, { label: string; icon: LucideIcon; className: string }> = {
  visible: { label: "Visible", icon: Eye, className: "bg-animeo-positive-soft text-animeo-positive" },
  hidden: { label: "Masqué", icon: EyeOff, className: "bg-animeo-warning-soft text-animeo-warning" },
  missing: { label: "À compléter", icon: CircleAlert, className: "bg-animeo-border-soft text-animeo-text" },
  off: { label: "Non concerné", icon: CircleSlash, className: "bg-animeo-border-soft text-animeo-muted" },
};

/** Jamais la couleur seule : une icône et un mot disent la même chose. */
export function VisibilityBadge({ state }: { state: VisibilityState }) {
  const { label, icon: Icon, className } = VISIBILITY[state];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${className}`}>
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}

/** Une information : ce qui est réglé, si le client la voit et pourquoi, l'action à côté. */
export function InfoRow({ id, icon, label, value, visibility, action, children }: {
  id?: string;
  icon: LucideIcon;
  label: string;
  /** Valeur en place ; vide : « Non renseigné ». */
  value?: ReactNode;
  visibility?: PublicVisibility;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li id={id} className="scroll-mt-24 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <IconTile icon={icon} size="sm" />
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-animeo-dark">
              {label}
              {visibility ? <VisibilityBadge state={visibility.state} /> : null}
            </p>
            <div className="mt-0.5 break-words text-sm text-animeo-text">{value || <span className="text-animeo-muted">Non renseigné</span>}</div>
            {visibility ? <p className="mt-0.5 text-xs text-animeo-muted">{visibility.reason}</p> : null}
          </div>
        </div>
        {action ? <div className="flex shrink-0 flex-wrap items-center gap-2 pl-12 sm:pl-0">{action}</div> : null}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </li>
  );
}

export function InfoList({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-animeo-border-soft">{children}</ul>;
}

/** Une précision courte, repérable à son icône. */
export function InfoNote({ icon: Icon = Info, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-animeo-bg px-3 py-2.5 text-sm text-animeo-text">
      <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-animeo" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/**
 * La barre d'enregistrement, collée au bas de l'écran : ce qui reste à
 * enregistrer, et ce que le bouton applique. Une seule par rubrique.
 */
export function SaveBar({ changes, dirty = Boolean(changes), saving, label, hint, onCancel, disabled = false, statusTestId, type = "submit", onSave }: {
  /** Nombre de champs modifiés ; absent : « Modifications non enregistrées ». */
  changes?: number;
  dirty?: boolean;
  saving: boolean;
  /** Nom complet du bouton, qui dit ce qui est enregistré. */
  label: string;
  /** Quand et où l'enregistrement s'applique. */
  hint?: string;
  onCancel: () => void;
  disabled?: boolean;
  statusTestId?: string;
  type?: "submit" | "button";
  onSave?: () => void;
}) {
  return (
    <div className="sticky bottom-[calc(var(--bottom-nav-top)+0.75rem)] z-10 flex flex-wrap items-center justify-end gap-x-3 gap-y-2 rounded-lg border border-animeo-border bg-animeo-surface/95 p-3 backdrop-blur md:bottom-4">
      <div className="w-full min-w-0 sm:mr-auto sm:w-auto sm:flex-1">
        <p role="status" data-testid={statusTestId} className="flex items-center gap-2 text-sm font-medium text-animeo-dark empty:hidden">
          {dirty ? (
            <>
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-animeo-warning" />
              {changes === undefined ? "Modifications non enregistrées" : changes === 1 ? "1 modification non enregistrée" : `${changes} modifications non enregistrées`}
            </>
          ) : null}
        </p>
        {hint ? <p className={`text-xs text-animeo-muted ${dirty ? "mt-0.5" : ""}`}>{hint}</p> : null}
      </div>
      <div className="ml-auto flex gap-2 max-md:w-full max-md:[&>button]:flex-1">
        {dirty ? <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>Annuler</Button> : null}
        <Button type={type} onClick={onSave} disabled={saving || disabled}>{saving ? "Enregistrement…" : label}</Button>
      </div>
    </div>
  );
}
