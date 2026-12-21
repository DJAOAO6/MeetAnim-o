"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BookingProgress } from "@/components/booking/booking-progress";
import { ConsultationStep } from "@/components/booking/location-service-steps";
import { BookingLayout } from "@/components/booking/booking-layout";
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
 * La page publique telle que la verront les clients, au premier écran : la
 * même mise en page que /reserver/[slug] (BookingLayout), avec l'étape
 * « Consultation » et le brouillon en cours. Rien n'est imité. Ses points de
 * rupture sont des requêtes de conteneur : ils suivent la largeur simulée,
 * pas celle de la fenêtre de l'éditeur.
 */
function PreviewPage({ config, professional: saved }: { config: PublicPageConfig; professional: PublicProfessional }) {
  // L'œil des sections Adresse et Horaires décide seul : la publication
  // reporte son choix sur la fiche (public-page-actions.ts).
  const professional = { ...saved, showAddressPublicly: true, showHoursPublicly: true };
  return (
    <div style={publicThemeStyle(config.theme) as CSSProperties} className="min-h-full bg-animeo-surface-alt text-animeo-dark">
      <BookingLayout
        professional={professional}
        page={config}
        flow={<>
          <BookingProgress current={1} />
          <section className="rounded-xl border border-animeo-border bg-white p-4 @min-[40rem]/page:p-8">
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
        </>}
      />
    </div>
  );
}

/**
 * Aperçu de la page publique, en deux présentations :
 *
 * - `frame` : un cadre dans l'éditeur sur grand écran. La page est rendue à
 *   la vraie largeur de l'appareil puis réduite, pour que les points de
 *   rupture réagissent comme sur l'appareil visé. On y fait défiler la page.
 * - `full` : en grand, à la taille réelle.
 *
 * Dans les deux cas l'aperçu est inerte : ses boutons ne se cliquent pas, les
 * réglages sont à côté.
 */
export function PublicPagePreview({ config, professional, device, fit = "frame" }: { config: PublicPageConfig; professional: PublicProfessional; device: PreviewDevice; fit?: "frame" | "full" }) {
  // En grand, un écran d'ordinateur garde sa vraie largeur s'il est plus
  // large que l'écran simulé ; plus étroit (tablette), la page est réduite.
  const fullDesktop = fit === "full" && device === "desktop";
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

  const width = fullDesktop ? Math.max(deviceWidth.desktop, available) : deviceWidth[device];

  if (fit === "full" && (!fullDesktop || available >= deviceWidth.desktop || available === 0)) {
    return (
      <div ref={containerRef} className="mx-auto w-full" style={fullDesktop ? undefined : { maxWidth: width }} data-testid="public-page-preview">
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
