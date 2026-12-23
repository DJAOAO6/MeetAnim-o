"use client";

import { useBackToClose } from "@/lib/overlay-history";
import { lockPageScroll } from "@/lib/scroll-lock";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CalendarDays, CalendarPlus, Clock, Inbox, KeyRound, Route, Search, Send, Settings, UserRound, Users, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useClientDirectory } from "@/components/search/client-directory-context";
import { MIN_QUERY_LENGTH, normalizeForSearch, searchPeople } from "@/lib/fuzzy-match";
import type { ClientPickerOption } from "@/data/clients";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useReminders } from "@/components/dashboard/reminders-context";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { SpeciesGlyph } from "@/components/ui/species-avatar";
import { hasPermission, type PermissionKey } from "@/lib/auth/permissions";
import { hasModule, type ModuleKey } from "@/lib/modules";

/**
 * Recherche de l'en-tête (chantier C5, regroupée à la refonte de l'accueil,
 * décembre 2026). Des suggestions pendant la frappe, classées sur place
 * parmi les données déjà chargées (aucune requête par frappe), tolérantes
 * aux accents et aux fautes, en trois groupes :
 * - Animaux et clients : un animal ouvre la fiche de son propriétaire sur
 *   lui, un client sa fiche ;
 * - Rendez-vous : ceux des animaux et clients trouvés (à venir d'abord),
 *   parmi les rendez-vous chargés autour d'aujourd'hui ;
 * - Actions rapides : nouveau rendez-vous pour l'animal trouvé, sa relance,
 *   et les pages dont le nom correspond (« agenda », « relances »…).
 * Motif ARIA combobox : le focus reste dans le champ, les flèches parcourent
 * la liste. Entrée sans choix : la liste des clients filtrée (`?q=`).
 */

const LIMIT = 5;

type Choice = { href: string } | { run: () => void };
type RowIcon = { kind: "species"; species: string } | { kind: "lucide"; Icon: LucideIcon };

type Option = Choice & {
  key: string;
  icon: RowIcon;
  title: ReactNode;
  detail?: string;
  label: string;
};

type QuickAction = { label: string; keywords: string; icon: LucideIcon; href?: string; run?: "new-appointment"; module?: ModuleKey; permission?: PermissionKey };

const QUICK_ACTIONS: QuickAction[] = [
  { label: "Nouveau rendez-vous", keywords: "nouveau rendez-vous rdv creer ajouter consultation", icon: CalendarPlus, run: "new-appointment" },
  { label: "Ouvrir l’agenda", keywords: "agenda planning semaine calendrier", icon: CalendarDays, href: "/dashboard/agenda" },
  { label: "Demandes à traiter", keywords: "demandes attente reservation en ligne accepter", icon: Inbox, href: "/dashboard/agenda?demandes=1" },
  { label: "Clients et animaux", keywords: "clients animaux fiches liste", icon: Users, href: "/dashboard/clients" },
  { label: "Relances", keywords: "relances rappels relancer", icon: Send, href: "/dashboard/rappels", module: "REMINDERS" },
  { label: "Secteurs d’intervention", keywords: "secteurs tournees trajet route domicile intervention", icon: Route, href: "/dashboard/secteurs", module: "TOURS", permission: "MANAGE_PUBLIC_SETTINGS" },
  { label: "Disponibilités", keywords: "disponibilites horaires fermeture conges", icon: Clock, href: "/dashboard/parametres?tab=availability" },
  { label: "Paramètres", keywords: "parametres reglages", icon: Settings, href: "/dashboard/parametres" },
  { label: "Mon compte", keywords: "mon compte mot de passe profil", icon: KeyRound, href: "/dashboard/parametres/compte" },
];

const dayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });

function localDateId(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** « Aujourd’hui 14h00 », « Demain 9h30 », « mar. 9 déc. 10h15 ». */
function whenLabel(date: string, start: string, today: string, tomorrow: string): string {
  const time = start.replace(":", "h");
  if (date === today) return `Aujourd’hui ${time}`;
  if (date === tomorrow) return `Demain ${time}`;
  const [year, month, day] = date.split("-").map(Number);
  return `${dayFormatter.format(new Date(year, month - 1, day))} ${time}`;
}

function clientOption(client: ClientPickerOption): Option {
  const count = client.animals.length;
  return {
    key: `client-${client.id}`,
    href: `/dashboard/clients/${client.id}`,
    icon: { kind: "lucide", Icon: UserRound },
    title: `${client.firstName} ${client.lastName}`.trim(),
    label: `${client.firstName} ${client.lastName}`.trim(),
    detail: [client.city, count > 0 ? `${count} animal${count > 1 ? "aux" : ""} : ${client.animals.map((animal) => animal.name).join(", ")}` : ""].filter(Boolean).join(" · "),
  };
}

function animalOption(client: ClientPickerOption, animal: ClientPickerOption["animals"][number], detail?: string): Option {
  const owner = `${client.firstName} ${client.lastName}`.trim();
  const species = animal.species.toLocaleLowerCase("fr-FR");
  return {
    key: `animal-${animal.id}`,
    href: `/dashboard/clients/${client.id}?animal=${animal.id}`,
    icon: { kind: "species", species: animal.species },
    title: <>{animal.name}{species ? ` (${species})` : ""} <span className="font-normal text-animeo-muted">· {owner}</span></>,
    label: `${animal.name} ${species} ${owner}`,
    detail: detail ?? [species, owner].filter(Boolean).join(" · "),
  };
}

export function HeaderSearch({ variant = "header", autoFocus = false, onNavigate }: {
  variant?: "header" | "fullscreen" | "bar";
  autoFocus?: boolean;
  /** Après un choix : la recherche plein écran (mobile) se referme. */
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const currentUser = useCurrentUser();
  const { appointments, openManager, openNewAppointment } = useAppointments();
  const { reminders } = useReminders();
  // L'annuaire n'est lu qu'au moment où l'on va chercher (RGPD-08) : à
  // l'entrée dans le champ, puis relu à chaque nouvelle entrée.
  const { clients: directory, refresh: loadDirectory } = useClientDirectory();
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = `${useId()}-suggestions`;

  const normalized = normalizeForSearch(value).trim();
  const searchable = normalized.replace(/\s/g, "").length >= MIN_QUERY_LENGTH;
  const results = useMemo(() => (searchable ? searchPeople(value, directory, { limit: LIMIT }) : null), [searchable, value, directory]);

  const groups = useMemo(() => {
    const empty = { people: [] as Option[], approximate: [] as Option[], appointments: [] as Option[], actions: [] as Option[] };
    if (!searchable) return empty;
    const now = new Date();
    const today = localDateId(now);
    const tomorrowDate = new Date(now);
    tomorrowDate.setDate(now.getDate() + 1);
    const tomorrow = localDateId(tomorrowDate);
    const live = appointments.filter((appointment) => appointment.status !== "cancelled");
    const sortKey = (date: string, start: string) => `${date}T${start}`;
    const nowKey = sortKey(today, `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`);

    // Le prochain rendez-vous d'un animal, sinon le dernier : ce qui aide à
    // reconnaître le bon parmi des homonymes.
    function animalDetail(animalId: string): string | undefined {
      const own = live.filter((appointment) => appointment.animalId === animalId);
      const next = own.filter((appointment) => sortKey(appointment.date, appointment.start) >= nowKey).sort((a, b) => sortKey(a.date, a.start).localeCompare(sortKey(b.date, b.start)))[0];
      if (next) return `Prochain rendez-vous : ${whenLabel(next.date, next.start, today, tomorrow).replace(/^A/, "a").replace(/^D/, "d")} · ${next.mode === "home" ? "Domicile" : "Cabinet"}`;
      const last = own.sort((a, b) => sortKey(b.date, b.start).localeCompare(sortKey(a.date, a.start)))[0];
      return last ? `Dernier rendez-vous : ${whenLabel(last.date, last.start, today, tomorrow).replace(/ \d+h\d+$/, "")}` : undefined;
    }

    const people = results
      ? [...results.animals.map((entry) => animalOption(entry.client, entry.animal, animalDetail(entry.animal.id))), ...results.clients.map((entry) => clientOption(entry.client))].slice(0, LIMIT)
      : [];
    const approximate = results
      ? [
        ...results.approximate.clients.map((entry) => ({ option: clientOption(entry.client), score: entry.score })),
        ...results.approximate.animals.map((entry) => ({ option: animalOption(entry.client, entry.animal), score: entry.score })),
      ].sort((a, b) => b.score - a.score).slice(0, LIMIT).map((entry) => entry.option)
      : [];

    // Rendez-vous des animaux et clients trouvés, à venir d'abord.
    const animalIds = new Set(results?.animals.map((entry) => entry.animal.id) ?? []);
    const clientIds = new Set(results?.clients.map((entry) => entry.client.id) ?? []);
    const matching = live.filter((appointment) => (appointment.animalId && animalIds.has(appointment.animalId)) || (appointment.clientId && clientIds.has(appointment.clientId)));
    const upcoming = matching.filter((appointment) => sortKey(appointment.date, appointment.start) >= nowKey).sort((a, b) => sortKey(a.date, a.start).localeCompare(sortKey(b.date, b.start)));
    const past = matching.filter((appointment) => sortKey(appointment.date, appointment.start) < nowKey).sort((a, b) => sortKey(b.date, b.start).localeCompare(sortKey(a.date, a.start)));
    const appointmentOptions: Option[] = [...upcoming, ...past].slice(0, 3).map((appointment) => {
      const species = appointment.animalSpecies ? appointment.animalSpecies.toLocaleLowerCase("fr-FR") : "";
      const when = whenLabel(appointment.date, appointment.start, today, tomorrow);
      const done = sortKey(appointment.date, appointment.start) < nowKey;
      return {
        key: `appointment-${appointment.id}`,
        run: () => openManager(appointment.id),
        icon: { kind: "lucide", Icon: CalendarDays },
        title: <>{when} · {appointment.animalName}{species ? ` (${species})` : ""}</>,
        label: `${when} ${appointment.animalName}`,
        detail: [appointment.serviceName, appointment.mode === "home" ? "Domicile" : "Cabinet", appointment.mode === "home" ? appointment.city : "", appointment.status === "pending" ? "demande en attente" : done ? "passé" : ""].filter(Boolean).join(" · "),
      };
    });

    // Actions : d'abord pour l'animal (ou le client) trouvé en premier, puis
    // les pages dont le nom correspond.
    const actions: Option[] = [];
    const firstAnimal = results?.animals[0];
    const firstClient = results?.clients[0];
    if (firstAnimal) {
      const owner = `${firstAnimal.client.firstName} ${firstAnimal.client.lastName}`.trim();
      actions.push({
        key: `new-${firstAnimal.animal.id}`,
        run: () => openNewAppointment(undefined, { clientId: firstAnimal.client.id, animalId: firstAnimal.animal.id }),
        icon: { kind: "lucide", Icon: CalendarPlus },
        title: `Nouveau rendez-vous pour ${firstAnimal.animal.name}`,
        label: `Nouveau rendez-vous pour ${firstAnimal.animal.name}`,
        detail: `${firstAnimal.animal.name} et ${owner} déjà choisis`,
      });
      const reminder = reminders.find((entry) => entry.animalId === firstAnimal.animal.id && entry.status === "À relancer");
      if (reminder && hasModule(currentUser?.modules, "REMINDERS")) {
        actions.push({ key: `reminder-${reminder.id}`, href: "/dashboard/rappels", icon: { kind: "lucide", Icon: Send }, title: `Relancer ${owner}`, label: `Relancer ${owner}`, detail: `Relance à envoyer pour ${firstAnimal.animal.name}` });
      }
    } else if (firstClient) {
      const name = `${firstClient.client.firstName} ${firstClient.client.lastName}`.trim();
      actions.push({
        key: `new-client-${firstClient.client.id}`,
        run: () => openNewAppointment(undefined, { clientId: firstClient.client.id }),
        icon: { kind: "lucide", Icon: CalendarPlus },
        title: `Nouveau rendez-vous pour ${name}`,
        label: `Nouveau rendez-vous pour ${name}`,
        detail: `${name} déjà choisi`,
      });
    }
    const words = normalized.split(/\s+/).filter(Boolean);
    for (const action of QUICK_ACTIONS) {
      if (action.module && !hasModule(currentUser?.modules, action.module)) continue;
      if (action.permission && !hasPermission(currentUser, action.permission)) continue;
      const haystack = normalizeForSearch(`${action.label} ${action.keywords}`).split(/[\s’'-]+/);
      if (!words.every((word) => haystack.some((token) => token.startsWith(word)))) continue;
      actions.push({
        key: `action-${action.label}`,
        ...(action.run === "new-appointment" ? { run: () => openNewAppointment() } : { href: action.href! }),
        icon: { kind: "lucide", Icon: action.icon },
        title: action.label,
        label: action.label,
      });
    }

    return { people, approximate, appointments: appointmentOptions, actions: actions.slice(0, 4) };
  }, [searchable, results, normalized, appointments, reminders, currentUser, openManager, openNewAppointment]);

  const sections: Array<{ label: string; list: Option[] }> = [
    { label: "Animaux et clients", list: groups.people },
    { label: "Vous cherchiez peut-être", list: groups.approximate },
    { label: "Rendez-vous", list: groups.appointments },
    { label: "Actions rapides", list: groups.actions },
  ];
  const options = sections.flatMap((section) => section.list);
  const expanded = open && searchable;
  const fullscreen = variant === "fullscreen";
  const bar = variant === "bar";
  const showVeil = bar && expanded;

  // Ctrl+K / Cmd+K : la recherche, d'où que l'on soit. Seulement le champ
  // visible (celui de l'en-tête est masqué sur mobile).
  useEffect(() => {
    if (variant === "fullscreen") return;
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const input = inputRef.current;
      if (!input || input.offsetParent === null) return;
      event.preventDefault();
      input.focus();
      input.select();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [variant]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  function reset() {
    setOpen(false);
    setActiveIndex(-1);
    setValue("");
  }

  function choose(option: Option) {
    reset();
    onNavigate?.();
    if ("href" in option) router.push(option.href);
    else {
      // La fenêtre qui s'ouvre (rendez-vous) prend le focus : le champ le lâche.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      option.run();
    }
  }

  function submitFreeText() {
    const trimmed = value.trim();
    reset();
    onNavigate?.();
    router.push(trimmed ? `/dashboard/clients?q=${encodeURIComponent(trimmed)}` : "/dashboard/clients");
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      if (options.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => (index + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      if (options.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => (index <= 0 ? options.length - 1 : index - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (expanded && activeIndex >= 0 && options[activeIndex]) choose(options[activeIndex]);
      else submitFreeText();
    } else if (event.key === "Escape") {
      if (expanded) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        setActiveIndex(-1);
      }
    }
  }

  // Position de chaque suggestion dans la liste entière (flèches, aria-activedescendant).
  let offset = 0;
  const renderedGroups = sections.map((section) => {
    const start = offset;
    offset += section.list.length;
    if (section.list.length === 0) return null;
    const labelId = `${listboxId}-group-${start}`;
    return (
      <div key={section.label} role="group" aria-labelledby={labelId}>
        <p id={labelId} role="presentation" className="px-4 pb-1 pt-2.5 text-xs font-semibold text-animeo-muted">{section.label}</p>
        {section.list.map((option, rank) => {
          const position = start + rank;
          return (
            <SuggestionRow
              key={`${section.label}-${option.key}`}
              id={`${listboxId}-option-${position}`}
              option={option}
              active={position === activeIndex}
              showEnterHint={!fullscreen}
              onHover={() => setActiveIndex(position)}
              onChoose={() => choose(option)}
            />
          );
        })}
      </div>
    );
  });

  return (
    <div
      ref={containerRef}
      role="search"
      data-search-open={showVeil || undefined}
      className={fullscreen ? "flex min-h-0 flex-1 flex-col" : "relative"}
      onBlur={(event) => {
        if (!containerRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-animeo-muted" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={bar ? "Rechercher un client, un animal, un rendez-vous ou une action" : "Rechercher un client, un animal"}
          aria-expanded={expanded}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined}
          aria-keyshortcuts={fullscreen ? undefined : "Control+K Meta+K"}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          value={value}
          onChange={(event) => {
            // Rempli sans que personne ne soit dans le champ : c'est le
            // gestionnaire de mots de passe du navigateur, pas une recherche.
            if (document.activeElement !== event.currentTarget) return;
            setValue(event.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => {
            setOpen(true);
            loadDirectory().catch(() => {});
          }}
          onKeyDown={onKeyDown}
          placeholder={bar ? "Rechercher un client, un animal, un rendez-vous ou une action…" : "Rechercher un client, un animal…"}
          className={fullscreen
            ? "h-12 w-full rounded-2xl border border-animeo-border bg-white pl-11 pr-4 text-base font-semibold text-animeo-dark outline-none placeholder:text-animeo-subtle focus:border-animeo"
            : bar
              ? "h-[46px] w-full rounded-xl border-0 bg-animeo-surface-alt pl-11 pr-4 text-sm text-animeo-dark outline-none transition placeholder:text-animeo-muted focus:bg-animeo-surface focus:ring-2 focus:ring-animeo"
              : "h-11 w-64 rounded-lg border border-animeo-border bg-white pl-11 pr-4 text-sm text-animeo-dark outline-none transition-[width,border-color] placeholder:text-animeo-subtle focus:w-80 focus:border-animeo xl:w-80"}
        />
      </div>

      {/* Le nombre de suggestions, annoncé sans déplacer le focus. */}
      <p role="status" className="sr-only">
        {expanded ? (options.length > 0 ? `${options.length} suggestion${options.length > 1 ? "s" : ""}` : "Aucun résultat") : ""}
      </p>

      {/* Toute la fenêtre s'assombrit autour de la barre du haut, qui passe
          au-dessus quand la recherche est ouverte (z-56), pour que les
          résultats ressortent ; un clic dessus referme la recherche. */}
      {showVeil
        ? createPortal(<div aria-hidden="true" data-testid="search-veil" className="anim-veil fixed inset-0 z-[55] bg-animeo-veil/45" />, document.body)
        : null}

      <div
        hidden={!expanded || options.length === 0}
        className={fullscreen
          ? "anim-fold mt-3 min-h-0 overflow-y-auto rounded-2xl border border-animeo-border bg-white py-1.5"
          : bar
            ? "anim-pop absolute inset-x-0 z-50 mt-2 overflow-hidden rounded-2xl border border-animeo-border bg-animeo-surface shadow-menu"
            : "anim-pop absolute right-0 z-50 mt-2 max-h-[70vh] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-animeo-border bg-white py-1.5 shadow-menu"}
      >
        <div id={listboxId} role="listbox" aria-label="Suggestions" className={bar ? "max-h-[min(70vh,560px)] overflow-y-auto py-1.5" : undefined}>
          {renderedGroups}
        </div>
        {bar ? (
          <p aria-hidden="true" className="flex gap-5 border-t border-animeo-border-soft bg-animeo-surface-alt px-4 py-2.5 text-xs text-animeo-muted">
            <span><kbd className="font-sans font-semibold text-animeo-text">↑ ↓</kbd> naviguer</span>
            <span><kbd className="font-sans font-semibold text-animeo-text">Entrée</kbd> ouvrir</span>
            <span><kbd className="font-sans font-semibold text-animeo-text">Échap</kbd> fermer</span>
          </p>
        ) : null}
      </div>
      {expanded && options.length === 0 ? (
        <p aria-hidden="true" className={fullscreen ? "mt-4 px-1 text-sm text-animeo-muted" : (bar ? "anim-pop absolute inset-x-0 z-50 mt-2 rounded-2xl border border-animeo-border bg-animeo-surface px-4 py-3 text-sm text-animeo-muted shadow-menu" : "anim-pop absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-animeo-border bg-white px-4 py-3 text-sm text-animeo-muted shadow-menu")}>
          Rien ne correspond. Entrée : chercher dans la liste des clients.
        </p>
      ) : null}
    </div>
  );
}

function SuggestionRow({ id, option, active, showEnterHint, onHover, onChoose }: { id: string; option: Option; active: boolean; showEnterHint: boolean; onHover: () => void; onChoose: () => void }) {
  const { icon } = option;
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      aria-label={[option.label, option.detail].filter(Boolean).join(" · ")}
      tabIndex={-1}
      // mousedown : choisir sans que le champ perde d'abord le focus (ce qui
      // refermerait la liste avant le clic).
      onMouseDown={(event) => event.preventDefault()}
      onClick={onChoose}
      onMouseEnter={onHover}
      className={`mx-1.5 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${active ? "bg-animeo-soft" : "hover:bg-animeo-bg"}`}
    >
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-animeo-surface-alt text-animeo-muted">
        {icon.kind === "species" ? <SpeciesGlyph species={icon.species} className="h-4 w-4" /> : <icon.Icon className="h-4 w-4" strokeWidth={1.75} />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold text-animeo-dark">{option.title}</span>
        {option.detail ? <span className="truncate text-xs text-animeo-muted">{option.detail}</span> : null}
      </span>
      {showEnterHint && active ? <span aria-hidden="true" className="shrink-0 text-xs text-animeo-muted">Entrée ↵</span> : null}
    </div>
  );
}

/**
 * Sur mobile, une loupe dans le bandeau ouvre la même recherche en plein
 * écran. Échap ou « Fermer » la referment et rendent le focus à la loupe.
 */
export function MobileSearchButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }
  useBackToClose(close, open);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    const unlock = lockPageScroll();
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      unlock();
    };
  }, [open]);

  return (
    <>
      <button ref={buttonRef} type="button" onClick={() => setOpen(true)} aria-label="Rechercher un client, un animal" aria-haspopup="dialog" className={className}>
        <Search aria-hidden="true" className="h-5 w-5" />
      </button>
      {open
        ? createPortal(
          <div role="dialog" aria-modal="true" aria-label="Rechercher un client, un animal" className="anim-dialog fixed inset-0 z-[90] flex flex-col bg-animeo-bg p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-base font-black text-animeo-dark">Rechercher</p>
              <Button type="button" variant="secondary" onClick={close} icon={<X aria-hidden="true" className="h-4 w-4" />}>Fermer</Button>
            </div>
            <HeaderSearch variant="fullscreen" autoFocus onNavigate={() => setOpen(false)} />
          </div>,
          document.body,
        )
        : null}
    </>
  );
}
