"use client";

import { ArrowRight, Camera, Check, Image as ImageIcon, MapPin, MessageSquareQuote, ParkingSquare, Share2, Wallet, FileText, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { ProfileSettings } from "@/data/settings";
import { hasCabinet } from "@/lib/practice-mode";

type ChecklistItem = { id: string; label: string; hint: string; icon: LucideIcon; done: boolean; target: { kind: "field"; id: string } | { kind: "cabinet" } };

const filled = (value: string | null | undefined) => Boolean(value?.trim());

/** Ce qui rend une page de réservation complète, dans l'ordre où le client le voit. */
export function checklistItems(profile: ProfileSettings): ChecklistItem[] {
  const items: ChecklistItem[] = [
    { id: "photo", label: "Votre photo", hint: "Un visage rassure avant un premier rendez-vous.", icon: Camera, done: filled(profile.photo), target: { kind: "field", id: "public-photo" } },
    { id: "cover", label: "Une photo de couverture", hint: "En haut de la page, derrière votre nom.", icon: ImageIcon, done: filled(profile.coverPicture), target: { kind: "field", id: "public-cover" } },
    { id: "tagline", label: "Une phrase d’accroche", hint: "Votre métier en une ligne, sous votre nom.", icon: MessageSquareQuote, done: filled(profile.tagline), target: { kind: "field", id: "public-tagline" } },
    { id: "bio", label: "Votre présentation", hint: "Quelques lignes sur votre approche.", icon: FileText, done: filled(profile.bio), target: { kind: "field", id: "public-bio" } },
    { id: "payments", label: "Les moyens de paiement", hint: "Le client sait comment régler.", icon: Wallet, done: profile.paymentMethods.length > 0 || filled(profile.acceptedPayments), target: { kind: "field", id: "public-payments" } },
    { id: "links", label: "Un site ou un réseau", hint: "Pour en savoir plus sur vous.", icon: Share2, done: [profile.website, profile.facebook, profile.instagram, profile.linkedin].some(filled), target: { kind: "field", id: "public-links" } },
  ];
  if (hasCabinet(profile.practiceMode)) {
    items.push(
      { id: "address", label: "L’adresse du cabinet", hint: "Dans « Mon cabinet ».", icon: MapPin, done: filled(profile.address) && filled(profile.city), target: { kind: "cabinet" } },
      { id: "access", label: "Accès ou stationnement", hint: "Dans « Mon cabinet ».", icon: ParkingSquare, done: filled(profile.cabinetInstructions) || filled(profile.parkingInformation), target: { kind: "cabinet" } },
    );
  }
  return items;
}

function goToField(id: string) {
  const element = document.getElementById(id);
  if (!element) return;
  element.scrollIntoView({ behavior: "smooth", block: "center" });
  element.querySelector<HTMLElement>("input:not([type=file]), textarea, button")?.focus({ preventScroll: true });
}

/** En haut de « Présentation et lien » : ce qui reste à remplir, avec un bouton par élément. */
export function PublicPageChecklist({ profile, onOpenCabinet }: { profile: ProfileSettings; onOpenCabinet?: () => void }) {
  const items = checklistItems(profile);
  const done = items.filter((item) => item.done);
  const todo = items.filter((item) => !item.done);
  const percent = Math.round((done.length / items.length) * 100);

  return (
    <Card className="p-5 sm:p-6" data-testid="public-page-checklist">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-animeo-dark">{todo.length === 0 ? "Votre page est complète" : "Pour une page complète"}</h2>
        <p className="text-sm font-semibold text-animeo-dark">{done.length} sur {items.length}</p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-animeo-border-soft" role="progressbar" aria-label="Page complétée" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className="h-full rounded-full bg-animeo transition-all" style={{ width: `${percent}%` }} />
      </div>

      {todo.length > 0 ? (
        <ul className="mt-5 grid gap-2 md:grid-cols-2">
          {todo.map((item) => {
            const Icon = item.icon;
            const target = item.target;
            return (
              <li key={item.id} className="flex items-center gap-3 rounded-xl border border-animeo-border bg-animeo-surface p-3">
                <span aria-hidden="true" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-animeo-soft text-animeo"><Icon className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-animeo-dark">{item.label}</span>
                  <span className="block text-xs text-animeo-muted">{item.hint}</span>
                </span>
                <button
                  type="button"
                  onClick={() => (target.kind === "field" ? goToField(target.id) : onOpenCabinet?.())}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-animeo hover:bg-animeo-soft"
                >
                  {target.kind === "field" ? "Remplir" : "Ouvrir"}
                  <span className="sr-only">{target.kind === "field" ? "" : " Mon cabinet"} : {item.label}</span>
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {done.length > 0 ? (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Déjà renseigné">
          {done.map((item) => (
            <li key={item.id} className="inline-flex items-center gap-1.5 rounded-full bg-animeo-bg px-3 py-1 text-xs font-medium text-animeo-dark">
              <Check aria-hidden="true" className="h-3.5 w-3.5 text-animeo-success" />
              {item.label}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
