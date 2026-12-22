"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { CalendarCheck, CalendarPlus, Plus } from "lucide-react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useRegisteredPageActions } from "@/components/layout/page-actions";
import { tooltipBubbleClassName } from "@/components/ui/tooltip";
import { useBackToClose } from "@/lib/overlay-history";

/** Aucun bouton flottant : pas encore d'horaires (premier réglage), ou une barre d'enregistrement en bas de page. */
const HIDDEN_ON_ROUTES = ["/dashboard/tournees", "/dashboard/bienvenue", "/dashboard/parametres"];
/** Au doigt, page de chiffres alignés à droite : rien ne doit les couvrir (lot 5). */
const NO_DIAL_ON_ROUTES = ["/dashboard/statistiques"];
/** Sur ordinateur, « Planifier » occupe déjà le coin de Secteurs. */
const NO_PILE_ON_ROUTES = ["/dashboard/secteurs"];

function isOn(pathname: string, routes: string[]) {
  return routes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/**
 * Boutons flottants de tout l'espace professionnel (DESIGN.md §7).
 *
 * Téléphone et tablette au doigt : un seul « + », même place et même forme
 * partout (lot 1 du chantier téléphone et tablette, 2026-12-22). À la souris,
 * dès 768 px : la pile des deux boutons, inchangée. L'agenda à la souris sous
 * 1280 px garde le « + » décidé le 2026-12-21.
 */
export function DashboardFloatingActions() {
  const pathname = usePathname();
  const { appointments, openManager, openNewAppointment } = useAppointments();
  const pendingCount = appointments.filter((appointment) => appointment.status === "pending").length;

  if (isOn(pathname, HIDDEN_ON_ROUTES)) return null;
  const onAgenda = pathname === "/dashboard/agenda";

  return (
    <>
      {isOn(pathname, NO_DIAL_ON_ROUTES) ? null : <SpeedDial
        key={pathname}
        pendingCount={pendingCount}
        onManage={() => openManager()}
        onNewAppointment={() => openNewAppointment()}
        className={onAgenda ? "xl:hidden" : "md:hidden handheld:block"}
      />}
      {/* `data-floating-actions` : la mise en page réserve le bas de page à
          ces boutons (layout.tsx).

          Pile repliée (décembre 2026, demande de Loïc) : les deux boutons
          sont l'un sur l'autre, la gestion dépassant derrière « Nouveau
          rendez-vous » avec son nombre de demandes visible. Au survol — ou
          quand l'un d'eux a le focus clavier (focus-visible : après un clic, la pile se replie quand même) — la pile se déploie vers
          le haut, et se replie dès que la souris quitte la zone.
          La zone grandit avec la pile (h-16 → h-36) : sans cela, le trajet
          de la souris entre les deux boutons sortirait de la zone et la
          pile se refermerait sous le curseur. */}
      {isOn(pathname, NO_PILE_ON_ROUTES) ? null : (
      <div
        data-floating-actions
        className={`group/fab fixed bottom-8 right-[calc(2rem+var(--scroll-lock-gap,0px))] z-40 hidden h-16 w-16 hover:h-36 has-[:focus-visible]:h-36 ${onAgenda ? "xl:block" : "md:block handheld:hidden"}`}
      >
        <FloatingAction
          label={`Gestion des rendez-vous${pendingCount > 0 ? ` — ${pendingCount} en attente` : ""}`}
          onClick={() => openManager()}
          className="bg-animeo-dark shadow-[0_10px_24px_rgba(14,42,59,0.35)]"
          wrapperClassName="z-0 -translate-y-3 group-hover/fab:-translate-y-20 group-has-[:focus-visible]/fab:-translate-y-20"
          badge={pendingCount > 0 ? pendingCount : undefined}
        >
          <CalendarCheck aria-hidden="true" className="h-6 w-6" />
        </FloatingAction>

        <FloatingAction
          label="Nouveau rendez-vous"
          onClick={() => openNewAppointment()}
          className="bg-animeo shadow-[0_10px_24px_color-mix(in_srgb,var(--theme-brand)_35%,transparent)]"
          wrapperClassName="z-10"
        >
          <CalendarPlus aria-hidden="true" className="h-6 w-6" />
        </FloatingAction>
      </div>
      )}
    </>
  );
}

type DialAction = { id: string; label: string; icon: ReactNode; badge?: number; run: () => void };

/**
 * Le « + » : un appui empile au plus quatre actions nommées, la plus
 * fréquente au plus près du pouce, sous un voile clair ; le « + » devient une
 * croix. Il se referme d'un appui ailleurs, avec Échap ou par le retour du
 * téléphone. Le menu reste dans la page, `inert` quand il est fermé : les
 * sélecteurs qui cherchent un menu ouvert écartent [inert].
 */
function SpeedDial({ pendingCount, onManage, onNewAppointment, className }: { pendingCount: number; onManage: () => void; onNewAppointment: () => void; className: string }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pageActions = useRegisteredPageActions();
  useBackToClose(close, open);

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

  // De haut en bas : la gestion, les actions de la page, puis le rendez-vous sous le pouce.
  const appointment = pageActions.find((action) => action.id === "appointment");
  const actions: DialAction[] = [
    { id: "manage", label: "Gestion des rendez-vous", icon: <CalendarCheck aria-hidden="true" className="h-[22px] w-[22px]" />, badge: pendingCount, run: onManage },
    ...pageActions.filter((action) => action.id !== "appointment").reverse().map((action) => ({ id: action.id, label: action.label, icon: action.icon, run: action.run })),
    { id: "appointment", label: appointment?.label ?? "Nouveau rendez-vous", icon: <CalendarPlus aria-hidden="true" className="h-[22px] w-[22px]" />, run: appointment?.run ?? onNewAppointment },
  ];
  const pendingLabel = pendingCount > 0 ? ` — ${pendingCount} demande${pendingCount > 1 ? "s" : ""} en attente` : "";

  return (
    <div className={className} onKeyDown={handleKeyDown}>
      <div
        aria-hidden="true"
        onClick={close}
        className={`fixed inset-0 z-[60] bg-animeo-bg/90 transition-opacity duration-150 motion-reduce:transition-none ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />
      {/* Téléphone : juste au-dessus de la barre du bas ; tablette : dans le coin. */}
      <div
        data-floating-mobile
        data-open={open || undefined}
        className={`pointer-events-none fixed right-4 bottom-[calc(var(--bottom-nav-top)+1rem)] flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2 md:right-6 md:bottom-[calc(1.5rem+env(safe-area-inset-bottom))] ${open ? "z-[61]" : "z-40"}`}
      >
        {/* Un fondu d'un seul bloc, sans glissement. `will-change` garde le même dessin
            du début à la fin : sinon le navigateur redessine les textes au dernier
            instant, décalés d'une fraction de pixel, et ils scintillent (2026-12-22). */}
        <div ref={menuRef} id="speed-dial" role="menu" aria-label="Actions rapides" inert={!open} className={`flex max-w-full flex-col items-end gap-2 transition-opacity duration-150 ease-out will-change-[opacity] motion-reduce:transition-none ${open ? "opacity-100" : "opacity-0"}`}>
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => choose(action.run)}
              aria-label={action.badge ? `${action.label} — ${action.badge} en attente` : undefined}
              className={`flex h-14 max-w-full items-center gap-3 rounded-full bg-[var(--theme-sidebar-active-bg)] px-6 text-[15px] font-semibold text-[var(--theme-sidebar-active-text)] shadow-menu focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark max-[359px]:gap-2 max-[359px]:px-4 max-[359px]:text-sm [&>svg]:shrink-0 ${open ? "pointer-events-auto" : ""}`}
            >
              {action.icon}
              <span className="truncate">{action.label}</span>
              {action.badge ? <span aria-hidden="true" className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-animeo-accent px-1.5 text-xs font-black text-animeo-on-accent">{action.badge}</span> : null}
            </button>
          ))}
        </div>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => (open ? close() : setOpen(true))}
          aria-label={open ? "Fermer les actions rapides" : `Actions rapides${pendingLabel}`}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls="speed-dial"
          className={`pointer-events-auto relative flex h-[60px] w-[60px] items-center justify-center bg-animeo text-white shadow-[0_10px_24px_color-mix(in_srgb,var(--theme-brand)_35%,transparent)] transition-[border-radius] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark motion-reduce:transition-none ${open ? "rounded-[30px]" : "rounded-[20px]"}`}
        >
          <Plus aria-hidden="true" className={`h-7 w-7 will-change-transform transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-45" : ""}`} strokeWidth={2.25} />
          {pendingCount > 0 && !open ? (
            <span aria-hidden="true" className="absolute -right-[7px] -top-[7px] flex h-6 min-w-6 items-center justify-center rounded-full bg-animeo-accent px-1.5 text-xs font-black text-animeo-on-accent">{pendingCount}</span>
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
        className={`pointer-events-none absolute right-[calc(100%+0.75rem)] whitespace-nowrap ${tooltipBubbleClassName} opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100`}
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
