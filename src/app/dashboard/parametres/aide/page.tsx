import type { Metadata } from "next";
import { Mail, Phone } from "lucide-react";
import { SettingsFrame } from "@/components/settings/settings-frame";
import { Card } from "@/components/ui/card";
import { getHelpContact } from "@/lib/help-contact";

export const metadata: Metadata = { title: "Aide et contact" };

/**
 * « Aide et contact » (audit du 2026-12-07, A15) : à qui écrire quand une
 * question se pose. Le titulaire de l'espace pour son équipe ; le
 * responsable de 1002 Pattes pour le titulaire.
 */
export default async function HelpPage() {
  const contact = await getHelpContact();

  return (
    <SettingsFrame active={{ kind: "account", id: "aide" }} label="Aide et contact">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-animeo-dark">Aide et contact</h2>
        <p className="mt-1 text-sm text-animeo-muted">Une question, un souci, une idée : voici à qui écrire.</p>
      </div>
      <Card className="max-w-xl p-5 sm:p-6">
        {contact ? (
          <>
            <h2 className="text-base font-semibold text-animeo-dark">{contact.name}</h2>
            <p className="mt-1 text-sm text-animeo-muted">
              {contact.role === "OWNER"
                ? "Titulaire de votre espace professionnel : c’est à lui ou à elle de régler vos accès, vos droits et les réglages du cabinet."
                : "Responsable de 1002 Pattes : écrivez-lui pour toute question sur le logiciel, un réglage qui vous est fermé ou un défaut constaté."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {contact.email ? (
                <a href={`mailto:${contact.email}`} className="inline-flex min-h-11 items-center gap-2 rounded-md border border-animeo-border bg-animeo-surface px-3 text-sm font-medium text-animeo-dark transition hover:border-animeo-border-strong">
                  <Mail aria-hidden="true" className="h-4 w-4 text-animeo" />
                  {contact.email}
                </a>
              ) : null}
              {contact.phone ? (
                <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-11 items-center gap-2 rounded-md border border-animeo-border bg-animeo-surface px-3 text-sm font-medium text-animeo-dark transition hover:border-animeo-border-strong">
                  <Phone aria-hidden="true" className="h-4 w-4 text-animeo" />
                  {contact.phone}
                </a>
              ) : null}
            </div>
          </>
        ) : (
          <p className="text-sm text-animeo-muted">Aucun contact n’est encore renseigné pour votre espace.</p>
        )}
      </Card>
    </SettingsFrame>
  );
}
