"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { auditActionLabels, auditCategory, auditCategoryLabels, auditTone, type AuditCategory, type AuditLogEntry } from "@/data/admin";

const PAGE = 50;
const periods = [
  { value: "1", label: "Aujourd’hui" },
  { value: "7", label: "7 jours" },
  { value: "30", label: "30 jours" },
  { value: "all", label: "Tout" },
] as const;
type Period = (typeof periods)[number]["value"];

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const toneClassName = { danger: "bg-animeo-error", warning: "bg-animeo-warning", neutral: "bg-animeo-subtle" } as const;
const selectClassName = "h-10 w-full rounded-md handheld:h-11 border border-animeo-border-strong bg-animeo-surface px-2.5 text-sm text-animeo-dark outline-none focus:border-animeo";

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabel(date: Date, now: Date): string {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((today.getTime() - day.getTime()) / (24 * 60 * 60 * 1000));
  if (diff === 0) return "Aujourd’hui";
  if (diff === 1) return "Hier";
  const label = dayFormat.format(date);
  return label.charAt(0).toLocaleUpperCase("fr-FR") + label.slice(1);
}

/**
 * Journal d'audit (refonte A30, maquette validée le 2026-12-08) : filtré par
 * compte, type d'événement et période, regroupé par jour ; chaque ligne dit
 * l'heure, qui, l'action et un détail lisible. Une ligne par événement plutôt
 * qu'un tableau : elle tient sur téléphone sans défilement de côté.
 *
 * Les dates dépendent du fuseau du navigateur : affichées après l'hydratation.
 */
export function AuditLogTab({ entries }: { entries: AuditLogEntry[] }) {
  const mounted = useHasMounted();
  const [account, setAccount] = useState("all");
  const [category, setCategory] = useState<AuditCategory | "all">("all");
  const [period, setPeriod] = useState<Period>("7");
  const [shown, setShown] = useState(PAGE);

  const accounts = useMemo(() => [...new Set(entries.map((entry) => entry.userLabel))].sort((a, b) => a.localeCompare(b, "fr")), [entries]);

  const filtered = useMemo(() => {
    if (!mounted) return [];
    const since = period === "all" ? null : (() => {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - (Number(period) - 1));
      return start.getTime();
    })();
    return entries.filter((entry) => (account === "all" || entry.userLabel === account)
      && (category === "all" || auditCategory(entry.action) === category)
      && (since === null || new Date(entry.createdAt).getTime() >= since));
  }, [entries, account, category, period, mounted]);

  const groups = useMemo(() => {
    const now = new Date();
    const result: Array<{ key: string; label: string; items: AuditLogEntry[] }> = [];
    for (const entry of filtered.slice(0, shown)) {
      const date = new Date(entry.createdAt);
      const key = dayKey(date);
      const last = result[result.length - 1];
      if (last?.key === key) last.items.push(entry);
      else result.push({ key, label: dayLabel(date, now), items: [entry] });
    }
    return result;
  }, [filtered, shown]);

  function resetPaging<T>(setter: (value: T) => void) {
    return (value: T) => { setter(value); setShown(PAGE); };
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="px-5 pt-4 sm:px-6">
        <h2 className="text-lg font-semibold text-animeo-dark">Journal d’audit</h2>
        <p className="text-sm text-animeo-muted">Qui a fait quoi, et quand : les {entries.length} derniers événements de l’espace.</p>
      </div>

      <div className="grid grid-cols-3 gap-2 border-b border-animeo-border-soft px-5 py-4 sm:max-w-3xl sm:gap-3 sm:px-6">
        <label className="block min-w-0">
          <span className="mb-1 block text-xs font-semibold text-animeo-muted">Compte</span>
          <select value={account} onChange={(event) => resetPaging(setAccount)(event.target.value)} className={selectClassName}>
            <option value="all">Tous</option>
            {accounts.map((label) => <option key={label} value={label}>{label}</option>)}
          </select>
        </label>
        <label className="block min-w-0">
          <span className="mb-1 block text-xs font-semibold text-animeo-muted">Type</span>
          <select value={category} onChange={(event) => resetPaging(setCategory)(event.target.value as AuditCategory | "all")} className={selectClassName}>
            <option value="all">Tous</option>
            {(Object.keys(auditCategoryLabels) as AuditCategory[]).map((key) => <option key={key} value={key}>{auditCategoryLabels[key]}</option>)}
          </select>
        </label>
        <label className="block min-w-0">
          <span className="mb-1 block text-xs font-semibold text-animeo-muted">Période</span>
          <select value={period} onChange={(event) => resetPaging(setPeriod)(event.target.value as Period)} className={selectClassName}>
            {periods.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      </div>

      {mounted && groups.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-animeo-muted">
          {entries.length === 0 ? "Aucun événement enregistré pour le moment." : "Aucun événement pour ces filtres."}
        </p>
      ) : null}

      {groups.map((group) => (
        <section key={group.key} aria-label={group.label}>
          <h3 className="border-t border-animeo-border-soft bg-animeo-surface-alt px-5 py-2 text-xs font-semibold text-animeo-muted sm:px-6">{group.label}</h3>
          <ol className="divide-y divide-animeo-border-soft">
            {group.items.map((entry) => {
              const label = auditActionLabels[entry.action] ?? "Autre événement";
              return (
                <li key={entry.id} data-testid="audit-event" className="grid gap-x-4 gap-y-0.5 px-5 py-2.5 sm:px-6 md:grid-cols-[3.5rem_11rem_1fr] md:items-center">
                  <time dateTime={entry.createdAt} className="text-sm tabular-nums text-animeo-muted max-md:order-2 max-md:hidden">{timeFormat.format(new Date(entry.createdAt))}</time>
                  <span className="truncate text-sm text-animeo-text max-md:order-3 max-md:pl-4 max-md:text-xs max-md:text-animeo-muted">
                    {entry.userLabel}
                    <span className="md:hidden">{entry.detail ? ` · ${entry.detail}` : ""}</span>
                  </span>
                  <span className="flex min-w-0 items-center gap-2 text-sm max-md:order-1">
                    <span aria-hidden="true" data-tone={auditTone(entry.action)} className={`h-2 w-2 shrink-0 rounded-full ${toneClassName[auditTone(entry.action)]}`} />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold text-animeo-dark">{label}</span>
                      {entry.detail ? <span className="text-animeo-muted max-md:hidden"> · {entry.detail}</span> : null}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-animeo-muted md:hidden">{timeFormat.format(new Date(entry.createdAt))}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {filtered.length > shown ? (
        <div className="border-t border-animeo-border-soft px-5 py-4 text-center">
          <Button type="button" variant="secondary" onClick={() => setShown((current) => current + PAGE)}>Voir les événements plus anciens</Button>
        </div>
      ) : null}
    </Card>
  );
}
