"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, SectionTitle } from "@/components/settings/settings-fields";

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
 * Le lien de la page de réservation : la fin de l'adresse, le bouton de
 * copie et l'aperçu. Rangé avec les infos publiques depuis la refonte de
 * décembre 2026 : tout ce qui concerne la page de réservation se règle au
 * même endroit. Enregistré par le formulaire qui l'englobe.
 */
export function BookingLinkCard({ slug, savedSlug, onSlugChange }: { slug: string; savedSlug: string; onSlugChange: (slug: string) => void }) {
  const [copied, setCopied] = useState(false);
  const publicLinkPrefix = `${appOrigin}/reserver/`;
  const publicUrl = `${appUrl}/reserver/${slug || "votre-nom"}`;

  async function copyLink() {
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
  }

  return (
    <Card className="p-5 sm:p-6">
      <SectionTitle title="Votre lien de réservation" description="Partagez ce lien avec vos clients pour recevoir leurs demandes de rendez-vous." />
      {/* grid-cols-1 : sans colonne déclarée, la grille prend la largeur
          minimale de son contenu — ici le domaine, insécable — et la ligne
          dépassait de l'écran sur téléphone. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
        <Field label="Fin de l’adresse de votre page" hint="Lettres minuscules, chiffres et tirets uniquement.">
          <div className="flex overflow-hidden rounded-xl border border-animeo-border bg-white focus-within:border-animeo">
            {/* Le domaine est une chaîne insécable : sans troncature, sa
                largeur minimale imposait 421 px au formulaire entier et
                faisait déborder la page sur les petits écrans. */}
            <span className="flex max-w-[55%] items-center truncate border-r border-animeo-border bg-animeo-bg px-3 text-sm font-bold text-animeo-muted" title={publicLinkPrefix}>{publicLinkPrefix}</span>
            <input value={slug} onChange={(event) => onSlugChange(cleanSlug(event.target.value))} className="h-11 min-w-0 flex-1 px-3 text-sm font-bold text-animeo-dark outline-none" required />
          </div>
        </Field>
        <Button type="button" variant="secondary" onClick={copyLink} icon={copied ? <Check aria-hidden="true" className="h-4 w-4" /> : undefined} className="self-end">{copied ? "Lien copié" : "Copier le lien"}</Button>
      </div>
      <div className="mt-5 rounded-2xl bg-animeo-bg p-4">
        <p className="text-sm font-bold text-animeo-dark">Aperçu du lien public</p>
        {/* Le lien enregistré s'ouvre ; un nom pas encore enregistré mènerait
            à une page qui n'existe pas encore. */}
        {slug && slug === savedSlug ? (
          <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="mt-2 block break-all text-base font-black text-animeo underline-offset-4 hover:underline">{publicUrl}</a>
        ) : (
          <p className="mt-2 break-all text-base font-black text-animeo">{publicUrl}</p>
        )}
      </div>
    </Card>
  );
}
