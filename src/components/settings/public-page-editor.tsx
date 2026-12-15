"use client";

import { lockPageScroll } from "@/lib/scroll-lock";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, ArrowLeft, Check, ChevronDown, ExternalLink, Eye, EyeOff, GripVertical, Lock } from "lucide-react";
import { PublicPagePreview, type PreviewDevice } from "@/components/settings/public-page-preview";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { OverlayPortal } from "@/components/ui/overlay-portal";
import {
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
import { discardPublicPageDraftAction, publishPublicPageAction, resetPublicPageAction, savePublicPageDraftAction, type PublicPageState } from "@/lib/public-page-actions";
import { notify } from "@/lib/notify";
import type { PublicProfessional } from "@/data/public-booking";

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

const devices: Array<{ id: PreviewDevice; label: string }> = [
  { id: "desktop", label: "Ordinateur" },
  { id: "mobile", label: "Téléphone" },
];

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

function Segmented<T extends string>({ label, options, value, onChange, hideLabel = false }: { label: string; options: Array<{ id: T; label: string }>; value: T; onChange: (value: T) => void; hideLabel?: boolean }) {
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
            className={`min-h-11 rounded-md px-3 text-xs font-semibold transition sm:min-h-10 ${value === option.id ? "bg-animeo-surface text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"}`}
          >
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
        <input type="color" value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} className="h-9 w-11 cursor-pointer rounded-md border border-animeo-border bg-transparent" />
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
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-labelledby="editor-theme-title">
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

/** Section fixe : toujours affichée, toujours à sa place. */
function FixedRow({ label, hint, children }: { label: string; hint: string; children?: React.ReactNode }) {
  return (
    <li className="rounded-lg border border-animeo-border bg-animeo-bg/60 px-3 py-2.5" data-testid="fixed-section">
      <p className="flex items-center gap-2 text-sm font-semibold text-animeo-dark">
        <Lock aria-hidden="true" className="h-3.5 w-3.5 text-animeo-muted" />
        {label}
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
function SectionRow({ section, expanded, onToggleExpand, onChange }: { section: PublicSection; expanded: boolean; onToggleExpand: () => void; onChange: (change: Partial<PublicSection>) => void }) {
  const definition = sectionDefinition(section.id);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: section.id });
  if (!definition) return null;
  const name = section.title?.trim() || definition.label;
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
          className="flex h-11 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-animeo-muted hover:bg-animeo-bg active:cursor-grabbing"
        >
          <GripVertical aria-hidden="true" className="h-4 w-4" />
        </button>
        <button type="button" onClick={onToggleExpand} aria-expanded={expanded} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left hover:bg-animeo-bg">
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
      {expanded ? (
        <div className="border-t border-animeo-border px-3 pb-3 pt-2">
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
 * Le brouillon s'enregistre tout seul ; « Publier » reste un geste à part,
 * le seul qui change ce que voient les clients.
 *
 * Volontairement un éditeur encadré, pas une toile libre : sections typées,
 * couleurs, forme des coins. Aucune position absolue, aucun HTML libre — la
 * page reste responsive et le parcours de réservation intact.
 */
export function PublicPageEditor({ initialState, professional }: { initialState: PublicPageState; professional: PublicProfessional }) {
  const [state, setState] = useState(initialState);
  const [config, setConfig] = useState<PublicPageConfig>(initialState.draft);
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [view, setView] = useState<"edit" | "preview">("edit");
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
    notify.success("Page publiée : vos clients voient la nouvelle version.");
  }

  /**
   * Retour à la présentation d'origine. Confirmé parce que c'est la seule
   * action de cet écran qui efface à la fois le brouillon et la version en
   * ligne : elle change immédiatement ce que voient les clients.
   */
  async function resetToOriginal() {
    setConfirmingReset(false);
    generation.current += 1;
    setSaveState("saving");
    const result = await resetPublicPageAction();
    if (!result.ok) { setSaveState("error"); notify.error(result.error); return; }
    setState(result.state);
    setConfig(result.state.draft);
    setSaveState("idle");
    notify.success("Page de réservation rétablie dans sa présentation d’origine.");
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
    <Button onClick={() => void publish()} disabled={busy || !unpublished}>Publier</Button>
  );

  return (
    <div className="space-y-4">
      {/* Barre de l'éditeur : où en est le brouillon, et le seul geste qui
          change la page des clients. */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-animeo-border bg-animeo-surface px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-animeo-dark">Page de réservation</p>
          {status}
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
        <Segmented hideLabel label="Affichage de l’éditeur" options={[{ id: "edit", label: "Modifier" }, { id: "preview", label: "Aperçu" }]} value={view} onChange={setView} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] xl:items-start">
        <div className="space-y-4">
          <section className="rounded-xl border border-animeo-border bg-animeo-surface p-4" aria-labelledby="editor-sections-title">
            <h2 id="editor-sections-title" className="text-sm font-semibold text-animeo-dark">Sections de la page</h2>
            <p className="mt-0.5 text-xs text-animeo-muted">Glissez pour changer l’ordre. L’aperçu suit chaque réglage.</p>
            <ul className="mt-3 space-y-2">
              <FixedRow label="En-tête" hint="Toujours en haut : photo ou logo, nom, métier, phrase d’accroche.">
                <Link href="/dashboard/parametres?tab=public" className="mt-1.5 inline-flex min-h-9 items-center text-xs font-semibold text-animeo underline underline-offset-2">
                  Modifier ces informations
                </Link>
              </FixedRow>
              <FixedRow label="Consultations et demande" hint="Toujours visible sous l’en-tête : le parcours de réservation, suivi de « Comment ça se passe » en trois étapes." />
            </ul>
            <p className="mb-2 mt-4 text-xs font-semibold text-animeo-muted">Informations : adresse, horaires et infos pratiques dans une carte à côté du parcours (en dessous sur téléphone) ; « À propos » en pleine largeur, plus bas</p>
            <DndContext id="public-page-sections" sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={infoSections.map((section) => section.id)} strategy={verticalListSortingStrategy}>
                <ul className="space-y-2">
                  {infoSections.map((section) => (
                    <SectionRow
                      key={section.id}
                      section={section}
                      expanded={expandedId === section.id}
                      onToggleExpand={() => setExpandedId((current) => (current === section.id ? null : section.id))}
                      onChange={(change) => updateSection(section.id, change)}
                    />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          </section>

          <section className="rounded-xl border border-animeo-border bg-animeo-surface p-4" aria-labelledby="editor-style-title">
            <h2 id="editor-style-title" className="text-sm font-semibold text-animeo-dark">Couleurs et style</h2>
            <div className="mt-2 divide-y divide-animeo-border">
              <div className="pb-2">
                <ThemePicker value={config.theme.preset} onChange={chooseTheme} />
                {/* Couleurs à la main : repliées tant qu'un thème du catalogue est choisi.
                    La clé rouvre le panneau quand on passe en personnalisé. */}
                <details key={config.theme.preset === "custom" ? "custom" : "preset"} open={config.theme.preset === "custom"} className="group rounded-lg border border-animeo-border">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold text-animeo-dark [&::-webkit-details-marker]:hidden">
                    Personnaliser les couleurs
                    <ChevronDown aria-hidden="true" className="h-4 w-4 text-animeo-muted transition group-open:rotate-180" />
                  </summary>
                  <div className="border-t border-animeo-border px-3 pb-2 pt-1">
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
                      <button type="button" onClick={() => chooseTheme("1002-pattes")} className="mt-1 min-h-11 text-xs font-semibold text-animeo-dark underline underline-offset-2">
                        Revenir aux couleurs 1002 Pattes
                      </button>
                    ) : null}
                  </div>
                </details>
              </div>
              <div className="py-2">
                <Segmented label="Police" options={fonts} value={config.theme.font} onChange={(font) => updateTheme({ font })} />
                <Segmented label="Coins des cartes" options={shapes} value={config.theme.buttonShape} onChange={(buttonShape) => updateTheme({ buttonShape })} />
              </div>
              <div className="py-2">
                <p className="text-sm font-semibold text-animeo-dark">Effet patte</p>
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
                        className={`min-h-9 rounded-md border px-2 text-xs font-semibold ${config.theme.pawColor === "" ? "border-animeo bg-animeo-soft text-animeo-dark" : "border-animeo-border text-animeo-muted"}`}
                      >
                        Celle de la page
                      </button>
                      <input type="color" value={config.theme.pawColor || config.theme.primaryColor} onChange={(event) => updateTheme({ pawColor: event.target.value })} aria-label="Couleur des pattes" className="h-9 w-11 cursor-pointer rounded-md border border-animeo-border bg-transparent" />
                    </span>
                  </div>
                ) : null}
              </div>
              <div className="pt-3">
                <Button variant="secondary" onClick={() => updateTheme({ ...DEFAULT_PUBLIC_THEME, pawTrail: config.theme.pawTrail, pawCursor: config.theme.pawCursor, pawColor: config.theme.pawColor })}>
                  Revenir aux couleurs 1002 Pattes
                </Button>
              </div>
            </div>
          </section>

          <section className="flex flex-wrap gap-2 px-1" aria-label="Autres actions">
            <Button variant="ghost" onClick={() => setConfirmingDiscard(true)} disabled={busy || !state.hasUnpublishedChanges || !state.publishedAt}>Revenir à la version en ligne</Button>
            <Button variant="ghost" onClick={() => setConfirmingReset(true)} disabled={busy}>Tout remettre d’origine</Button>
          </section>
        </div>

        {/* Grand écran : l'aperçu reste à droite, à portée d'œil pendant les réglages. */}
        <section className="hidden min-w-0 xl:sticky xl:top-[var(--content-top)] xl:block" aria-label="Aperçu du brouillon">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-animeo-dark">Aperçu du brouillon</p>
            <Segmented hideLabel label="Format d’aperçu" options={devices} value={device} onChange={setDevice} />
          </div>
          <PublicPagePreview config={config} professional={professional} device={device} />
          <p className="mt-2 text-xs text-animeo-muted">Les mêmes composants que la vraie page : ce que vous voyez est ce que vos clients verront après « Publier ».</p>
        </section>
      </div>

      {/* Téléphone et tablette : aperçu plein écran, par-dessus le menu du
          logiciel et les onglets du bas, pour juger la page telle quelle. */}
      {view === "preview" ? (
        <OverlayPortal>
        <div role="dialog" aria-modal="true" aria-label="Aperçu du brouillon" className="fixed inset-0 z-[80] flex flex-col bg-animeo-bg xl:hidden" data-testid="editor-fullscreen-preview">
          <div className="flex items-center gap-2 border-b border-animeo-border bg-animeo-surface px-2 py-1.5">
            <button type="button" onClick={() => setView("edit")} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-animeo-dark hover:bg-animeo-bg" autoFocus>
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Modifier
            </button>
            <p className="ml-auto truncate pr-2 text-xs text-animeo-muted">Aperçu du brouillon</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <PublicPagePreview config={config} professional={professional} device="mobile" fit="full" />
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
          title="Remettre la page d’origine ?"
          message="Vos couleurs, l’ordre des sections et les sections masquées seront effacés, et vos clients retrouveront immédiatement la présentation d’origine. Vous pourrez toujours repersonnaliser ensuite."
          confirmLabel="Tout remettre d’origine"
          onConfirm={() => void resetToOriginal()}
          onClose={() => setConfirmingReset(false)}
        />
      ) : null}
    </div>
  );
}
