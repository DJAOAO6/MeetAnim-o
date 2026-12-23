"use client";

import { usePathname } from "next/navigation";
import { ArrowLeft, ChevronDown, Menu } from "lucide-react";
import { DashboardHandheldBar } from "@/components/dashboard/dashboard-handheld";
import { HandheldPageBar } from "@/components/layout/handheld-page-bar";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { capitalizeFirst } from "@/lib/format";

type Shape = "home" | "agenda" | "list" | "record" | "sectors" | "map" | "stats" | "settings";

/** Titre et forme de la page attendue. `null` : page sans barre à elle, l'en-tête à logo reste. */
function pageAt(pathname: string): { title: string; shape: Shape } | null {
  const path = pathname.replace(/^\/dashboard\/?/, "");
  if (path === "") return { title: "", shape: "home" };
  if (path === "agenda") return { title: "", shape: "agenda" };
  if (path === "clients") return { title: "Clients", shape: "list" };
  if (path === "clients/doublons") return { title: "Doublons", shape: "record" };
  if (path === "clients/documents-conserves") return { title: "Documents conservés", shape: "record" };
  if (/^clients\/(?!lieux$)[^/]+$/.test(path)) return { title: "", shape: "record" };
  if (path === "rappels") return { title: "Relances", shape: "list" };
  if (path === "secteurs") return { title: "Secteurs d’intervention", shape: "sectors" };
  if (path === "carte") return { title: "Carte des clients", shape: "map" };
  if (path === "statistiques") return { title: "Statistiques", shape: "stats" };
  if (path === "prestations" || path === "parametres" || path.startsWith("parametres/")) return { title: "Paramètres", shape: "settings" };
  return null;
}

const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "long" });

function Block({ className }: { className: string }) {
  return <div className={`rounded-xl bg-animeo-surface ${className}`} />;
}

/**
 * Attente d'une page, au doigt : la barre définitive tout de suite, puis la
 * forme de la page. Sans la barre (`data-page-bar`), globals.css laisse
 * l'ancien en-tête à logo, qui clignotait à chaque changement de page.
 */
export function HandheldLoading() {
  const page = pageAt(usePathname());
  const mounted = useHasMounted();
  if (!page) return <div className="hidden animate-pulse space-y-3 handheld:block"><Block className="h-40" /><Block className="h-72" /></div>;

  return (
    <div className="hidden handheld:block" data-testid="handheld-loading">
      <Bar shape={page.shape} title={page.title} month={mounted ? capitalizeFirst(monthFormat.format(new Date())) : ""} />
      <div className="mt-1.5 animate-pulse space-y-3 motion-reduce:animate-none">
        <Body shape={page.shape} />
      </div>
    </div>
  );
}

function Bar({ shape, title, month }: { shape: Shape; title: string; month: string }) {
  if (shape === "home") return <DashboardHandheldBar />;
  if (shape === "agenda") {
    return (
      <HandheldPageBar>
        <span className="flex h-11 w-11 items-center justify-center text-animeo-dark"><Menu aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} /></span>
        <p className="flex h-11 items-center gap-1.5 px-2 text-[22px] font-semibold tracking-tight text-animeo-dark">{month}<ChevronDown aria-hidden="true" className="h-5 w-5" /></p>
      </HandheldPageBar>
    );
  }
  if (shape === "record") {
    return (
      <HandheldPageBar>
        <span className="flex h-11 w-11 items-center justify-center text-animeo-dark"><ArrowLeft aria-hidden="true" className="h-[22px] w-[22px]" strokeWidth={1.75} /></span>
        <p className="truncate px-1 text-xl font-semibold tracking-tight text-animeo-dark">{title}</p>
      </HandheldPageBar>
    );
  }
  return (
    <HandheldPageBar className="pl-4">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[22px] font-semibold leading-tight tracking-tight text-animeo-dark">{title}</p>
        {/* La place du nombre de résultats, pour que le titre ne bouge pas. */}
        {shape === "settings" || shape === "sectors" ? null : <p className="text-[13px] leading-tight">&nbsp;</p>}
      </div>
    </HandheldPageBar>
  );
}

function Rows({ count }: { count: number }) {
  return (
    <div className="divide-y divide-animeo-border-soft rounded-xl bg-animeo-surface px-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex h-[72px] items-center gap-3">
          <span className="h-11 w-11 shrink-0 rounded-full bg-animeo-soft" />
          <span className="grid flex-1 gap-2"><span className="h-3.5 w-2/5 rounded bg-animeo-soft" /><span className="h-3 w-3/5 rounded bg-animeo-soft" /></span>
        </div>
      ))}
    </div>
  );
}

function Body({ shape }: { shape: Shape }) {
  switch (shape) {
    case "home": return <><Block className="h-52" /><Block className="h-28" /><Rows count={3} /></>;
    case "agenda": return <><Block className="h-14" /><Block className="h-[70dvh]" /></>;
    case "list": return <><Block className="h-12" /><Rows count={8} /></>;
    case "record": return <><Block className="h-28" /><Block className="h-64" /><Block className="h-48" /></>;
    case "sectors": return <><Block className="h-[45dvh]" /><Rows count={3} /></>;
    case "map": return <><Block className="h-11" /><Block className="h-[calc(100dvh-var(--content-top)-var(--bottom-nav-top)-4.5rem)] min-h-[360px]" /></>;
    case "stats": return <><Block className="h-11" /><Block className="h-11 md:hidden" /><Block className="h-[52px]" /><Block className="h-52 md:h-32" /><Block className="h-96" /></>;
    case "settings": return <><Block className="h-12 lg:hidden" /><Block className="h-[26rem]" /><Block className="h-64" /></>;
  }
}
