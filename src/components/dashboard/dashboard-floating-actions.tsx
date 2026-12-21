"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { CalendarCheck, CalendarPlus, Lock, Plus } from "lucide-react";
import { useAppointments } from "@/components/appointments/appointments-context";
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

  // Agenda sous 1280 px (décision de Loïc, 2026-12-21) : un seul bouton « + »,
  // qui porte aussi la gestion ; la pile reste celle de l'ordinateur.
  const onAgenda = pathname === "/dashboard/agenda";

  return (
    <>
      {onAgenda ? <AgendaSpeedDial pendingCount={pendingCount} onManage={() => openManager()} /> : null}
      {/* Téléphone et petite tablette (décision de Loïc, 2026-12-16) : la
          gestion des rendez-vous a aussi son bouton flottant, au-dessus de la
          barre du bas ; sur l'agenda, elle est dans le « + ». */}
      {onAgenda ? null : (
      <div
        data-floating-mobile
        className="fixed right-4 z-40 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:hidden"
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
      )}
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
        className={`group/fab fixed bottom-8 right-[calc(2rem+var(--scroll-lock-gap,0px))] z-40 hidden h-16 w-16 hover:h-36 has-[:focus-visible]:h-36 data-[open=true]:h-36 ${onAgenda ? "xl:block" : "md:block"}`}
      >
        <FloatingAction
          label={`Gestion des rendez-vous${pendingCount > 0 ? ` — ${pendingCount} en attente` : ""}`}
          onClick={() => act(() => openManager())}
          className="bg-animeo-dark shadow-[0_10px_24px_rgba(14,42,59,0.35)]"
          wrapperClassName="z-0 -translate-y-3 group-hover/fab:-translate-y-20 group-has-[:focus-visible]/fab:-translate-y-20 group-data-[open=true]/fab:-translate-y-20"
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
 * Agenda sur téléphone et tablette : le « + » de Google Agenda. Un appui
 * empile trois actions nommées au-dessus du bouton, sous un voile ; le « + »
 * tourne en croix. Le menu reste dans la page, `inert` quand il est fermé :
 * les sélecteurs qui cherchent un menu ouvert écartent [inert].
 */
function AgendaSpeedDial({ pendingCount, onManage }: { pendingCount: number; onManage: () => void }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // La dernière action, la plus proche du pouce, reçoit le focus.
  useEffect(() => {
    if (open) menuItems().at(-1)?.focus();
  }, [open]);

  function menuItems() {
    return Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  }

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function choose(action: () => void) {
    // Le focus d'abord rendu au bouton : la fenêtre qui s'ouvre l'y ramènera.
    close();
    action();
  }

  function request(action: AgendaQuickAction) {
    window.dispatchEvent(new CustomEvent<AgendaQuickAction>(AGENDA_QUICK_ACTION_EVENT, { detail: action }));
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key === "Tab") { setOpen(false); return; }
    const items = menuItems();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? (current + 1) % items.length
      : event.key === "ArrowUp" ? (current <= 0 ? items.length : current) - 1
        : event.key === "Home" ? 0
          : event.key === "End" ? items.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    items[next]?.focus();
  }

  const actions: { label: string; icon: ReactNode; badge?: number; run: () => void }[] = [
    { label: "Gestion des rendez-vous", icon: <CalendarCheck aria-hidden="true" className="h-5 w-5" />, badge: pendingCount, run: onManage },
    { label: "Bloquer un créneau", icon: <Lock aria-hidden="true" className="h-5 w-5" />, run: () => request("block-slot") },
    { label: "Nouveau rendez-vous", icon: <CalendarPlus aria-hidden="true" className="h-5 w-5" />, run: () => request("new-appointment") },
  ];
  const pendingLabel = pendingCount > 0 ? ` — ${pendingCount} demande${pendingCount > 1 ? "s" : ""} en attente` : "";

  return (
    <div className="xl:hidden" onKeyDown={handleKeyDown}>
      <div
        aria-hidden="true"
        onClick={close}
        className={`fixed inset-0 z-[60] bg-animeo-veil/60 transition-opacity duration-150 motion-reduce:transition-none ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />
      {/* Au-dessus de la barre du bas (58 px) et de la barre gestuelle ;
          à partir de 768 px, plus de barre du bas. */}
      <div
        data-floating-mobile
        className={`pointer-events-none fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] flex flex-col items-end gap-3 sm:right-6 md:right-8 md:bottom-[calc(2rem+env(safe-area-inset-bottom))] ${open ? "z-[61]" : "z-40"}`}
      >
        <div ref={menuRef} id="agenda-speed-dial" role="menu" aria-label="Ajouter à l’agenda" inert={!open} className="flex flex-col items-end gap-3">
          {actions.map((action, index) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => choose(action.run)}
              aria-label={action.badge ? `${action.label} — ${action.badge} en attente` : undefined}
              // Les actions montent l'une après l'autre depuis le bouton ; elles partent ensemble.
              style={{ transitionDelay: open ? `${(actions.length - 1 - index) * 35}ms` : "0ms" }}
              className={`flex min-h-12 items-center gap-3 rounded-full border border-animeo-border bg-animeo-surface py-1.5 pl-5 pr-1.5 text-sm font-semibold text-animeo-dark shadow-menu transition-[opacity,transform] duration-150 ease-out hover:bg-animeo-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark motion-reduce:transition-none ${open ? "pointer-events-auto opacity-100" : "translate-y-2 opacity-0"}`}
            >
              {action.badge ? <span aria-hidden="true" className="-mr-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-animeo-accent px-1.5 text-xs font-black text-animeo-on-accent">{action.badge}</span> : null}
              {action.label}
              <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-animeo-soft text-animeo">{action.icon}</span>
            </button>
          ))}
        </div>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => (open ? close() : setOpen(true))}
          aria-label={open ? "Fermer le menu d’ajout" : `Ajouter à l’agenda${pendingLabel}`}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls="agenda-speed-dial"
          className="pointer-events-auto relative flex h-14 w-14 items-center justify-center rounded-full bg-animeo text-white shadow-[0_10px_24px_color-mix(in_srgb,var(--theme-brand)_35%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark"
        >
          <Plus aria-hidden="true" className={`h-6 w-6 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-45" : ""}`} strokeWidth={2.5} />
          {pendingCount > 0 && !open ? (
            <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-animeo-accent px-1.5 text-xs font-black text-animeo-on-accent">{pendingCount}</span>
          ) : null}
        </button>
      </div>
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
