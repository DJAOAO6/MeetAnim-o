"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { TooltipBubble, tooltipHostClassName } from "@/components/ui/tooltip";
import { buildSingleStopMapsUrl } from "@/lib/tour-maps";
import type { PublicProfessional } from "@/data/public-booking";
import { DEFAULT_PUBLIC_SECTIONS, sectionDefinition, type PublicSection, type PublicSectionId } from "@/data/public-page";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";
import { serviceAreaText } from "@/lib/service-area";
import { groupOpeningHours } from "@/lib/public-hours";
import { Button } from "@/components/ui/button";
import { Check, Clock, Copy, Globe, MapPin, Navigation, ShieldCheck, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const RealMap = dynamic(() => import("@/components/tours/real-map").then((mod) => mod.RealMap), {
  ssr: false,
  loading: () => <div className="flex h-[180px] items-center justify-center bg-[var(--booking-tint)] text-xs font-bold text-animeo-muted md:h-[200px]">Chargement de la carte…</div>,
});

const ABOUT_TRUNCATE_LENGTH = 220;

/** Les trois parties de la carte d'informations, dans l'ordre de l'éditeur. */
const INFO_PARTS = ["address", "hours", "practical"] as const satisfies readonly PublicSectionId[];
type InfoPartId = (typeof INFO_PARTS)[number];

function isInfoPart(id: PublicSectionId): id is InfoPartId {
  return (INFO_PARTS as readonly string[]).includes(id);
}

const DEFAULT_TITLES: Record<InfoPartId, string> = {
  address: "Adresse du cabinet",
  hours: "Horaires",
  practical: "Infos pratiques",
};

/** Fond d'une partie, choisi dans l'éditeur : seule la teinte douce en a un. */
function partToneClassName(tone: PublicSection["tone"]) {
  return tone === "soft" ? "bg-[var(--booking-tint)]" : "";
}

/**
 * Titre d'une partie : celui de l'éditeur s'il a été personnalisé, affiché ;
 * sinon le titre par défaut, pour les lecteurs d'écran seulement (le contenu
 * parle de lui-même).
 */
function PartTitle({ section, fallback }: { section: PublicSection; fallback: string }) {
  const custom = section.title?.trim();
  if (custom) return <h2 className="mb-3 text-base font-[700] text-[var(--booking-ink)]">{custom}</h2>;
  return <h2 className="sr-only">{fallback}</h2>;
}

/** La bio est déjà la phrase de l'en-tête : pas de carte « À propos » en double. */
function bioShownInHeader(professional: PublicProfessional) {
  const bio = professional.bio.trim();
  return !professional.tagline?.trim() && bio.length > 0 && bio.length <= 140;
}

function AboutCard({ professional, section }: { professional: PublicProfessional; section: PublicSection }) {
  const [expanded, setExpanded] = useState(false);
  const bio = professional.bio.trim();
  if (!bio || bioShownInHeader(professional)) return null;
  const isLong = bio.length > ABOUT_TRUNCATE_LENGTH;
  const shown = expanded || !isLong ? bio : `${bio.slice(0, ABOUT_TRUNCATE_LENGTH).trimEnd()}…`;
  const toneClassName = section.tone === "soft" ? "bg-animeo-soft" : section.tone === "transparent" ? "border-transparent bg-transparent shadow-none" : "";

  return (
    <Card className={`p-5 ${toneClassName}`}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-animeo-dark">
        <Icon name="clients" className="h-4 w-4 text-animeo" aria-hidden="true" />
        {section.title ?? "À propos"}
      </h2>
      <p className="text-sm leading-6 text-animeo-muted">{shown}</p>
      {isLong ? (
        <Button type="button" variant="secondary" onClick={() => setExpanded((current) => !current)} className="mt-2">
          {expanded ? "Afficher moins" : "Afficher plus"}
        </Button>
      ) : null}
    </Card>
  );
}

function cabinetShown(professional: PublicProfessional) {
  // Sans cabinet, il n'y a pas d'adresse à montrer : celle qui sert aux
  // tournées est privée (voir src/lib/practice-mode.ts).
  return hasCabinet(professional.practiceMode) && professional.cabinetAvailable && professional.showAddressPublicly && Boolean(professional.cabinetAddress.trim());
}

function AddressPart({ professional, section }: { professional: PublicProfessional; section: PublicSection }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copied = copyState === "copied";
  const coordinates = professional.cabinetLatitude != null && professional.cabinetLongitude != null
    ? { lat: professional.cabinetLatitude, lng: professional.cabinetLongitude }
    : null;
  const cityLine = [professional.cabinetPostalCode, professional.cabinetCity].filter(Boolean).join(" ");
  const fullAddress = [professional.cabinetAddress, cityLine].filter(Boolean).join(", ");
  const customTitle = Boolean(section.title?.trim());

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(fullAddress);
      setCopyState("copied");
      setTimeout(() => setCopyState("idle"), 2500);
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <div className={partToneClassName(section.tone)}>
      {/* Le titre personnalisé passe au-dessus de la carte ; sinon la carte
          ouvre la partie, bord à bord. */}
      {customTitle ? <div className="px-5 pt-5"><PartTitle section={section} fallback={DEFAULT_TITLES.address} /></div> : <PartTitle section={section} fallback={DEFAULT_TITLES.address} />}
      {coordinates ? (
        <RealMap
          points={[]}
          defaultCenter={[coordinates.lat, coordinates.lng]}
          practice={{ lat: coordinates.lat, lng: coordinates.lng, label: professional.cabinetName?.trim() || professional.company }}
          practiceVariant="pin"
          initialZoom={16}
          wheelZoom="afterClick"
          touchScroll
          frameClassName="map-soft-tiles"
          heightClassName="h-[180px] md:h-[200px]"
        />
      ) : null}
      <div className="p-5">
        {professional.cabinetName?.trim() ? <p className="text-[15px] font-[700] text-[var(--booking-ink)]">{professional.cabinetName}</p> : null}
        <p className="text-sm text-animeo-dark">{professional.cabinetAddress}</p>
        {cityLine ? <p className="text-sm text-animeo-dark">{cityLine}</p> : null}

        {professional.cabinetInstructions?.trim() ? <p className="mt-2 text-sm leading-5 text-animeo-muted">{professional.cabinetInstructions}</p> : null}
        {professional.parkingInformation?.trim() ? <p className="mt-1 text-sm leading-5 text-animeo-muted"><span className="font-semibold text-animeo-dark">Stationnement : </span>{professional.parkingInformation}</p> : null}
        {professional.accessibilityInformation?.trim() ? <p className="mt-1 text-sm leading-5 text-animeo-muted"><span className="font-semibold text-animeo-dark">Accessibilité : </span>{professional.accessibilityInformation}</p> : null}

        <div className="mt-4 flex gap-2">
          {coordinates ? (
            <a
              href={buildSingleStopMapsUrl(coordinates)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Voir l’itinéraire"
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--booking-tint)] px-4 text-sm font-[700] text-[var(--theme-primary)] transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              Itinéraire
            </a>
          ) : null}
          <button
            type="button"
            onClick={copyAddress}
            aria-label={copied ? "Adresse copiée" : "Copier l’adresse"}
            className={`${tooltipHostClassName} inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--booking-line)] bg-white text-[var(--booking-ink)] transition hover:bg-[var(--booking-tint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-primary)]`}
          >
            {copied ? <Check className="h-5 w-5" aria-hidden="true" /> : <Copy className="h-5 w-5" aria-hidden="true" />}
            <TooltipBubble label="Copier l’adresse" align="end" />
          </button>
        </div>
        {/* Le retour se lit sous les boutons : la page publique n'affiche pas
            de notifications, et le bouton n'a qu'une icône. */}
        <p role="status" className={copyState === "idle" ? "sr-only" : `mt-2 text-sm font-semibold ${copied ? "text-[var(--theme-primary)]" : "text-animeo-danger"}`}>
          {copied ? "Adresse copiée" : copyState === "failed" ? "Impossible de copier l’adresse." : ""}
        </p>
      </div>
    </div>
  );
}

const DAY_LETTERS = ["L", "M", "M", "J", "V", "S", "D"];

function HoursPart({ professional, section }: { professional: PublicProfessional; section: PublicSection }) {
  const groups = groupOpeningHours(professional.openingHours);
  return (
    <div className={`p-5 ${partToneClassName(section.tone)}`}>
      <PartTitle section={section} fallback={DEFAULT_TITLES.hours} />
      {/* À l'œil : lignes regroupées et pastilles des jours. Au lecteur
          d'écran : la semaine complète, jour par jour. */}
      <div aria-hidden="true">
        {groups.length > 0 ? (
          <ul className="space-y-1.5">
            {groups.map((group) => (
              <li key={group.days} className="flex items-start gap-2.5 text-sm">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--theme-primary)]" />
                <span><span className="font-semibold text-animeo-dark">{group.days}</span> <span className="text-animeo-muted">· {group.hours}</span></span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-animeo-muted">Aucun horaire d’ouverture cette semaine.</p>
        )}
        {professional.openingHours.length === 7 ? (
          <div className="mt-3 flex gap-1.5">
            {professional.openingHours.map((row, index) => (
              <span
                key={row.label}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-[700] ${row.hours ? "bg-[var(--booking-tint)] text-[var(--booking-ink)]" : "bg-animeo-border/50 text-animeo-muted line-through"}`}
              >
                {DAY_LETTERS[index]}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <ul className="sr-only">
        {professional.openingHours.map((row) => <li key={row.label}>{row.label} : {row.hours ?? "fermé"}</li>)}
      </ul>
    </div>
  );
}

type PracticalRow = { icon: LucideIcon; content: React.ReactNode; key: string };

function practicalRows(professional: PublicProfessional): PracticalRow[] {
  const rows: PracticalRow[] = [];
  if (professional.showPaymentsPublicly && professional.acceptedPayments?.trim()) rows.push({ key: "payments", icon: Wallet, content: professional.acceptedPayments.trim() });
  // Jusqu'où il se déplace, pour qui hésite à demander une visite.
  const offersHome = visitsHomes(professional.practiceMode) && professional.homeAvailable;
  if (offersHome && professional.serviceArea) rows.push({ key: "area", icon: MapPin, content: serviceAreaText(professional.serviceArea) });
  // Déjà vérifié côté serveur (safeHttpUrl) ; null si les liens sont masqués.
  const website = professional.website?.trim();
  if (website) {
    rows.push({
      key: "website",
      icon: Globe,
      content: (
        <a href={website} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-[var(--theme-primary)] underline underline-offset-2">
          {website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
          <span className="sr-only"> (nouvel onglet)</span>
        </a>
      ),
    });
  }
  if (professional.registrationNumber?.trim()) rows.push({ key: "rna", icon: ShieldCheck, content: `N° RNA ${professional.registrationNumber.trim()}` });
  return rows;
}

function PracticalPart({ section, rows }: { section: PublicSection; rows: PracticalRow[] }) {
  return (
    <div className={`p-5 ${partToneClassName(section.tone)}`}>
      <PartTitle section={section} fallback={DEFAULT_TITLES.practical} />
      <ul className="space-y-2.5">
        {rows.map((row) => (
          <li key={row.key} className="flex items-start gap-2.5 text-sm text-animeo-dark">
            <row.icon className="mt-0.5 h-4 w-4 shrink-0 text-animeo-muted" aria-hidden="true" />
            <span className="min-w-0 break-words">{row.content}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Adresse, horaires et infos pratiques : une seule carte, découpée en parties
 * séparées par un filet, dans l'ordre et avec la visibilité de l'éditeur. Une
 * partie sans rien à montrer disparaît ; sans aucune partie, pas de carte.
 */
function InfoCard({ professional, sections }: { professional: PublicProfessional; sections: PublicSection[] }) {
  const practical = practicalRows(professional);
  const parts = sections.flatMap((section) => {
    if (!isInfoPart(section.id)) return [];
    if (section.id === "address" && cabinetShown(professional)) return [<AddressPart key="address" professional={professional} section={section} />];
    if (section.id === "hours" && professional.showHoursPublicly && professional.openingHours.length > 0) return [<HoursPart key="hours" professional={professional} section={section} />];
    if (section.id === "practical" && practical.length > 0) return [<PracticalPart key="practical" section={section} rows={practical} />];
    return [];
  });
  if (parts.length === 0) return null;
  return (
    <div className="divide-y divide-[var(--booking-line)] overflow-hidden rounded-[18px] border border-[var(--booking-line)] bg-white">
      {parts}
    </div>
  );
}

/**
 * L'ordre et la visibilité viennent de la page publiée composée dans
 * l'éditeur (`sections`). Sans configuration — profil qui n'a jamais ouvert
 * l'éditeur — on retombe sur l'ordre d'origine.
 *
 * Les sections « en-tête » et « prestations » ne passent pas par ici : elles
 * sont rendues par la page elle-même, pas par cette colonne.
 */
export function ProfessionalSidebar({ professional, className = "", sections = DEFAULT_PUBLIC_SECTIONS }: { professional: PublicProfessional; className?: string; sections?: PublicSection[] }) {
  const usable = sections.filter((section) => section.visible && sectionDefinition(section.id));
  const firstInfoIndex = usable.findIndex((section) => isInfoPart(section.id));
  return (
    <aside id="infos-pratiques" className={`scroll-mt-4 space-y-4 ${className}`}>
      {/* Avant tout le reste : ce qu'on envoie est une demande, que le
          professionnel confirme (lot 4, A28). */}
      <div className="rounded-[var(--theme-card-radius,18px)] border border-animeo/30 bg-animeo-soft p-4">
        <p className="text-sm font-semibold text-animeo-dark">Une demande, pas encore un rendez-vous</p>
        <p className="mt-1 text-sm leading-5 text-animeo-muted">{professional.firstName} confirme chaque demande par e-mail, ou vous propose un autre horaire.</p>
      </div>
      {usable.map((section, index) => {
        if (section.id === "about") return <AboutCard key="about" professional={professional} section={section} />;
        if (index === firstInfoIndex) return <InfoCard key="infos" professional={professional} sections={usable} />;
        return null;
      })}
    </aside>
  );
}
