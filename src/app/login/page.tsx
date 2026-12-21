import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { AnimeoLogo } from "@/components/brand/animeo-logo";

export const metadata: Metadata = { title: "Connexion" };

const points = [
  "Agenda, demandes en ligne et rappels au même endroit.",
  "Secteurs et déplacements préparés sur la carte.",
  "Fiches clients et animaux, jusqu’au compte rendu.",
];

/**
 * Connexion (lot 5, A13) : écran partagé sur ordinateur — à gauche, ce
 * qu'est 1002 Pattes ; à droite, le formulaire seul. Sur téléphone, le logo
 * puis le formulaire.
 *
 * Crème de la maquette validée : la page de connexion est hors du thème du
 * logiciel (ni palette ni mode sombre choisis avant d'être connecté).
 */
export default function LoginPage() {
  return (
    <main className="flex min-h-screen bg-animeo-bg">
      <section aria-label="1002 Pattes" className="hidden w-[38%] max-w-[600px] shrink-0 flex-col border-r border-[#ecd9c8] bg-[#f8efe6] px-14 py-16 lg:flex">
        <AnimeoLogo size="hero" priority />
        <p className="mt-14 max-w-sm text-2xl font-semibold leading-snug text-animeo-dark">Le cabinet des praticiens qui soignent les animaux.</p>
        <ol className="mt-7 space-y-4">
          {points.map((point, index) => (
            <li key={point} className="flex items-start gap-3 text-[15px] text-animeo-dark">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-animeo-surface text-sm font-semibold text-animeo">{index + 1}</span>
              <span className="pt-0.5">{point}</span>
            </li>
          ))}
        </ol>
        <p className="mt-auto pt-10 text-sm text-animeo-muted">Accès sur invitation, pour les praticiens et leur équipe.</p>
      </section>

      <div className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-[420px]">
          <div className="mb-8 lg:hidden">
            <AnimeoLogo size="hero" priority />
          </div>
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
