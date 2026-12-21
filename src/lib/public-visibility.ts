import type { ProfileSettings } from "@/data/settings";
import type { PublicPageConfig, PublicSectionId } from "@/data/public-page";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";

/**
 * Ce que voient les clients, information par information, et pourquoi.
 *
 * Les règles sont celles de la page de réservation (booking-header,
 * professional-sidebar) : une donnée absente, un choix de masquage, un mode
 * d'exercice sans cabinet ou une section masquée dans « Mise en page » la
 * font disparaître. Sans explication, le professionnel ne savait pas lequel
 * de ces réglages était en cause.
 */
export type VisibilityState =
  /** Affichée aux clients. */
  | "visible"
  /** Renseignée, mais masquée par un réglage. */
  | "hidden"
  /** Rien à afficher : elle n'est pas renseignée. */
  | "missing"
  /** Sans objet pour ce mode d'exercice. */
  | "off";

/** Où se règle ce qui empêche l'affichage. */
export type VisibilityTarget = "cabinet" | "booking-page" | "availability" | "dashboard";

export type PublicVisibility = { state: VisibilityState; reason: string; target?: VisibilityTarget };

export type PublicInfoKey = "phone" | "email" | "address" | "access" | "hours" | "area" | "payments" | "website" | "socials" | "bio";

export type VisibilityContext = {
  /** Page en ligne : celle que voient les clients, pas le brouillon. */
  page: Pick<PublicPageConfig, "sections">;
  /** Fermeture passagère du cabinet, choisie depuis le tableau de bord. */
  cabinetAvailable: boolean;
  homeAvailable: boolean;
  hasOpeningHours: boolean;
};

const filled = (value: string | null | undefined) => Boolean(value?.trim());

/** Longueur maximale d'une présentation qui tient lieu d'accroche, sans accroche. */
export const BIO_AS_TAGLINE_LENGTH = 140;

/** Sans accroche, une présentation courte devient la phrase de l'en-tête. */
export function bioReplacesTagline(profile: Pick<ProfileSettings, "bio" | "tagline">): boolean {
  const bio = profile.bio.trim();
  return !filled(profile.tagline) && bio.length > 0 && bio.length <= BIO_AS_TAGLINE_LENGTH;
}

export function publicVisibility(profile: ProfileSettings, context: VisibilityContext): Record<PublicInfoKey, PublicVisibility> {
  const sectionVisible = (id: PublicSectionId) => context.page.sections.find((section) => section.id === id)?.visible ?? true;
  const cabinet = hasCabinet(profile.practiceMode);
  const visible = (reason: string): PublicVisibility => ({ state: "visible", reason });
  const sectionHidden = (label: string): PublicVisibility => ({ state: "hidden", reason: `La section « ${label} » est masquée dans « Mise en page ».`, target: "booking-page" });

  function phone(): PublicVisibility {
    if (!filled(profile.phone)) return { state: "missing", reason: "Aucun numéro dans « Mon cabinet ».", target: "cabinet" };
    if (!profile.showPhonePublicly) return { state: "hidden", reason: "Vous avez choisi de le masquer." };
    return visible("En haut de la page, avec un bouton d’appel.");
  }

  function email(): PublicVisibility {
    if (!filled(profile.email)) return { state: "missing", reason: "Aucune adresse e-mail dans « Mon cabinet ».", target: "cabinet" };
    return visible("En haut de la page. Toujours affiché quand il est renseigné.");
  }

  function address(): PublicVisibility {
    if (!cabinet) return { state: "off", reason: "Vous exercez à domicile uniquement : aucune adresse n’est affichée." };
    if (!filled(profile.address)) return { state: "missing", reason: "Aucune adresse dans « Mon cabinet ».", target: "cabinet" };
    if (!context.cabinetAvailable) return { state: "hidden", reason: "Le cabinet est fermé pour le moment, depuis votre tableau de bord.", target: "dashboard" };
    if (!sectionVisible("address")) return sectionHidden("Adresse du cabinet");
    if (!profile.showAddressPublicly) return { state: "hidden", reason: "Vous avez choisi de la masquer : le client la reçoit avec sa confirmation." };
    return visible("Avec une carte du quartier.");
  }

  function access(): PublicVisibility {
    if (!cabinet) return { state: "off", reason: "Vous exercez à domicile uniquement : ces informations sont gardées, sans être affichées." };
    if (![profile.cabinetInstructions, profile.parkingInformation, profile.accessibilityInformation].some(filled)) {
      return { state: "missing", reason: "Ni accès, ni stationnement, ni accessibilité dans « Mon cabinet ».", target: "cabinet" };
    }
    // Affichées dans la partie « Adresse du cabinet » : elles la suivent.
    const parent = address();
    if (parent.state !== "visible") return { state: "hidden", reason: "Affichées avec l’adresse du cabinet, qui n’apparaît pas.", target: parent.target };
    return visible("Sous l’adresse du cabinet.");
  }

  function hours(): PublicVisibility {
    if (!context.hasOpeningHours) return { state: "missing", reason: "Aucun jour ouvert dans « Disponibilités ».", target: "availability" };
    if (!sectionVisible("hours")) return sectionHidden("Horaires");
    if (!profile.showHoursPublicly) return { state: "hidden", reason: "Vous avez choisi de les masquer." };
    return visible("Vos jours et heures d’ouverture habituels.");
  }

  function area(): PublicVisibility {
    if (!visitsHomes(profile.practiceMode)) return { state: "off", reason: "Vous recevez au cabinet uniquement." };
    if (!filled(profile.serviceAreaLabel)) return { state: "missing", reason: "Aucun secteur dans « Mon cabinet ».", target: "cabinet" };
    if (!context.homeAvailable) return { state: "hidden", reason: "Les visites à domicile sont fermées pour le moment, depuis votre tableau de bord.", target: "dashboard" };
    if (!sectionVisible("practical")) return sectionHidden("Infos pratiques");
    return visible("Dans « Infos pratiques ».");
  }

  function payments(): PublicVisibility {
    if (profile.paymentMethods.length === 0 && !filled(profile.acceptedPayments)) return { state: "missing", reason: "Aucun moyen de paiement choisi." };
    if (!profile.showPaymentsPublicly) return { state: "hidden", reason: "Vous avez choisi de les masquer." };
    if (!sectionVisible("practical")) return sectionHidden("Infos pratiques");
    return visible("Dans « Infos pratiques ».");
  }

  function website(): PublicVisibility {
    if (!filled(profile.website)) return { state: "missing", reason: "Aucun site renseigné." };
    if (!profile.showSocialsPublicly) return { state: "hidden", reason: "Vous avez choisi de masquer votre site et vos réseaux." };
    if (!sectionVisible("practical")) return sectionHidden("Infos pratiques");
    return visible("Dans « Infos pratiques ».");
  }

  function socials(): PublicVisibility {
    if (![profile.facebook, profile.instagram, profile.linkedin].some(filled)) return { state: "missing", reason: "Aucun réseau renseigné." };
    if (!profile.showSocialsPublicly) return { state: "hidden", reason: "Vous avez choisi de masquer votre site et vos réseaux." };
    return visible("En haut de la page, sous forme d’icônes.");
  }

  function bio(): PublicVisibility {
    if (!filled(profile.bio)) return { state: "missing", reason: "Aucune présentation." };
    if (bioReplacesTagline(profile)) return visible("Sous votre nom : sans accroche, une présentation courte prend sa place.");
    if (!sectionVisible("about")) return sectionHidden("À propos");
    return visible("Dans la partie « À propos ».");
  }

  return { phone: phone(), email: email(), address: address(), access: access(), hours: hours(), area: area(), payments: payments(), website: website(), socials: socials(), bio: bio() };
}
