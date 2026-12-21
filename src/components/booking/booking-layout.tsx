import type { ReactNode } from "react";
import { CalendarDays, MailCheck, PawPrint } from "lucide-react";
import { AnimeoLogo } from "@/components/brand/animeo-logo";
import { BookingHeader } from "@/components/booking/booking-header";
import { AboutCard, InfoColumn, hasInfoColumn } from "@/components/booking/sidebar/professional-sidebar";
import type { PublicProfessional } from "@/data/public-booking";
import type { PublicPageConfig } from "@/data/public-page";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";

/** Où le rendez-vous a lieu, d'après ce qui est proposé aujourd'hui. */
function placeText(professional: PublicProfessional) {
  const cabinet = hasCabinet(professional.practiceMode) && professional.cabinetAvailable;
  const home = visitsHomes(professional.practiceMode) && professional.homeAvailable;
  if (cabinet && home) return "Au cabinet ou à domicile";
  if (cabinet) return "Au cabinet";
  if (home) return "À domicile";
  return "Au lieu convenu";
}

/**
 * « Comment ça se passe » : ce qu'on envoie est une demande, que le
 * professionnel confirme (remplace l'encart du lot 4, A28). En ligne à partir
 * de 768 px de page, en colonne sur téléphone.
 */
export function HowItWorks({ professional }: { professional: PublicProfessional }) {
  const steps = [
    { icon: CalendarDays, title: "Vous envoyez votre demande", text: "Prestation, lieu et horaire" },
    { icon: MailCheck, title: `${professional.firstName} vous répond par e-mail`, text: "Confirmation ou autre horaire" },
    { icon: PawPrint, title: "Votre rendez-vous est confirmé", text: placeText(professional) },
  ];
  return (
    <section aria-labelledby="comment-ca-se-passe" className="rounded-[18px] border border-[var(--booking-line)] bg-white p-5 @min-[48rem]:p-6">
      <h2 id="comment-ca-se-passe" className="sr-only">Comment ça se passe</h2>
      <ol className="grid gap-4 @min-[48rem]:grid-cols-3 @min-[48rem]:gap-5">
        {steps.map((step) => (
          <li key={step.title} className="flex items-center gap-3">
            <span aria-hidden="true" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--booking-tint)] text-[var(--theme-primary)]">
              <step.icon className="h-[22px] w-[22px]" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-[700] text-[var(--booking-ink)]">{step.title}</span>
              <span className="block text-sm text-animeo-muted">{step.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * Mise en page commune à la page publique et à l'aperçu de l'éditeur :
 * en-tête, message du moment, parcours et colonne d'informations, puis les
 * étapes et « À propos » sous le parcours.
 *
 * Les points de rupture sont des requêtes de conteneur (`@min-[…]`), pas de
 * fenêtre : la page entière est le conteneur, si bien que l'aperçu réduit de
 * l'éditeur (1180 ou 390 px) se compose comme le vrai appareil. Sur la vraie
 * page, le conteneur a la largeur de la fenêtre : rien ne change.
 *
 * Ordre : sur ordinateur, parcours, étapes et « À propos » à gauche, infos
 * (340 px) à droite ; sur téléphone, parcours, étapes, infos, « À propos ».
 * La colonne d'infos est collante : elle suit le défilement le long du
 * parcours, au lieu de laisser un grand vide. Le parcours, lui, ne l'est
 * pas : collant, il empêchait le choix d'un créneau de tournée proposé
 * (tour-suggestions.spec.ts), sans erreur visible.
 */
export function BookingLayout({ professional, page, flow, showSteps = true }: { professional: PublicProfessional; page: Pick<PublicPageConfig, "sections" | "theme">; flow: ReactNode; showSteps?: boolean }) {
  const practicalVisible = page.sections.some((section) => section.id === "practical" && section.visible);
  const about = page.sections.find((section) => section.id === "about" && section.visible);
  // Rien à montrer à côté du parcours : il garde la largeur d'une colonne
  // (pas un vide de 340 px à droite), centré.
  const withInfo = hasInfoColumn(professional, page.sections);
  return (
    <div className="@container/page">
      <BookingHeader professional={professional} font={page.theme.font} showRegistration={!practicalVisible} infoLink={withInfo} />

      {/* Message du praticien, affiché avant le parcours : c'est souvent une
          information qui change la décision du visiteur (fermeture, absence).
          Rien ne s'affiche quand le message est vide. */}
      {professional.availabilityMessage ? (
        <div className="mx-auto max-w-6xl px-4 pt-6 @min-[40rem]:px-6">
          <p role="status" className="rounded-lg border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm font-semibold leading-6 text-animeo-dark">
            {professional.availabilityMessage}
          </p>
        </div>
      ) : null}

      <div className="mx-auto max-w-6xl px-4 py-6 @min-[40rem]:px-6 @min-[40rem]:py-10">
        {/* Deux colonnes indépendantes : à gauche le parcours, puis les étapes
            et « À propos » ; à droite les infos. Les étapes suivent le parcours
            sans attendre la fin des infos : quelle que soit leur longueur,
            aucun vide ne se creuse entre deux blocs. Sur téléphone, la colonne
            de gauche s'efface (contents) et l'ordre devient parcours, étapes,
            infos, À propos. */}
        <div className={`grid grid-cols-1 gap-6 @min-[64rem]:items-start @min-[64rem]:gap-8 ${withInfo ? "@min-[64rem]:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
          <div className={`contents @min-[64rem]:flex @min-[64rem]:min-w-0 @min-[64rem]:flex-col @min-[64rem]:gap-6 ${withInfo ? "" : "@min-[64rem]:mx-auto @min-[64rem]:w-full @min-[64rem]:max-w-[732px]"}`}>
            <div className="order-1 min-w-0">{flow}</div>
            {showSteps ? (
              <div className="order-2">
                <HowItWorks professional={professional} />
              </div>
            ) : null}
            {about ? (
              <div className="order-4 empty:hidden">
                <AboutCard professional={professional} section={about} />
              </div>
            ) : null}
          </div>
          {withInfo ? <InfoColumn professional={professional} sections={page.sections} className="order-3 @min-[64rem]:order-none @min-[64rem]:sticky @min-[64rem]:top-6" /> : null}
        </div>

        <footer className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 py-6 text-center text-xs font-bold text-animeo-muted">
          <span>Propulsé par</span><AnimeoLogo size="footer" />
        </footer>
      </div>
    </div>
  );
}
