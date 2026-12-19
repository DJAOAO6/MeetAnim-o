import type { PublicPageConfig } from "@/data/public-page";

/**
 * L'adresse et les horaires n'ont qu'un interrupteur pour le professionnel :
 * l'œil de leur section dans l'éditeur. En base, l'ancien réglage
 * « Afficher mon adresse / mes horaires » reste la barrière de la page
 * publique ; l'éditeur montre donc une section masquée dès que l'un des deux
 * l'est, et la publication les remet d'accord. Rien de masqué ne réapparaît.
 */
const SECTION_FLAGS = { address: "showAddressPublicly", hours: "showHoursPublicly" } as const;
export type SectionFlags = { showAddressPublicly: boolean; showHoursPublicly: boolean };

export function withFlags(config: PublicPageConfig, flags: SectionFlags): PublicPageConfig {
  return {
    ...config,
    sections: config.sections.map((section) => {
      const flag = SECTION_FLAGS[section.id as keyof typeof SECTION_FLAGS];
      return flag && !flags[flag] ? { ...section, visible: false } : section;
    }),
  };
}

export function flagsOf(config: PublicPageConfig): SectionFlags {
  const visible = (id: string) => config.sections.find((section) => section.id === id)?.visible ?? true;
  return { showAddressPublicly: visible("address"), showHoursPublicly: visible("hours") };
}
