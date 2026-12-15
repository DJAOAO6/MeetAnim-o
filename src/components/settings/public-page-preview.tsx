"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AnimeoLogo } from "@/components/brand/animeo-logo";
import { BookingHeader } from "@/components/booking/booking-header";
import { BookingProgress } from "@/components/booking/booking-progress";
import { ConsultationStep } from "@/components/booking/location-service-steps";
import { ProfessionalSidebar } from "@/components/booking/sidebar/professional-sidebar";
import { publicThemeStyle, type PublicPageConfig } from "@/data/public-page";
import type { PublicProfessional } from "@/data/public-booking";

export type PreviewDevice = "desktop" | "mobile";

/** Largeurs réelles simulées, pas des approximations : un aperçu qui ment ne sert à rien. */
const deviceWidth: Record<PreviewDevice, number> = { desktop: 1180, mobile: 390 };
/** Hauteur visible dans le cadre : un écran d'ordinateur portable, un téléphone. */
const deviceHeight: Record<PreviewDevice, number> = { desktop: 900, mobile: 844 };

// Gestes sans effet : l'aperçu montre la page, il ne réserve rien. Définis
// une fois pour toutes, pour ne pas relancer les effets de l'étape.
const ignore = () => {};

/**
 * La page publique telle que la verront les clients, au premier écran : les
 * mêmes composants que /reserver/[slug] (en-tête, étape « Consultation »,
 * colonne d'informations), avec le brouillon en cours. Rien n'est imité.
 */
function PreviewPage({ config, professional }: { config: PublicPageConfig; professional: PublicProfessional }) {
  const practicalVisible = config.sections.some((section) => section.id === "practical" && section.visible);
  return (
    <div style={publicThemeStyle(config.theme) as CSSProperties} className="min-h-full bg-animeo-surface-alt text-animeo-dark">
      <BookingHeader professional={professional} font={config.theme.font} showRegistration={!practicalVisible} />
      {professional.availabilityMessage ? (
        <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
          <p className="rounded-lg border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm font-semibold leading-6 text-animeo-dark">
            {professional.availabilityMessage}
          </p>
        </div>
      ) : null}
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8">
          <div className="min-w-0">
            <BookingProgress current={1} />
            <section className="rounded-xl border border-animeo-border bg-white p-4 sm:p-8">
              <ConsultationStep
                professional={professional}
                serviceId={null}
                mode={null}
                onServiceChange={ignore}
                onModeChange={ignore}
                postalCode=""
                onPostalCodeChange={ignore}
                tourZone={null}
                onNext={ignore}
              />
            </section>
          </div>
          <ProfessionalSidebar professional={professional} sections={config.sections} className="mt-6 lg:mt-0" />
        </div>
        <footer className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 py-6 text-center text-xs font-bold text-animeo-muted">
          <span>Propulsé par</span><AnimeoLogo size="footer" />
        </footer>
      </div>
    </div>
  );
}

/**
 * Aperçu de la page publique, en deux présentations :
 *
 * - `frame` : un cadre dans l'éditeur sur grand écran. La page est rendue à
 *   la vraie largeur de l'appareil puis réduite, pour que les points de
 *   rupture réagissent comme sur l'appareil visé. On y fait défiler la page.
 * - `full` : plein écran sur téléphone, à la taille réelle.
 *
 * Dans les deux cas l'aperçu est inerte : ses boutons ne se cliquent pas, les
 * réglages sont à côté.
 */
export function PublicPagePreview({ config, professional, device, fit = "frame" }: { config: PublicPageConfig; professional: PublicProfessional; device: PreviewDevice; fit?: "frame" | "full" }) {
  const width = deviceWidth[device];
  const containerRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    observer.observe(element);
    setAvailable(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  if (fit === "full") {
    return (
      <div className="mx-auto w-full" style={{ maxWidth: width }} data-testid="public-page-preview">
        <div inert>
          <PreviewPage config={config} professional={professional} />
        </div>
      </div>
    );
  }

  // Jamais d'agrandissement au-delà de 1 : un téléphone simulé ne doit pas
  // paraître plus grand que nature.
  const scale = available > 0 ? Math.min(1, available / width) : 0.5;
  const height = deviceHeight[device];

  return (
    <div ref={containerRef} className="flex justify-center" data-testid="public-page-preview">
      {/* Boîte aux dimensions réduites : c'est elle qui occupe la place, la
          transformation ne changeant pas l'encombrement de son contenu. */}
      <div style={{ width: width * scale, height: height * scale }} className="overflow-hidden rounded-xl border border-animeo-border shadow-[0_10px_30px_rgb(var(--theme-shadow-rgb)/0.12)]">
        <div style={{ width: width, height, transform: `scale(${scale})`, transformOrigin: "top left" }} className="overflow-y-auto overscroll-contain" tabIndex={0} aria-label="Aperçu de la page, faites défiler pour voir la suite">
          <div inert>
            <PreviewPage config={config} professional={professional} />
          </div>
        </div>
      </div>
    </div>
  );
}
