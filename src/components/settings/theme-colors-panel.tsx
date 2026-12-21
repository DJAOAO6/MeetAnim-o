"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Field, inputClassName } from "@/components/settings/settings-fields";
import { InfoNote, IconTile, SaveBar } from "@/components/settings/settings-blocks";
import { fontChoices, type DashboardDisplayOptions, type DashboardThemeMode, type DisplayDensity, type FontChoice, type ThemePalette } from "@/data/dashboard-theme";
import { Check, ChevronRight, MonitorSmartphone, Moon, Palette, PanelLeft, PawPrint, SlidersHorizontal, Sun, SunMoon, type LucideIcon } from "lucide-react";

export type ThemeDraft = {
  mode: DashboardThemeMode;
  palette: ThemePalette;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  displayOptions: DashboardDisplayOptions;
};

type ThemePreset = { id: string; label: string; description: string; palette: ThemePalette; primary: string; secondary: string; accent: string };

const themePresets: ThemePreset[] = [
  { id: "1002pattes", label: "1002 Pattes", description: "Terre cuite sur gris ardoise : net, et la couleur du logo ressort.", palette: "1002pattes", primary: "#A9531C", secondary: "#3E4A56", accent: "#E7A64A" },
  { id: "teal", label: "Émeraude", description: "L’ancien thème vert-bleu, frais et professionnel.", palette: "classic", primary: "#2F7A6E", secondary: "#2F7A6E", accent: "#F4B860" },
  { id: "ocean", label: "Bleu Océan", description: "Un bleu confiant et apaisant.", palette: "classic", primary: "#3B82F6", secondary: "#1E3A5F", accent: "#F59E0B" },
  { id: "plum", label: "Violet Prune", description: "Une touche élégante et originale.", palette: "classic", primary: "#8B5CF6", secondary: "#5B3A99", accent: "#EC4899" },
];

const primarySwatches = ["#A9531C", "#2F7A6E", "#3B82F6", "#8B5CF6", "#EC4899", "#F59E0B"];
const secondarySwatches = ["#3E4A56","#7FD1C3", "#2F7A6E", "#7FB3F5", "#B79EF0", "#C4CCCF"];
const accentSwatches = ["#E7A64A", "#F4B860", "#E4574C", "#4FAF9F", "#5B8DEF", "#9AA6AA"];

const styleOptions: Array<{ mode: DashboardThemeMode; label: string; icon: LucideIcon }> = [
  { mode: "light", label: "Clair", icon: Sun },
  { mode: "dark", label: "Sombre", icon: Moon },
  { mode: "auto", label: "Automatique", icon: SunMoon },
];

const densityOptions: Array<{ value: DisplayDensity; label: string }> = [
  { value: "compact", label: "Compacte" },
  { value: "normal", label: "Normale" },
  { value: "comfortable", label: "Confortable" },
];

type ThemeColorsPanelProps = {
  draft: ThemeDraft;
  onChange: (draft: ThemeDraft) => void;
  saving?: boolean;
  canEdit?: boolean;
  /** Le brouillon diffère du thème enregistré. */
  dirty?: boolean;
  onCancel?: () => void;
  onSave: () => void;
};

/**
 * Apparence (lot 5, A24) : quatre groupes courts — Couleurs, Affichage,
 * Navigation, Effets — au lieu d'une longue liste, et une barre
 * d'enregistrement toujours à portée, comme dans « Mon cabinet ».
 */
export function ThemeColorsPanel({ draft, onChange, saving = false, canEdit = true, dirty = false, onCancel, onSave }: ThemeColorsPanelProps) {
  function updateDisplayOptions(patch: Partial<DashboardDisplayOptions>) {
    onChange({ ...draft, displayOptions: { ...draft.displayOptions, ...patch } });
  }
  const options = draft.displayOptions;
  const suitLeTheme = options.pawColor === "";

  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-4 disabled:opacity-60">
      {!canEdit ? (
        <div role="status" className="rounded-2xl border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm font-bold text-animeo-warning">
          Vous n’avez pas la permission de modifier les paramètres publics. Contactez un administrateur.
        </div>
      ) : null}

      <InfoNote icon={MonitorSmartphone}>Ces réglages changent votre logiciel, sur cet appareil seulement. Votre page de réservation se règle dans « Mise en page ».</InfoNote>

      <Group title="Couleurs" icon={Palette}>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="group" aria-label="Thèmes prédéfinis">
          {themePresets.map((preset) => {
            const active = draft.palette === preset.palette
              && draft.primaryColor.toUpperCase() === preset.primary.toUpperCase()
              && draft.secondaryColor.toUpperCase() === preset.secondary.toUpperCase()
              && draft.accentColor.toUpperCase() === preset.accent.toUpperCase();
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange({ ...draft, palette: preset.palette, primaryColor: preset.primary, secondaryColor: preset.secondary, accentColor: preset.accent })}
                aria-pressed={active}
                title={preset.description}
                className={`relative rounded-lg border p-2.5 text-left text-sm transition ${active ? "border-animeo bg-animeo-soft font-semibold text-animeo-dark" : "border-animeo-border bg-animeo-surface text-animeo-dark hover:border-animeo-border-strong"}`}
              >
                <span className="mb-2 flex h-5 overflow-hidden rounded">
                  <span className="flex-1" style={{ backgroundColor: preset.primary }} />
                  <span className="flex-1" style={{ backgroundColor: preset.secondary }} />
                  <span className="flex-1" style={{ backgroundColor: preset.accent }} />
                </span>
                <span className="flex items-center justify-between gap-2">
                  {preset.label}
                  {active ? <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo" strokeWidth={2.5} /> : null}
                </span>
              </button>
            );
          })}
        </div>
        <details className="group mt-3">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-animeo-dark [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden="true" className="h-4 w-4 text-animeo-muted transition group-open:rotate-90" />
            Affiner les couleurs
            <span className="flex gap-1" aria-hidden="true">
              {[draft.primaryColor, draft.secondaryColor, draft.accentColor].map((color, index) => <span key={index} className="h-3.5 w-3.5 rounded-full border border-animeo-border" style={{ backgroundColor: color }} />)}
            </span>
          </summary>
          <div className="mt-3 grid gap-5 sm:grid-cols-2">
            <SwatchField label="Couleur principale" description="Boutons, liens et éléments actifs." swatches={primarySwatches} value={draft.primaryColor} onChange={(value) => onChange({ ...draft, primaryColor: value })} allowCustom />
            <SwatchField label="Couleur secondaire" description="Éléments secondaires." swatches={secondarySwatches} value={draft.secondaryColor} onChange={(value) => onChange({ ...draft, secondaryColor: value })} />
            <SwatchField label="Couleur d’accent" description="Badges et notifications." swatches={accentSwatches} value={draft.accentColor} onChange={(value) => onChange({ ...draft, accentColor: value })} />
          </div>
        </details>
      </Group>

      <Group title="Affichage" icon={SlidersHorizontal}>
        <Line label="Mode">
          <SegmentedChoice label="Mode" options={styleOptions.map((option) => ({ value: option.mode, label: option.label, icon: option.icon }))} value={draft.mode} onChange={(mode) => onChange({ ...draft, mode })} />
        </Line>
        <Line label="Taille des éléments" hint="Plus compacte, l’écran en montre davantage. Au doigt, les boutons gardent leur taille.">
          <SegmentedChoice label="Taille des éléments" options={densityOptions} value={options.density} onChange={(density) => updateDisplayOptions({ density })} />
        </Line>
        <Line label="Police d’écriture" htmlFor="appearance-font">
          <span className="w-44"><select id="appearance-font" value={options.fontFamily} onChange={(event) => updateDisplayOptions({ fontFamily: event.target.value as FontChoice })} className={inputClassName}>
            {fontChoices.map((font) => <option key={font} value={font}>{font}</option>)}
          </select></span>
        </Line>
        <SwitchLine label="Coins arrondis des cartes" checked={options.roundedCards} onChange={(roundedCards) => updateDisplayOptions({ roundedCards })} />
        <SwitchLine label="Animations douces" hint="Coupées si votre appareil demande moins de mouvement." checked={options.smoothAnimations} onChange={(smoothAnimations) => updateDisplayOptions({ smoothAnimations })} />
      </Group>

      <Group title="Navigation" icon={PanelLeft}>
        <p className="text-sm text-animeo-text">
          Menu ouvert ou réduit aux icônes, ouverture au survol ou au clic, blocs de l’accueil : tout se règle dans <Link href="/dashboard/parametres?tab=navigation" className="font-medium text-animeo underline underline-offset-2">Menu et accueil</Link>.
        </p>
      </Group>

      <Group title="Effets" icon={PawPrint}>
        <SwitchLine label="Traînée de pattes derrière la souris" checked={options.pawTrail} onChange={(pawTrail) => updateDisplayOptions({ pawTrail })} />
        <SwitchLine label="Remplacer le curseur par une patte" hint="Le curseur de saisie reste visible dans les champs." checked={options.pawCursor} onChange={(pawCursor) => updateDisplayOptions({ pawCursor })} />
        <Line label="Couleur des pattes">
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updateDisplayOptions({ pawColor: "" })}
              aria-pressed={suitLeTheme}
              className={`min-h-11 rounded-lg border px-3 text-sm transition ${suitLeTheme ? "border-animeo bg-animeo-soft font-medium text-animeo-dark" : "border-animeo-border text-animeo-muted"}`}
            >
              Celle du thème
            </button>
            <input
              type="color"
              // Champ jamais vide : « suivre le thème » s'affiche avec la
              // couleur qu'il donnerait, pour qu'on voie ce qu'on remplace.
              value={options.pawColor || draft.primaryColor}
              onChange={(event) => updateDisplayOptions({ pawColor: event.target.value })}
              aria-label="Couleur des pattes"
              className="h-11 w-12 cursor-pointer rounded-lg border border-animeo-border bg-transparent"
            />
          </span>
        </Line>
        <p className="mt-2 text-xs text-animeo-muted">À la souris seulement, jamais sur écran tactile.</p>
      </Group>

      <SaveBar dirty={dirty} saving={saving} type="button" label="Enregistrer l’apparence du logiciel" hint="Appliquée aussitôt, sur cet appareil." onCancel={() => onCancel?.()} onSave={onSave} />
    </fieldset>
  );
}

function Group({ title, icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  const id = useId();
  return (
    <Card className="p-5" role="region" aria-labelledby={id}>
      <div className="mb-4 flex items-center gap-3"><IconTile icon={icon} /><h2 id={id} className="text-base font-semibold text-animeo-dark">{title}</h2></div>
      {children}
    </Card>
  );
}

/** Une ligne de réglage : libellé à gauche, contrôle à droite. */
function Line({ label, htmlFor, hint, inline = false, children }: { label: string; htmlFor?: string; hint?: string; /** Un interrupteur reste à droite, même avec une longue précision. */ inline?: boolean; children: ReactNode }) {
  return (
    <div className={`flex ${inline ? "" : "flex-wrap"} items-center justify-between gap-x-4 gap-y-2 border-t border-animeo-border-soft py-2 first-of-type:border-t-0`}>
      <div className="min-w-0">
        {htmlFor ? <label htmlFor={htmlFor} className="text-sm text-animeo-dark">{label}</label> : <p className="text-sm text-animeo-dark">{label}</p>}
        {hint ? <p className="text-xs text-animeo-muted">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

function SwitchLine({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <Line inline label={label} hint={hint}>
      <Switch checked={checked} onChange={onChange} label={label} />
    </Line>
  );
}

function SegmentedChoice<T extends string>({ label, options, value, onChange }: { label: string; options: Array<{ value: T; label: string; icon?: LucideIcon }>; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-lg bg-animeo-surface-alt p-0.5">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm transition sm:min-h-9 ${active ? "bg-animeo-surface font-semibold text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"}`}
          >
            {option.icon ? <option.icon aria-hidden="true" className="h-4 w-4" /> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function SwatchField({ label, description, swatches, value, onChange, allowCustom = false }: {
  label: string;
  description: string;
  swatches: string[];
  value: string;
  onChange: (value: string) => void;
  allowCustom?: boolean;
}) {
  return (
    <Field label={label} hint={description}>
      <div className="flex flex-wrap items-center gap-3">
        {swatches.map((swatch) => (
          <button
            key={swatch}
            type="button"
            onClick={() => onChange(swatch)}
            aria-label={`Choisir la couleur ${swatch}`}
            aria-pressed={value.toUpperCase() === swatch.toUpperCase()}
            className="flex h-11 w-11 items-center justify-center rounded-full shadow-sm transition hover:scale-105"
            style={{ backgroundColor: swatch }}
          >
            {value.toUpperCase() === swatch.toUpperCase() ? <Check aria-hidden="true" className="h-4 w-4 text-white" strokeWidth={3} /> : null}
          </button>
        ))}
        {allowCustom ? (
          <>
            <input type="color" value={value} onChange={(event) => onChange(event.target.value)} aria-label="Couleur personnalisée" className="h-10 w-12 cursor-pointer rounded-lg border-0 bg-transparent" />
            <input value={value.toUpperCase()} onChange={(event) => onChange(event.target.value)} className={`${inputClassName} w-32`} aria-label="Code de la couleur" />
          </>
        ) : null}
      </div>
    </Field>
  );
}
