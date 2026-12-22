"use client";

import { lockPageScroll } from "@/lib/scroll-lock";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarCheck, Check, ChevronDown, Clock, ExternalLink, Eye, EyeOff, GripVertical, LayoutList, ListChecks, Lock, MapPin, Maximize2, Monitor, Palette, PanelTop, PawPrint, Rocket, RotateCcw, SlidersHorizontal, Smartphone, UserRound, type LucideIcon } from "lucide-react";
import { PublicPagePreview, type PreviewDevice } from "@/components/settings/public-page-preview";
import { IconTile } from "@/components/settings/settings-blocks";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { OverlayPortal } from "@/components/ui/overlay-portal";
import {
  DEFAULT_PUBLIC_PAGE,
  DEFAULT_PUBLIC_THEME,
  THEME_PRESETS,
  contrastRatio,
  presetColors,
  sectionDefinition,
  themePreset,
  type ButtonShape,
  type PublicPageConfig,
  type PublicPageFont,
  type PublicSection,
  type PublicSectionId,
  type SectionTone,
} from "@/data/public-page";
import { discardPublicPageDraftAction, publishPublicPageAction, savePublicPageDraftAction, type PublicPageState } from "@/lib/public-page-actions";
import { notify } from "@/lib/notify";
import type { PublicProfessional } from "@/data/public-booking";
import type { ProfileSettings } from "@/data/settings";
import { withFlags } from "@/lib/public-page-flags";
import { bioReplacesTagline, publicVisibility, type VisibilityTarget } from "@/lib/public-visibility";

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

/** Où mène un bouton de l'éditeur : un réglage d'une autre rubrique. */
export type EditorTarget = VisibilityTarget | "public";

const devices: Array<{ id: PreviewDevice; label: string; icon: LucideIcon }> = [
  { id: "desktop", label: "Ordinateur", icon: Monitor },
  { id: "mobile", label: "Téléphone", icon: Smartphone },
];

/** Brouillon en cours, ou page que voient les clients en ce moment. */
type PreviewSource = "draft" | "online";
const sources: Array<{ id: PreviewSource; label: string }> = [
  { id: "draft", label: "Brouillon" },
  { id: "online", label: "En ligne" },
];

const sectionIcons: Partial<Record<PublicSectionId, LucideIcon>> = { about: UserRound, address: MapPin, hours: Clock, practical: ListChecks };

const TARGET_LABELS: Record<EditorTarget, string> = {
  public: "Ouvrir Présentation et lien",
  cabinet: "Ouvrir Mon cabinet",
  availability: "Ouvrir Disponibilités",
  dashboard: "Ouvrir le tableau de bord",
  "booking-page": "",
};

/** Pourquoi une section affichée ne montre rien aux clients, et où le régler. */
type SectionNote = { reason: string; target?: EditorTarget };

const tones: Array<{ id: SectionTone; label: string }> = [
  { id: "surface", label: "Carte" },
  { id: "soft", label: "Teinté" },
  { id: "transparent", label: "Sans fond" },
];

const fonts: Array<{ id: PublicPageFont; label: string }> = [
  { id: "inter", label: "Inter (par défaut)" },
  { id: "system", label: "Système" },
  { id: "serif", label: "Serif" },
];

const shapes: Array<{ id: ButtonShape; label: string }> = [
  { id: "rounded", label: "Arrondis" },
  { id: "pill", label: "Très arrondis" },
  { id: "square", label: "Droits" },
];

/** Délai d'enregistrement automatique du brouillon après la dernière retouche. */
const AUTOSAVE_MS = 900;

const inputClassName = "h-11 w-full rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-sm text-animeo-dark outline-none focus:border-animeo";

function Segmented<T extends string>({ label, options, value, onChange, hideLabel = false }: { label: string; options: Array<{ id: T; label: string; icon?: LucideIcon }>; value: T; onChange: (value: T) => void; hideLabel?: boolean }) {
  return (
    <div className="py-2">
      {hideLabel ? null : <p className="mb-2 text-sm font-semibold text-animeo-dark">{label}</p>}
      <div className="inline-flex flex-wrap gap-1 rounded-lg bg-animeo-bg p-1" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition sm:min-h-10 handheld:min-h-11 ${value === option.id ? "bg-animeo-surface text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"}`}
          >
            {option.icon ? <option.icon aria-hidden="true" className="h-4 w-4" /> : null}
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function ColorControl({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-sm text-animeo-dark">{label}</span>
      <span className="flex items-center gap-2">
        <code className="text-xs uppercase text-animeo-muted">{value}</code>
        <input type="color" value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} className="h-9 w-11 cursor-pointer rounded-md border border-animeo-border bg-transparent handheld:h-11" />
      </span>
    </label>
  );
}

/**
 * Les neuf thèmes prêts à l'emploi : trois pastilles (principale, teinte,
 * soleil) et le nom. Le choix d'un thème remplace les couleurs réglables.
 */
function ThemePicker({ value, onChange }: { value: PublicPageConfig["theme"]["preset"]; onChange: (id: (typeof THEME_PRESETS)[number]["id"]) => void }) {
  return (
    <div className="pb-3">
      <p className="mb-2 text-sm font-semibold text-animeo-dark" id="editor-theme-title">Thème</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-2" role="group" aria-labelledby="editor-theme-title">
        {THEME_PRESETS.map((preset) => {
          const selected = value === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(preset.id)}
              className={`flex min-h-11 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition ${selected ? "border-animeo bg-animeo-soft text-animeo-dark" : "border-animeo-border text-animeo-dark hover:border-animeo"}`}
            >
              <span className="flex shrink-0 -space-x-1" aria-hidden="true">
                {[preset.primary, preset.tint, preset.accent].map((color, index) => (
                  <span key={index} className="h-4 w-4 rounded-full border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.08)]" style={{ background: color }} />
                ))}
              </span>
              <span className="min-w-0 flex-1 truncate">{preset.name}</span>
              {selected ? <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CheckRow({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-start gap-2.5 py-1.5 text-sm text-animeo-dark">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--theme-primary)]" />
      <span>
        {label}
        <span className="mt-0.5 block text-xs text-animeo-muted">{hint}</span>
      </span>
    </label>
  );
}

/** Un panneau de l'éditeur : icône, titre et une ligne d'explication. */
function EditorPanel({ id, icon, title, description, children }: { id: string; icon: LucideIcon; title: string; description: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-animeo-border bg-animeo-surface p-4" aria-labelledby={id}>
      <div className="flex items-start gap-3">
        <IconTile icon={icon} size="sm" />
        <div className="min-w-0">
          <h2 id={id} className="text-sm font-semibold text-animeo-dark">{title}</h2>
          <p className="mt-0.5 text-xs text-animeo-muted">{description}</p>
        </div>
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Réglages facultatifs, repliés tant qu'on n'en a pas besoin. */
function FoldedPanel({ icon, title, description, open, onOpenChange, children }: { icon: LucideIcon; title: string; description: string; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return (
    <details open={open} onToggle={(event) => onOpenChange(event.currentTarget.open)} className="group rounded-xl border border-animeo-border bg-animeo-surface">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-xl p-4 [&::-webkit-details-marker]:hidden">
        <IconTile icon={icon} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-animeo-dark">{title}</span>
          <span className="mt-0.5 block text-xs text-animeo-muted">{description}</span>
        </span>
        <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted transition group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="border-t border-animeo-border px-4 pb-4 pt-3">{children}</div>
    </details>
  );
}

function OpenLink({ target, onOpen }: { target: EditorTarget; onOpen: (target: EditorTarget) => void }) {
  return (
    <button type="button" onClick={() => onOpen(target)} className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-animeo underline underline-offset-2">
      {TARGET_LABELS[target]}<ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
    </button>
  );
}

function subscribeToWidth(onChange: () => void) {
  const query = window.matchMedia("(min-width: 768px)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Section fixe : toujours affichée, toujours à sa place. */
function FixedRow({ icon: Icon, label, hint, children }: { icon: LucideIcon; label: string; hint: string; children?: ReactNode }) {
  return (
    <li className="rounded-lg border border-animeo-border bg-animeo-bg/60 px-3 py-2.5" data-testid="fixed-section">
      <p className="flex items-center gap-2 text-sm font-semibold text-animeo-dark">
        <Icon aria-hidden="true" className="h-4 w-4 text-animeo" />
        {label}
        <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-animeo-muted"><Lock aria-hidden="true" className="h-3 w-3" />Fixe</span>
      </p>
      <p className="mt-0.5 text-xs text-animeo-muted">{hint}</p>
      {children}
    </li>
  );
}

/**
 * Une section d'informations : glissée par sa poignée, affichée ou masquée
 * d'un geste, réglée en la dépliant. Les réglages sont dans la ligne, pas
 * dans une colonne à part : on voit ce qu'on règle.
 */
function SectionRow({ section, note, expanded, onOpen, onToggleExpand, onChange }: { section: PublicSection; note?: SectionNote; expanded: boolean; onOpen: (target: EditorTarget) => void; onToggleExpand: () => void; onChange: (change: Partial<PublicSection>) => void }) {
  const definition = sectionDefinition(section.id);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: section.id });
  if (!definition) return null;
  const name = section.title?.trim() || definition.label;
  const Icon = sectionIcons[section.id];
  const empty = section.visible ? note : undefined;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`rounded-lg border border-animeo-border bg-animeo-surface ${isDragging ? "relative z-10 shadow-lg" : ""}`}
      data-testid={`section-${section.id}`}
    >
      <div className="flex items-center gap-1 p-1">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Déplacer : ${name}`}
          className="flex h-11 w-9 shrink-0 cursor-grab handheld:w-11 touch-none items-center justify-center rounded-md text-animeo-muted hover:bg-animeo-bg active:cursor-grabbing"
        >
          <GripVertical aria-hidden="true" className="h-4 w-4" />
        </button>
        <button type="button" onClick={onToggleExpand} aria-expanded={expanded} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left hover:bg-animeo-bg">
          {Icon ? <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${section.visible ? "text-animeo" : "text-animeo-muted"}`} /> : null}
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-sm font-semibold ${section.visible ? "text-animeo-dark" : "text-animeo-muted line-through"}`}>{name}</span>
            {section.visible ? null : <span className="block text-xs text-animeo-muted">Masquée sur la page</span>}
          </span>
          <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-animeo-muted transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} />
        </button>
        <button
          type="button"
          onClick={() => onChange({ visible: !section.visible })}
          aria-label={`${section.visible ? "Masquer" : "Afficher"} : ${name}`}
          title={section.visible ? "Masquer cette section" : "Afficher cette section"}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-animeo-muted hover:bg-animeo-bg hover:text-animeo-dark"
        >
          {section.visible ? <Eye aria-hidden="true" className="h-4 w-4" /> : <EyeOff aria-hidden="true" className="h-4 w-4" />}
        </button>
      </div>
      {empty ? (
        <div className="mx-2 mb-2 rounded-md bg-animeo-warning-soft px-2.5 py-2 text-xs text-animeo-dark">
          <p className="flex gap-2"><AlertTriangle aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0 text-animeo-warning" /><span>Rien ne s’affiche : {empty.reason}</span></p>
          {empty.target ? <OpenLink target={empty.target} onOpen={onOpen} /> : null}
        </div>
      ) : null}
      {expanded ? (
        <div className="anim-fold border-t border-animeo-border px-3 pb-3 pt-2">
          <p className="text-xs text-animeo-muted">{definition.description}</p>
          <label className="mt-2 block">
            <span className="mb-1.5 block text-sm font-semibold text-animeo-dark">Titre affiché</span>
            <input value={section.title ?? ""} onChange={(event) => onChange({ title: event.target.value })} placeholder={definition.label} maxLength={60} className={inputClassName} />
          </label>
          <Segmented label="Fond de la carte" options={tones} value={section.tone} onChange={(tone) => onChange({ tone })} />
        </div>
      ) : null}
    </li>
  );
}

function timeLabel(date: Date): string {
  return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Éditeur de la page publique de réservation (A25).
 *
 * Grand écran : les réglages à gauche, le vrai aperçu à droite, qui suit
 * chaque retouche. Téléphone et tablette : « Modifier » ou « Aperçu », l'aperçu
 * en plein écran, sans le menu du logiciel par-dessus.
 *
 * Le brouillon s'enregistre tout seul ; « Publier la mise en page » reste un geste à part,
 * le seul qui change ce que voient les clients.
 *
 * Volontairement un éditeur encadré, pas une toile libre : sections typées,
 * couleurs, forme des coins. Aucune position absolue, aucun HTML libre — la
 * page reste responsive et le parcours de réservation intact.
 */
export function PublicPageEditor({ initialState, professional: saved, profile, onStateChange, onOpen }: {
  initialState: PublicPageState;
  professional: PublicProfessional;
  /** Fiche enregistrée : pour dire pourquoi une section reste vide. */
  profile: ProfileSettings;
  /** Garde brouillon et version publiée quand on change de rubrique. */
  onStateChange: (state: PublicPageState) => void;
  onOpen: (target: EditorTarget) => void;
}) {
  const [state, setLocalState] = useState(initialState);
  function setState(next: PublicPageState) {
    setLocalState(next);
    onStateChange(next);
  }
  // Une adresse masquée ne quitte pas le serveur : sans la fiche, la
  // réafficher dans le brouillon ne montrait rien dans l'aperçu.
  const professional = { ...saved, cabinetAddress: profile.address, cabinetPostalCode: profile.postalCode };
  const [config, setConfig] = useState<PublicPageConfig>(initialState.draft);
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [source, setSource] = useState<PreviewSource>("draft");
  const [view, setView] = useState<"edit" | "preview">("edit");
  const wide = useSyncExternalStore(subscribeToWidth, () => window.matchMedia("(min-width: 768px)").matches, () => false);
  const [advancedOpen, setAdvancedOpen] = useState(initialState.draft.theme.preset === "custom");
  const [effectsOpen, setEffectsOpen] = useState(initialState.draft.theme.pawTrail || initialState.draft.theme.pawCursor);
  const [expandedId, setExpandedId] = useState<PublicSectionId | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  // editCount : chaque retouche ; generation : chaque publication, abandon
  // ou remise d'origine. Un enregistrement en vol dont la réponse arrive
  // après l'un ou l'autre n'écrase rien.
  const editCount = useRef(0);
  const generation = useRef(0);
  const configRef = useRef(config);
  useEffect(() => { configRef.current = config; }, [config]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const infoSections = config.sections.filter((section) => section.id !== "header" && section.id !== "services");
  const busy = saveState === "saving";
  const unpublished = state.hasUnpublishedChanges || saveState === "dirty" || saveState === "error";

  function edit(next: (current: PublicPageConfig) => PublicPageConfig) {
    setConfig(next);
    editCount.current += 1;
    setSaveState("dirty");
  }

  function updateSection(id: PublicSectionId, change: Partial<PublicSection>) {
    edit((current) => ({ ...current, sections: current.sections.map((section) => (section.id === id ? { ...section, ...change } : section)) }));
  }

  function updateTheme(change: Partial<PublicPageConfig["theme"]>) {
    edit((current) => ({ ...current, theme: { ...current.theme, ...change } }));
  }

  /** Une couleur retouchée à la main : le thème devient personnalisé. */
  function updateColors(change: Partial<PublicPageConfig["theme"]>) {
    updateTheme({ ...change, preset: "custom" });
  }

  function chooseTheme(id: (typeof THEME_PRESETS)[number]["id"]) {
    const preset = themePreset(id);
    if (preset) updateTheme(presetColors(preset));
  }

  // Sous 4,5:1, le texte blanc des boutons devient difficile à lire. On prévient sans bloquer.
  const lowContrast = contrastRatio(config.theme.primaryColor, "#ffffff") < 4.5;

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    edit((current) => {
      const from = current.sections.findIndex((section) => section.id === active.id);
      const to = current.sections.findIndex((section) => section.id === over.id);
      if (from === -1 || to === -1) return current;
      return { ...current, sections: arrayMove(current.sections, from, to) };
    });
  }

  async function saveDraft() {
    const edits = editCount.current;
    const gen = generation.current;
    setSaveState("saving");
    const result = await savePublicPageDraftAction(configRef.current);
    if (gen !== generation.current) return;
    if (edits !== editCount.current) { setSaveState("dirty"); return; }
    if (!result.ok) { setSaveState("error"); return; }
    setState(result.state);
    setSavedAt(new Date());
    setSaveState("saved");
  }

  // Enregistrement automatique du brouillon, peu après la dernière retouche.
  useEffect(() => {
    if (saveState !== "dirty") return;
    const timer = window.setTimeout(() => { void saveDraft(); }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
    // saveDraft lit l'état par des refs : seules la retouche et l'état comptent.
  }, [config, saveState]);

  // Changer de rubrique avant l'enregistrement automatique : la dernière
  // retouche partait avec l'écran. Elle est gardée, puis enregistrée.
  const pendingRef = useRef(false);
  const stateRef = useRef(state);
  const onStateChangeRef = useRef(onStateChange);
  useEffect(() => {
    pendingRef.current = saveState === "dirty" || saveState === "error";
    stateRef.current = state;
    onStateChangeRef.current = onStateChange;
  });
  useEffect(() => () => {
    if (!pendingRef.current) return;
    pendingRef.current = false;
    onStateChangeRef.current({ ...stateRef.current, draft: configRef.current, hasUnpublishedChanges: true });
    void savePublicPageDraftAction(configRef.current).then((result) => {
      if (!result.ok) notify.error("Le brouillon de votre page n’a pas pu être enregistré. Rouvrez « Mise en page » pour réessayer.");
    });
  }, []);

  // Quitter la page avec une retouche pas encore enregistrée : le navigateur prévient.
  useEffect(() => {
    if (saveState !== "dirty" && saveState !== "saving" && saveState !== "error") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  async function publish() {
    generation.current += 1;
    setSaveState("saving");
    const result = await publishPublicPageAction(configRef.current);
    if (!result.ok) { setSaveState("error"); notify.error("La page n’a pas pu être publiée. Réessayez."); return; }
    setState(result.state);
    setConfig(result.state.draft);
    setSavedAt(new Date());
    setSaveState("saved");
    notify.success("Mise en page publiée : vos clients voient la nouvelle version.");
  }

  /**
   * Retour à la présentation d'origine, dans le brouillon seulement : les
   * clients ne voient rien avant la publication habituelle.
   */
  function resetDraft() {
    setConfirmingReset(false);
    edit(() => DEFAULT_PUBLIC_PAGE);
    setSource("draft");
    setAdvancedOpen(false);
    setEffectsOpen(false);
    notify.success("Présentation d’origine remise dans le brouillon. Publiez pour la montrer à vos clients.");
  }

  async function discard() {
    setConfirmingDiscard(false);
    generation.current += 1;
    setSaveState("saving");
    const result = await discardPublicPageDraftAction();
    if (!result.ok) { setSaveState("error"); return; }
    setState(result.state);
    setConfig(result.state.draft);
    setSaveState("idle");
    notify.success("Brouillon abandonné : l’éditeur reprend la version en ligne.");
  }

  // Aperçu plein écran (téléphone, tablette) : le fond ne défile pas, Échap revient.
  useEffect(() => {
    if (view !== "preview") return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setView("edit"); };
    window.addEventListener("keydown", onKey);
    const unlock = lockPageScroll();
    return () => { window.removeEventListener("keydown", onKey); unlock(); };
  }, [view]);

  // Ce que voient les clients en ce moment : la version publiée, sinon la
  // présentation d'origine avec l'adresse et les horaires tels que réglés.
  const online = state.published ?? withFlags(DEFAULT_PUBLIC_PAGE, { showAddressPublicly: profile.showAddressPublicly, showHoursPublicly: profile.showHoursPublicly });
  const shownConfig = source === "online" ? online : config;

  // Une section affichée peut rester vide : on le dit sur sa ligne, avec le
  // réglage en cause. L'œil de la section remplace ici les anciens réglages.
  const seen = publicVisibility({ ...profile, showAddressPublicly: true, showHoursPublicly: true }, {
    page: { sections: config.sections.map((section) => ({ ...section, visible: true })) },
    cabinetAvailable: professional.cabinetAvailable,
    homeAvailable: professional.homeAvailable,
    hasOpeningHours: professional.openingHours.length > 0,
  });
  const notes: Partial<Record<PublicSectionId, SectionNote>> = {};
  if (seen.address.state !== "visible") notes.address = seen.address;
  if (seen.hours.state !== "visible") notes.hours = seen.hours;
  if (seen.bio.state !== "visible") notes.about = { reason: "vous n’avez pas encore écrit de présentation.", target: "public" };
  else if (bioReplacesTagline(profile)) notes.about = { reason: "votre présentation est courte et vous n’avez pas d’accroche. Elle est donc affichée sous votre nom.", target: "public" };
  if (![seen.payments, seen.website, seen.area].some((item) => item.state === "visible") && !professional.registrationNumber?.trim()) {
    notes.practical = { reason: "ni paiement, ni site, ni secteur à montrer.", target: "public" };
  }

  const statusText = saveState === "saving"
    ? "Enregistrement…"
    : saveState === "dirty"
      ? "Modification en cours…"
      : saveState === "error"
        ? "Brouillon non enregistré."
        : state.hasUnpublishedChanges
          ? `Brouillon enregistré${savedAt ? ` à ${timeLabel(savedAt)}` : ""} · pas encore publié`
          : state.publishedAt
            ? `En ligne · publiée le ${new Date(state.publishedAt).toLocaleDateString("fr-FR")}`
            : "Pas encore publiée : vos clients voient la présentation d’origine.";

  const status = (
    <p className={`text-xs ${saveState === "error" ? "font-semibold text-animeo-danger" : "text-animeo-muted"}`} role="status" aria-live="polite" data-testid="editor-status">
      {statusText}
      {saveState === "error" ? <button type="button" onClick={() => void saveDraft()} className="ml-2 font-semibold underline underline-offset-2">Réessayer</button> : null}
    </p>
  );

  const publishButton = (
    <Button onClick={() => void publish()} disabled={busy || !unpublished} icon={<Rocket aria-hidden="true" className="h-4 w-4" />}>Publier la mise en page</Button>
  );

  return (
    <div className="space-y-4">
      {/* Barre de l'éditeur : où en est le brouillon, et le seul geste qui
          change la page des clients. */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-animeo-border bg-animeo-surface px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-animeo-dark">Page de réservation</p>
          {status}
          <p className="mt-0.5 text-xs text-animeo-muted">Vos retouches restent en brouillon. Vos clients les voient après « Publier la mise en page ».</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/reserver/${professional.slug}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-animeo-dark hover:bg-animeo-bg">
            <ExternalLink aria-hidden="true" className="h-4 w-4" />
            Voir la page en ligne
          </a>
          {publishButton}
        </div>
      </div>

      {/* Téléphone et tablette : modifier, ou voir en plein écran. */}
      <div className="xl:hidden">
        <Segmented hideLabel label="Affichage de l’éditeur" options={[{ id: "edit", label: "Modifier", icon: SlidersHorizontal }, { id: "preview", label: "Aperçu", icon: Eye }]} value={view} onChange={setView} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] xl:items-start">
        <div className="space-y-4">
          <EditorPanel id="editor-sections-title" icon={LayoutList} title="Sections de la page" description="Glissez pour changer l’ordre, l’œil affiche ou masque.">
            <ul className="space-y-2">
              <FixedRow icon={PanelTop} label="En-tête" hint="Toujours en haut : photo ou logo, nom, métier, phrase d’accroche.">
                <OpenLink target="public" onOpen={onOpen} />
              </FixedRow>
              <FixedRow icon={CalendarCheck} label="Consultations et demande" hint="Toujours visible sous l’en-tête : le parcours de réservation, suivi de « Comment ça se passe » en trois étapes." />
            </ul>
            <p className="mb-2 mt-4 text-xs text-animeo-muted"><span className="font-semibold text-animeo-dark">Vos informations.</span> Adresse, horaires et infos pratiques sont dans une carte à côté du parcours (en dessous sur téléphone), « À propos » plus bas en pleine largeur.</p>
            <DndContext id="public-page-sections" sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={infoSections.map((section) => section.id)} strategy={verticalListSortingStrategy}>
                <ul className="space-y-2">
                  {infoSections.map((section) => (
                    <SectionRow
                      key={section.id}
                      section={section}
                      note={notes[section.id]}
                      onOpen={onOpen}
                      expanded={expandedId === section.id}
                      onToggleExpand={() => setExpandedId((current) => (current === section.id ? null : section.id))}
                      onChange={(change) => updateSection(section.id, change)}
                    />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          </EditorPanel>

          <EditorPanel id="editor-style-title" icon={Palette} title="Style général" description="Un thème choisit toutes les couleurs de la page d’un coup.">
            <ThemePicker value={config.theme.preset} onChange={chooseTheme} />
            {config.theme.preset === "custom" ? <p className="text-xs text-animeo-muted">Couleurs personnalisées. Choisir un thème les remplace.</p> : null}
          </EditorPanel>

          <FoldedPanel icon={SlidersHorizontal} title="Personnaliser les couleurs, la police et les coins" description="Facultatif, pour aller plus loin qu’un thème." open={advancedOpen} onOpenChange={setAdvancedOpen}>
            <p className="text-sm font-semibold text-animeo-dark">Couleurs détaillées</p>
            <ColorControl label="Couleur principale" value={config.theme.primaryColor} onChange={(primaryColor) => updateColors({ primaryColor })} />
            <ColorControl label="Couleur d’accent" value={config.theme.accentColor} onChange={(accentColor) => updateColors({ accentColor })} />
            <ColorControl label="Arrière-plan" value={config.theme.backgroundColor} onChange={(backgroundColor) => updateColors({ backgroundColor })} />
            <ColorControl label="Cartes" value={config.theme.surfaceColor} onChange={(surfaceColor) => updateColors({ surfaceColor })} />
            <ColorControl label="Texte" value={config.theme.textColor} onChange={(textColor) => updateColors({ textColor })} />
            {lowContrast ? (
              <p className="mt-1 flex gap-2 rounded-md bg-animeo-warning-soft px-2.5 py-2 text-xs leading-5 text-animeo-dark" role="status">
                <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Couleur principale trop claire : le texte blanc des boutons sera difficile à lire. Choisissez une couleur plus foncée.
              </p>
            ) : null}
            {config.theme.preset !== DEFAULT_PUBLIC_THEME.preset ? (
              <div className="mt-2">
                <Button variant="secondary" onClick={() => chooseTheme("1002-pattes")} icon={<RotateCcw aria-hidden="true" className="h-4 w-4" />}>Revenir aux couleurs 1002 Pattes</Button>
                <p className="mt-1.5 text-xs text-animeo-muted">Les couleurs seulement : la police, les coins et les sections ne changent pas.</p>
              </div>
            ) : null}
            <div className="mt-3 border-t border-animeo-border pt-2">
              <Segmented label="Police" options={fonts} value={config.theme.font} onChange={(font) => updateTheme({ font })} />
              <Segmented label="Coins des cartes" options={shapes} value={config.theme.buttonShape} onChange={(buttonShape) => updateTheme({ buttonShape })} />
            </div>
          </FoldedPanel>

          <FoldedPanel icon={PawPrint} title="Effets visuels" description="Facultatif : des pattes qui suivent la souris." open={effectsOpen} onOpenChange={setEffectsOpen}>
            <p className="mb-1 text-xs text-animeo-muted">À la souris seulement : rien ne change sur écran tactile.</p>
            <CheckRow label="Traînée de pattes" hint="Des traces suivent la souris. La flèche habituelle reste." checked={config.theme.pawTrail} onChange={(pawTrail) => updateTheme({ pawTrail })} />
            <CheckRow label="Remplacer le curseur" hint="La flèche devient une patte, qui se referme quand on attrape quelque chose." checked={config.theme.pawCursor} onChange={(pawCursor) => updateTheme({ pawCursor })} />
            {config.theme.pawTrail || config.theme.pawCursor ? (
              <div className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-sm text-animeo-dark">Couleur des pattes</span>
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateTheme({ pawColor: "" })}
                    aria-pressed={config.theme.pawColor === ""}
                    className={`min-h-11 rounded-md border px-2 text-xs font-semibold ${config.theme.pawColor === "" ? "border-animeo bg-animeo-soft text-animeo-dark" : "border-animeo-border text-animeo-muted"}`}
                  >
                    Celle de la page
                  </button>
                  <input type="color" value={config.theme.pawColor || config.theme.primaryColor} onChange={(event) => updateTheme({ pawColor: event.target.value })} aria-label="Couleur des pattes" className="h-11 w-11 cursor-pointer rounded-md border border-animeo-border bg-transparent" />
                </span>
              </div>
            ) : null}
          </FoldedPanel>

          <section className="flex flex-wrap gap-2 px-1" aria-label="Revenir en arrière">
            <Button variant="secondary" onClick={() => setConfirmingDiscard(true)} disabled={busy || !state.hasUnpublishedChanges || !state.publishedAt} icon={<RotateCcw aria-hidden="true" className="h-4 w-4" />}>Revenir à la version en ligne</Button>
            <Button variant="secondary" onClick={() => setConfirmingReset(true)} disabled={busy} icon={<RotateCcw aria-hidden="true" className="h-4 w-4" />}>Remettre la présentation d’origine</Button>
          </section>
        </div>

        {/* Grand écran : l'aperçu reste à droite, à portée d'œil pendant les réglages. */}
        <section className="hidden min-w-0 xl:sticky xl:top-[var(--content-top)] xl:block" aria-label="Aperçu de la page">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3">
            <div>
              <p className="text-sm font-semibold text-animeo-dark">Aperçu du premier écran</p>
              <p className="text-xs text-animeo-muted">{source === "draft" ? "Votre brouillon, avant publication." : "Ce que voient vos clients en ce moment."}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented hideLabel label="Version montrée" options={sources} value={source} onChange={setSource} />
              <Segmented hideLabel label="Format d’aperçu" options={devices} value={device} onChange={setDevice} />
              <Button variant="secondary" onClick={() => setView("preview")} icon={<Maximize2 aria-hidden="true" className="h-4 w-4" />}>Agrandir l’aperçu</Button>
            </div>
          </div>
          <PublicPagePreview config={shownConfig} professional={professional} device={device} />
          <p className="mt-2 text-xs text-animeo-muted">Les mêmes composants que la vraie page, à la première étape. Les étapes suivantes (date, coordonnées) prennent les mêmes couleurs.</p>
        </section>
      </div>

      {/* Aperçu en grand, par-dessus le menu du logiciel et les onglets du
          bas, pour juger la page telle quelle. */}
      {view === "preview" ? (
        <OverlayPortal>
        <div role="dialog" aria-modal="true" aria-label={source === "draft" ? "Aperçu du brouillon" : "Aperçu de la page en ligne"} className="anim-dialog fixed inset-0 z-[80] flex flex-col bg-animeo-bg" data-testid="editor-fullscreen-preview">
          <div className="flex flex-wrap items-center gap-x-2 border-b border-animeo-border bg-animeo-surface px-2 py-1.5">
            <button type="button" onClick={() => setView("edit")} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-animeo-dark hover:bg-animeo-bg" autoFocus>
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Modifier
            </button>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Segmented hideLabel label="Version montrée" options={sources} value={source} onChange={setSource} />
              {wide ? <Segmented hideLabel label="Format d’aperçu" options={devices} value={device} onChange={setDevice} /> : null}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <PublicPagePreview config={shownConfig} professional={professional} device={wide ? device : "mobile"} fit="full" />
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-animeo-border bg-animeo-surface px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
            <div className="min-w-0">{status}</div>
            {publishButton}
          </div>
        </div>
        </OverlayPortal>
      ) : null}

      {confirmingDiscard ? (
        <ConfirmModal
          title="Abandonner le brouillon ?"
          message="Les retouches pas encore publiées seront effacées, et l’éditeur reprendra la version que voient vos clients."
          confirmLabel="Abandonner le brouillon"
          onConfirm={() => void discard()}
          onClose={() => setConfirmingDiscard(false)}
        />
      ) : null}
      {confirmingReset ? (
        <ConfirmModal
          title="Remettre la présentation d’origine ?"
          message="Dans votre brouillon, tout revient au départ : thème et couleurs, police, coins, effets, ordre, titres et visibilité des sections. Vos clients ne verront ce changement qu’après « Publier la mise en page »."
          confirmLabel="Remettre dans le brouillon"
          onConfirm={resetDraft}
          onClose={() => setConfirmingReset(false)}
        />
      ) : null}
    </div>
  );
}
