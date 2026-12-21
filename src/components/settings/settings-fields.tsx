import Image from "next/image";
import { useState, type ChangeEvent, type ReactNode } from "react";
import { ImageUp, Trash2, type LucideIcon } from "lucide-react";
import { fileToCompressedDataUrl, ImageTooLargeError } from "@/lib/images/compress-image";

export const inputClassName = "h-11 w-full rounded-xl border border-animeo-border-strong bg-animeo-surface px-3.5 text-sm text-animeo-dark outline-none transition placeholder:text-animeo-subtle focus:border-animeo";
export const textareaClassName = `${inputClassName} h-auto min-h-28 resize-y py-3`;

/**
 * Identifiant de l'indice associé au champ `id`, à passer en
 * aria-describedby sur le contrôle réel rendu dans `children` — même
 * limitation et même pattern que bookingFieldDescribedBy (booking-ui.tsx) :
 * Field ne peut pas l'injecter automatiquement sur un enfant opaque.
 */
export function fieldDescribedBy(id: string, options: { hasHint?: boolean }): string | undefined {
  return options.hasHint ? `${id}-hint` : undefined;
}

export function Field({ id, label, hint, children }: { id?: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-bold text-animeo-dark">{label}</span>
      {children}
      {hint ? <span id={id ? `${id}-hint` : undefined} className="mt-1.5 block text-xs text-animeo-muted">{hint}</span> : null}
    </label>
  );
}

export function Toggle({ checked, onChange, label, compact = false, disabled = false, labelledBy, ariaLabel }: { checked: boolean; onChange: (checked: boolean) => void; label: string; compact?: boolean; disabled?: boolean; labelledBy?: string; ariaLabel?: string }) {
  return (
    // labelledBy : pour les interrupteurs dont le libellé est posé à côté
    // plutôt que dedans. Sans lui, ils s'annoncent « interrupteur, activé »
    // sans dire de quoi il s'agit.
    // ariaLabel : quand le libellé visible ne suffit pas hors de son contexte
    // (« Active » dans une liste : de quelle prestation ?).
    <button type="button" role="switch" aria-checked={checked} aria-labelledby={labelledBy} aria-label={ariaLabel} disabled={disabled} onClick={() => onChange(!checked)} className={`inline-flex items-center gap-2 rounded-xl font-extrabold transition disabled:cursor-not-allowed disabled:opacity-60 ${compact ? "min-h-11 px-2 py-1 text-xs" : "min-h-11 px-3 py-2 text-sm"} ${checked ? "bg-animeo-soft text-animeo-dark" : "bg-animeo-border-soft text-animeo-muted"}`}>
      <span className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition ${checked ? "bg-animeo" : "bg-animeo-subtle"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition ${checked ? "left-[18px]" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

export function SectionTitle({ title, description, action, icon: Icon }: { title: string; description?: string; action?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        {Icon ? <span aria-hidden="true" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-animeo-soft text-animeo"><Icon className="h-5 w-5" strokeWidth={1.8} /></span> : null}
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-animeo-dark">{title}</h2>
          {description ? <p className="mt-1 text-sm text-animeo-muted">{description}</p> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/** Vrai pour une image choisie ; faux pour des initiales ou rien. */
export function isImageSource(value: string) {
  return value.startsWith("data:image") || value.startsWith("http://") || value.startsWith("https://") || value.startsWith("/");
}

/** Choisir une image : réduite dans le navigateur, avec son message d'erreur. */
export function useImageFile(onChange: (value: string) => void) {
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Réinitialisé pour qu'un nouveau choix du même fichier redéclenche.
    event.target.value = "";
    if (!file) return;
    setError(null);
    setPreparing(true);
    try {
      onChange(await fileToCompressedDataUrl(file));
    } catch (caught) {
      setError(caught instanceof ImageTooLargeError ? caught.message : "Cette image n’a pas pu être lue.");
    } finally {
      setPreparing(false);
    }
  }

  return { error, preparing, handleFile };
}

const imageActionClassName = "inline-flex min-h-11 items-center gap-2 rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-sm font-medium text-animeo-dark transition hover:bg-animeo-soft";

/** « Choisir » ou « Changer », et « Retirer » quand il y a une image. */
export function ImageActions({ name, hasImage, preparing, onFile, onRemove }: {
  /** « la photo », « le logo » : complète le bouton pour un lecteur d'écran. */
  name: string;
  hasImage: boolean;
  preparing: boolean;
  onFile: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemove?: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <label className={`${imageActionClassName} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-animeo-dark`}>
        <ImageUp aria-hidden="true" className="h-4 w-4" />
        {preparing ? "Préparation…" : hasImage ? "Changer" : "Choisir une image"}
        <span className="sr-only"> : {name}</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onFile} disabled={preparing} className="sr-only" />
      </label>
      {hasImage && onRemove ? (
        <button type="button" onClick={onRemove} disabled={preparing} className={imageActionClassName}>
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          Retirer<span className="sr-only"> {name}</span>
        </button>
      ) : null}
    </div>
  );
}

export function ImagePicker({ label, name = label.toLocaleLowerCase("fr-FR"), value, onChange, onRemove, shape = "round" }: { label: string; name?: string; value: string; onChange: (value: string) => void; onRemove?: () => void; shape?: "round" | "square" }) {
  const { error, preparing, handleFile } = useImageFile(onChange);
  const isImage = isImageSource(value);

  return (
    <div className="flex items-start gap-4">
      <div className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden bg-animeo-soft text-base font-semibold text-animeo-dark ${shape === "round" ? "rounded-full" : "rounded-lg"}`}>
        {isImage ? <Image src={value} alt="Aperçu local" width={64} height={64} unoptimized className="h-full w-full object-cover" /> : value || <ImageUp aria-hidden="true" className="h-5 w-5 text-animeo" />}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-extrabold text-animeo-dark">{label}</p>
        <p className="mb-2 text-xs text-animeo-muted">JPG ou PNG · réduite automatiquement</p>
        <ImageActions name={name} hasImage={isImage} preparing={preparing} onFile={handleFile} onRemove={onRemove} />
        {error ? <p role="alert" className="mt-2 text-xs font-bold text-animeo-danger">{error}</p> : null}
      </div>
    </div>
  );
}
