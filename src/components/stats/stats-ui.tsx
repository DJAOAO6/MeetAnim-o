"use client";

import { useState, type ReactNode } from "react";

/**
 * Milliers séparés à la main plutôt que par toLocaleString : ces composants
 * sont aussi rendus côté serveur, et l'espace choisie par Node peut différer
 * de celle du navigateur (erreur d'hydratation constatée sur cette page).
 */
export function formatNumber(value: number): string {
  return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
}
export const formatEuros = (value: number) => `${formatNumber(value)}\u00a0€`;

/** Les teintes des graphiques : la couleur du thème, sa version claire, et le tracé de ce qui est à venir. */
const LIGHT = "color-mix(in srgb, var(--theme-primary) 42%, var(--theme-surface))";
const MIDDLE = "color-mix(in srgb, var(--theme-primary) 70%, var(--theme-surface))";
const FULL = "var(--theme-primary)";
export const chartColors = { full: FULL, light: LIGHT, home: "var(--theme-home)" };
const comingClassName = "border-[1.5px] border-dashed border-animeo";

/** Bloc blanc sans trait, comme ceux de l'agenda. */
export function StatBlock({ title, description, action, className = "", children }: { title: string; description?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-[10px] bg-animeo-surface p-5 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold leading-snug text-animeo-dark">{title}</h2>
          {description ? <p className="mt-0.5 text-[13px] leading-normal text-animeo-muted">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function KeyFigures({ items }: { items: Array<{ label: string; value: string; detail: string }> }) {
  return (
    <dl className={`grid grid-cols-2 gap-5 rounded-[10px] bg-animeo-surface p-5 ${items.length === 3 ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-[13px] text-animeo-muted">{item.label}</dt>
          <dd className="mt-0.5 text-2xl font-semibold leading-tight tabular-nums text-animeo-dark md:text-[28px]">{item.value}</dd>
          <dd className="mt-0.5 text-[12.5px] leading-snug text-animeo-muted">{item.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({ children = "Aucune donnée sur cette période." }: { children?: ReactNode }) {
  return <p className="rounded-lg bg-animeo-bg p-5 text-center text-sm text-animeo-muted">{children}</p>;
}

/** Une ligne et sa barre : même dessin pour les prestations, les secteurs, les communes et les animaux. */
export function BarRow({ label, value, detail, share, color = FULL }: { label: string; value: string; detail?: string; share: number; color?: string }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3 text-sm text-animeo-dark">
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
        <span className="shrink-0 font-semibold tabular-nums">{value}</span>
      </div>
      {detail ? <p className="mt-0.5 text-[12.5px] text-animeo-muted">{detail}</p> : null}
      <Bar share={share} color={color} className="mt-[7px]" />
    </div>
  );
}

export function Bar({ share, color = FULL, className = "" }: { share: number; color?: string; className?: string }) {
  return (
    <div aria-hidden="true" className={`h-2 overflow-hidden rounded-full bg-animeo-soft ${className}`}>
      <div className="h-full rounded-full" style={{ width: `${share > 0 ? Math.max(2, share * 100) : 0}%`, backgroundColor: color }} />
    </div>
  );
}

export function LegendKey({ color, coming = false, children }: { color?: string; coming?: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={`h-[11px] w-[11px] shrink-0 rounded-[3px] ${coming ? comingClassName : ""}`} style={{ backgroundColor: color }} />
      {children}
    </span>
  );
}

export function Legend({ children }: { children: ReactNode }) {
  return <div className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-animeo-muted">{children}</div>;
}

export type ChartColumn = {
  id: string;
  label: string;
  /** Trois ou quatre lettres pour le téléphone. */
  shortLabel: string;
  /** Lu par les lecteurs d'écran, et montré sous le titre au survol ou à l'appui. */
  detail: string;
  /** De bas en haut. */
  parts: Array<{ value: number; tone: "full" | "light" | "coming" }>;
  /** Chiffre écrit au-dessus de la colonne. */
  top?: string;
  current: boolean;
};

/**
 * Colonnes sur douze mois. Chaque colonne est un bouton : le détail se lit au
 * survol, au clavier comme au doigt. Rien ne défile de côté.
 */
export function MonthColumns({ label, columns, max, formatTick, onDetail }: { label: string; columns: ChartColumn[]; max: number; formatTick: (value: number) => string; onDetail: (detail: string | null) => void }) {
  return (
    <div role="group" aria-label={label} onMouseLeave={() => onDetail(null)}>
      <div className="relative h-48 md:h-60">
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 top-6">
          {[1, 0.5].map((ratio) => (
            <div key={ratio} className="absolute inset-x-0 border-t border-animeo-border" style={{ bottom: `${ratio * 100}%` }}>
              <span className={`absolute bottom-0.5 left-0 text-[11.5px] tabular-nums text-animeo-muted ${ratio < 1 ? "max-md:hidden" : ""}`}>{formatTick(max * ratio)}</span>
            </div>
          ))}
        </div>
        <div className="absolute inset-0 flex gap-1 border-b border-animeo-border-strong md:left-14 md:gap-2.5">
          {columns.map((column, position) => (
            <button
              key={column.id}
              type="button"
              aria-label={column.detail}
              onMouseEnter={() => onDetail(column.detail)}
              onFocus={() => onDetail(column.detail)}
              onBlur={() => onDetail(null)}
              onClick={() => onDetail(column.detail)}
              className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-t pt-6 outline-none focus-visible:ring-2 focus-visible:ring-animeo"
            >
              <span className="flex h-full w-full max-w-[38px] flex-col-reverse gap-0.5">
                {column.parts.map((part, index) => part.value > 0 ? (
                  <span
                    key={index}
                    className={`relative block shrink-0 transition-[filter] group-hover:brightness-95 ${column.parts.slice(index + 1).some((next) => next.value > 0) ? "" : "rounded-t"} ${part.tone === "coming" ? comingClassName : ""}`}
                    style={{ height: `${(part.value / max) * 100}%`, minHeight: 3, backgroundColor: part.tone === "coming" ? undefined : part.tone === "full" ? FULL : LIGHT }}
                  >
                    {column.top && !column.parts.slice(index + 1).some((next) => next.value > 0) ? <span className={`absolute bottom-full mb-1 whitespace-nowrap ${position === columns.length - 1 ? "right-0 lg:right-1/2 lg:translate-x-1/2" : "left-1/2 -translate-x-1/2"} text-xs font-semibold tabular-nums text-animeo-dark`}>{column.top}</span> : null}
                  </span>
                ) : null)}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="mt-2 flex gap-1 md:ml-14 md:gap-2.5">
        {columns.map((column) => (
          <span key={column.id} className={`min-w-0 flex-1 text-center text-[10.5px] md:text-[12.5px] ${column.current ? "font-semibold text-animeo-dark" : "text-animeo-muted"}`}>
            <span className="md:hidden">{column.shortLabel}</span>
            <span className="max-md:hidden">{column.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

const DAY_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

/** Le ou les jours les plus chargés, dans une phrase ; rien quand aucun jour ne se détache. */
export function busiestDays({ days, counts }: { days: number[]; counts: number[][] }): string | null {
  const totals = counts.map((row) => row.reduce((sum, value) => sum + value, 0));
  const most = Math.max(0, ...totals);
  const names = days.filter((_, index) => most > 0 && totals[index] === most).map((day) => DAY_NAMES[day]);
  if (names.length === 1) return `${names[0]} est votre jour le plus chargé`;
  return names.length === 2 ? `${names[0]} et ${names[1].toLowerCase()} sont vos jours les plus chargés` : null;
}

/** Jours en lignes, heures de début en colonnes ; plus la case est foncée, plus il y a de consultations. */
export function ScheduleGrid({ days, hours, counts }: { days: number[]; hours: number[]; counts: number[][] }) {
  const most = Math.max(1, ...counts.flat());
  const steps = Math.min(3, most);
  const levelOf = (value: number) => (value === 0 ? 0 : Math.ceil((value / most) * steps));
  const colors = steps === 1 ? [FULL] : steps === 2 ? [LIGHT, FULL] : [LIGHT, MIDDLE, FULL];
  const legend = colors.map((color, index) => {
    const from = Math.floor((index * most) / steps) + 1;
    const to = Math.floor(((index + 1) * most) / steps);
    return { color, text: from === to ? String(to) : `${from} à ${to}` };
  });
  return (
    <>
      <div className="overflow-hidden">
        <table className="w-full table-fixed border-separate border-spacing-[3px] text-[12.5px] text-animeo-muted">
          <caption className="sr-only">Consultations par jour et par heure de début</caption>
          <colgroup><col className="w-9" />{hours.map((hour) => <col key={hour} />)}<col className="w-7" /></colgroup>
          <tbody>
            {days.map((day, row) => (
              <tr key={day}>
                <th scope="row" className="text-left font-normal"><span aria-hidden="true">{DAY_NAMES[day].slice(0, 3)}.</span><span className="sr-only">{DAY_NAMES[day]}</span></th>
                {hours.map((hour, column) => {
                  const value = counts[row][column];
                  return (
                    <td key={hour} title={`${DAY_NAMES[day]}, ${hour} h : ${value} consultation${value > 1 ? "s" : ""}`} className="h-6 rounded bg-animeo-soft p-0" style={value > 0 ? { backgroundColor: colors[levelOf(value) - 1] } : undefined}>
                      <span className="sr-only">{value}</span>
                    </td>
                  );
                })}
                <td className="text-right font-semibold tabular-nums text-animeo-dark"><span className="sr-only">Total : </span>{counts[row].reduce((sum, value) => sum + value, 0)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td />
              {hours.map((hour, index) => <th key={hour} scope="col" className={`p-0 text-center text-[11.5px] font-normal ${index % 2 ? "max-md:text-transparent" : ""}`}>{hour}</th>)}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <Legend>
        <span>Consultations :</span>
        <LegendKey color="var(--theme-soft)">0</LegendKey>
        {legend.map((item) => <LegendKey key={item.text} color={item.color}>{item.text}</LegendKey>)}
      </Legend>
    </>
  );
}

/** Le détail de la colonne survolée ; rien tant qu'on n'en touche aucune. */
export function useColumnDetail() {
  return useState<string | null>(null);
}

export function SimpleBarChart({ items, formatter = (value) => `${value} %`, maxValue }: { items: ReadonlyArray<{ label: string; value: number; color?: string }>; formatter?: (value: number) => string; maxValue?: number }) {
  const maximum = maxValue ?? Math.max(...items.map((item) => item.value), 1);
  return (
    <div className="space-y-4">
      {items.map((item) => (
        <div key={item.label}>
          <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
            <span className="font-bold text-animeo-dark">{item.label}</span>
            <span className="font-extrabold tabular-nums text-animeo-dark">{formatter(item.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-animeo-bg">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (item.value / maximum) * 100)}%`, backgroundColor: item.color ?? "var(--theme-primary)" }} />
          </div>
        </div>
      ))}
    </div>
  );
}
