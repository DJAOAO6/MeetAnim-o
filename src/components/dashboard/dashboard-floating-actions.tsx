"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { CalendarCheck, CalendarPlus, Lock, Plus } from "lucide-react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { ActionMenu } from "@/components/ui/action-menu";
import { useSidebar } from "@/components/layout/sidebar-provider";
import { tooltipBubbleClassName } from "@/components/ui/tooltip";

// Routes où ce cluster entre en concurrence directe avec les actions déjà
// présentes à l'écran (unification des tournées, phase 2 : "+ Nouvelle
// journée", "Ouvrir ma tournée"…) — masqué plutôt que superposé. Pendant
// la configuration initiale aussi : il n'y a encore ni horaires ni
// prestations, et un rendez-vous n'y aurait pas de sens. Paramètres (lot 1,
// A06, validé par Loïc) : la barre d'enregistrement y occupe le bas de page.
const HIDDEN_ON_ROUTES = ["/dashboard/tournees", "/dashboard/secteurs", "/dashboard/bienvenue", "/dashboard/parametres"];

/**
 * Action d'ajout demandée depuis le « + » flottant de l'agenda, sur
 * téléphone. L'agenda l'écoute : lui seul sait quel jour est affiché et sait
 * ouvrir la fenêtre de blocage. Un événement, comme pour le tiroir du menu
 * (OPEN_MENU_EVENT) : les deux composants sont frères, montés par le layout.
 */
export const AGENDA_QUICK_ACTION_EVENT = "agenda:quick-action";
export type AgendaQuickAction = "new-appointment" | "block-slot";

export function DashboardFloatingActions() {
  const pathname = usePathname();
  const { appointments, openManager, openNewAppointment } = useAppointments();
  const pendingCount = appointments.filter((appointment) => appointment.status === "pending").length;
  const { pointerFine } = useSidebar();
  // Au doigt (tablette), pas de survol : la pile reste repliée, un premier
  // appui la déplie, un appui ailleurs la replie (lot 1, A06, règle 2).
  const [touchOpen, setTouchOpen] = useState(false);
  const pileRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!touchOpen) return;
    function close(event: PointerEvent) {
      if (!pileRef.current?.contains(event.target as Node)) setTouchOpen(false);
    }
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [touchOpen]);

  /** Au doigt, un appui sur la pile repliée la déplie au lieu d'agir. */
  function act(action: () => void) {
    if (!pointerFine && !touchOpen) { setTouchOpen(true); return; }
    setTouchOpen(false);
    action();
  }

  if (HIDDEN_ON_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))) return null;

  return (
    <>
      {pathname === "/dashboard/agenda" ? <AgendaMobileAdd /> : null}
      {/* Téléphone et petite tablette (décision de Loïc, 2026-12-16) : la
          gestion des rendez-vous a aussi son bouton flottant, au-dessus de la
          barre du bas — et au-dessus du « + » sur l'agenda. */}
      <div
        data-floating-mobile
        className={`fixed right-4 z-40 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:hidden ${pathname === "/dashboard/agenda" ? "max-sm:bottom-[calc(9.25rem+env(safe-area-inset-bottom))]" : ""}`}
      >
        <button
          type="button"
          onClick={() => openManager()}
          aria-label={`Gestion des rendez-vous${pendingCount > 0 ? ` — ${pendingCount} en attente` : ""}`}
          className="relative flex h-14 w-14 items-center justify-center rounded-full bg-animeo-dark text-white shadow-[0_10px_24px_rgba(14,42,59,0.35)] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark"
        >
          <CalendarCheck aria-hidden="true" className="h-6 w-6" />
          {pendingCount > 0 ? (
            <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-animeo-accent px-1.5 text-xs font-black text-animeo-on-accent">
              {pendingCount}
            </span>
          ) : null}
        </button>
      </div>
      {/* Masqué sous md : la barre de navigation du bas (MobileBottomNav) et
          le bouton principal de chaque page couvrent ces deux actions sur
          mobile, où ce cluster flottant recouvrait du contenu réel — ici les
          cartes de statistiques et les filtres de l'agenda.
          `data-floating-actions` : la mise en page réserve le bas de page à
          ces boutons (layout.tsx).

          Pile repliée (décembre 2026, demande de Loïc) : les deux boutons
          sont l'un sur l'autre, la gestion dépassant derrière « Nouveau
          rendez-vous » avec son nombre de demandes visible. Au survol — ou
          quand l'un d'eux a le focus clavier (focus-visible : après un clic, la pile se replie quand même) — la pile se déploie vers
          le haut, et se replie dès que la souris quitte la zone.
          La zone grandit avec la pile (h-16 → h-36) : sans cela, le trajet
          de la souris entre les deux boutons sortirait de la zone et la
          pile se refermerait sous le curseur.
          Sans survol possible (tablette au doigt), un premier appui la
          déplie (data-open), un appui ailleurs la replie. */}
      <div
        ref={pileRef}
        data-floating-actions
        data-open={touchOpen}
        className="group/fab fixed bottom-8 right-[calc(2rem+var(--scroll-lock-gap,0px))] z-40 hidden h-16 w-16 hover:h-36 has-[:focus-visible]:h-36 data-[open=true]:h-36 md:block"
      >
        <FloatingAction
          label={`Gestion des rendez-vous${pendingCount > 0 ? ` — ${pendingCount} en attente` : ""}`}
          onClick={() => act(() => openManager())}
          className="bg-animeo-dark shadow-[0_10px_24px_rgba(14,42,59,0.35)]"
          wrapperClassName="z-0 -translate-y-3 scale-90 group-hover/fab:-translate-y-20 group-hover/fab:scale-100 group-has-[:focus-visible]/fab:-translate-y-20 group-has-[:focus-visible]/fab:scale-100 group-data-[open=true]/fab:-translate-y-20 group-data-[open=true]/fab:scale-100"
          badge={pendingCount > 0 ? pendingCount : undefined}
        >
          <CalendarCheck aria-hidden="true" className="h-6 w-6" />
        </FloatingAction>

        <FloatingAction
          label="Nouveau rendez-vous"
          onClick={() => act(() => openNewAppointment())}
          className="bg-animeo shadow-[0_10px_24px_color-mix(in_srgb,var(--theme-brand)_35%,transparent)]"
          wrapperClassName="z-10"
        >
          <CalendarPlus aria-hidden="true" className="h-6 w-6" />
        </FloatingAction>
      </div>
    </>
  );
}

/**
 * Agenda sur téléphone : le « + » flottant est l'unique entrée pour ajouter
 * (PLAN-BOUTONS, 3.1). Il ouvre le même menu que le bouton double de la
 * barre sur ordinateur — nouveau rendez-vous, bloquer un créneau —, en
 * feuille basse. Au-dessus de la barre de navigation, sous `sm` seulement :
 * au-delà, la barre de l'agenda porte déjà ces deux actions.
 */
function AgendaMobileAdd() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  function request(action: AgendaQuickAction) {
    window.dispatchEvent(new CustomEvent<AgendaQuickAction>(AGENDA_QUICK_ACTION_EVENT, { detail: action }));
  }

  return (
    <div
      ref={containerRef}
      data-floating-mobile
      className="fixed right-4 z-40 sm:hidden"
      // Au-dessus de la barre du bas (58 px) et de la barre gestuelle du téléphone.
      style={{ bottom: "calc(4.75rem + env(safe-area-inset-bottom))" }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ajouter à l’agenda"
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-animeo text-white shadow-[0_10px_24px_color-mix(in_srgb,var(--theme-brand)_35%,transparent)] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark"
      >
        <Plus aria-hidden="true" className="h-6 w-6" strokeWidth={2.5} />
      </button>
      <ActionMenu
        open={open}
        onClose={(returnFocus) => { setOpen(false); if (returnFocus) triggerRef.current?.focus(); }}
        label="Ajouter à l’agenda"
        containerRef={containerRef}
        side="top"
        items={[
          { label: "Nouveau rendez-vous", icon: <CalendarPlus aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => request("new-appointment") },
          { label: "Bloquer un créneau", icon: <Lock aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => request("block-slot") },
        ]}
      />
    </div>
  );
}

/**
 * Bouton flottant et son intitulé.
 *
 * L'intitulé apparaît au survol **à gauche** du bouton, jamais au-dessus :
 * les deux boutons sont l'un sous l'autre, une étiquette au-dessus
 * recouvrirait son voisin. Il est rendu en permanence, seulement masqué,
 * pour que la souris ne le fasse pas apparaître puis disparaître en
 * traversant l'espace qui le sépare du bouton.
 *
 * `aria-label` porte le même texte : au clavier et au lecteur d'écran,
 * l'intitulé est disponible sans survol.
 */
function FloatingAction({ label, onClick, className, wrapperClassName = "", badge, children }: {
  label: string;
  onClick: () => void;
  className: string;
  /** Place dans la pile : décalage, échelle, ordre d'empilement. */
  wrapperClassName?: string;
  badge?: number;
  children: React.ReactNode;
}) {
  return (
    <div className={`group absolute bottom-0 right-0 flex items-center transition-transform duration-200 ease-out motion-reduce:transition-none ${wrapperClassName}`}>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute right-[calc(100%+0.75rem)] whitespace-nowrap ${tooltipBubbleClassName} opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 group-data-[open=true]/fab:opacity-100`}
      >
        {label}
      </span>

      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={`relative flex h-16 w-16 items-center justify-center rounded-full text-white transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark ${className}`}
      >
        {children}
        {badge !== undefined ? (
          <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-animeo-accent px-1.5 text-xs font-black text-animeo-on-accent">
            {badge}
          </span>
        ) : null}
      </button>
    </div>
  );
}
