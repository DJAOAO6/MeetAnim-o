"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Link2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buttonBaseClassName, buttonSizeClassName, buttonVariantClassName } from "@/components/ui/button-styles";
import { Field } from "@/components/settings/settings-fields";
import { InfoNote, SettingsBlock } from "@/components/settings/settings-blocks";
import { notify } from "@/lib/notify";

export function cleanSlug(value: string) {
  return value.toLocaleLowerCase("fr-FR").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// L'ancien préfixe "animeo.fr/" (jamais un domaine réel) et l'absence du
// segment "/reserver/" produisaient un lien copié qui ne menait nulle part.
// Dérivé de NEXT_PUBLIC_APP_URL — inliné au build, comme dans reminder-modal.tsx.
// Le protocole est gardé tel quel pour le lien copié et l'aperçu : forcé en
// « https:// », il donnait en local https://localhost:3000, qui ne répond pas.
const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const appOrigin = appUrl.replace(/^https?:\/\//, "");

/**
 * Le lien de la page de réservation. « Copier » et « Ouvrir » portent
 * toujours sur le lien enregistré, celui qui répond : pendant une saisie,
 * l'ancien bouton copiait une adresse qui ne menait encore nulle part.
 */
export function BookingLinkCard({ slug, savedSlug, editing, error, onEdit, onSlugChange }: {
  slug: string;
  savedSlug: string;
  editing: boolean;
  error?: string | null;
  onEdit: (open: boolean) => void;
  onSlugChange: (slug: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const publicLinkPrefix = `${appOrigin}/reserver/`;
  const savedUrl = savedSlug ? `${appUrl}/reserver/${savedSlug}` : "";
  const changed = slug !== savedSlug;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(savedUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      notify.error("Le lien n’a pas pu être copié. Sélectionnez-le pour le copier vous-même.");
    }
  }

  return (
    <SettingsBlock id="public-link" icon={Link2} title="Votre lien de réservation" description="L’adresse à donner à vos clients pour qu’ils prennent rendez-vous.">
      <div className="rounded-xl bg-animeo-bg p-4">
        <p className="text-xs font-medium text-animeo-muted">Lien actuel</p>
        <p data-testid="saved-booking-link" className="mt-1 select-all break-all text-base font-semibold text-animeo-dark">{savedUrl || "Pas encore de lien"}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" onClick={copyLink} disabled={!savedUrl} icon={copied ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}>{copied ? "Lien copié" : "Copier le lien"}</Button>
          {savedUrl ? (
            <a href={savedUrl} target="_blank" rel="noopener noreferrer" className={`${buttonBaseClassName} ${buttonVariantClassName.secondary} ${buttonSizeClassName.md}`}>
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              Ouvrir la page<span className="sr-only"> (nouvel onglet)</span>
            </a>
          ) : null}
          {editing ? null : <Button type="button" variant="secondary" onClick={() => onEdit(true)} icon={<Pencil aria-hidden="true" className="h-4 w-4" />}>Modifier le lien</Button>}
        </div>
      </div>

      {editing ? (
        <div className="mt-4 space-y-3">
          <Field id="public-slug" label="Fin de l’adresse de votre page" hint="Lettres minuscules, chiffres et tirets uniquement.">
            <div className="flex overflow-hidden rounded-xl border border-animeo-border-strong bg-animeo-surface focus-within:border-animeo">
              {/* Le domaine est une chaîne insécable : sans troncature, sa
                  largeur minimale faisait déborder la page sur les petits écrans. */}
              <span className="flex max-w-[55%] items-center truncate border-r border-animeo-border bg-animeo-bg px-3 text-sm font-bold text-animeo-muted" title={publicLinkPrefix}>{publicLinkPrefix}</span>
              <input id="public-slug" value={slug} onChange={(event) => onSlugChange(cleanSlug(event.target.value))} aria-invalid={Boolean(error)} aria-describedby={error ? "public-slug-error" : "public-slug-hint"} className="h-11 min-w-0 flex-1 bg-transparent px-3 text-sm font-bold text-animeo-dark outline-none" />
            </div>
          </Field>
          {error ? <p id="public-slug-error" role="alert" className="text-sm font-semibold text-animeo-danger">{error}</p> : null}
          <InfoNote>
            {changed
              ? "Le nouveau lien marchera une fois les informations enregistrées. L’ancien cessera alors de répondre : pensez à le remplacer partout où vous l’avez partagé."
              : "Changer de lien coupe l’ancien : il faudra le remplacer partout où vous l’avez partagé."}
          </InfoNote>
          <Button type="button" variant="secondary" onClick={() => { onSlugChange(savedSlug); onEdit(false); }} icon={null}>Garder le lien actuel</Button>
        </div>
      ) : null}
    </SettingsBlock>
  );
}
