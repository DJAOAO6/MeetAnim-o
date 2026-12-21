"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Car, Check, Clock, FileText, Globe, Images, Lock, Mail, MapPin, MapPinned, MessageSquareQuote, PanelsTopLeft, Pencil, Phone, Share2, UserRound } from "lucide-react";
import { Field, ImagePicker, Toggle, fieldDescribedBy, inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { InfoList, InfoRow, SaveBar, SettingsBlock } from "@/components/settings/settings-blocks";
import { Button } from "@/components/ui/button";
import type { ProfileSettings } from "@/data/settings";
import type { PublicPageConfig } from "@/data/public-page";
import { BookingLinkCard } from "@/components/settings/booking-link-card";
import { CoverField } from "@/components/settings/cover-field";
import { PaymentMethodsField } from "@/components/settings/payment-methods-field";
import { PublicPageChecklist, type ChecklistGroup } from "@/components/settings/public-page-checklist";
import { BIO_AS_TAGLINE_LENGTH, publicVisibility, type PublicVisibility, type VisibilityTarget } from "@/lib/public-visibility";
import { serviceAreaText } from "@/lib/service-area";
import { hasCabinet, visitsHomes } from "@/lib/practice-mode";

type PublicProfileSettingsTabProps = {
  value: ProfileSettings;
  saving?: boolean;
  canEdit?: boolean;
  /** Éditeur de page ouvert : l'adresse et les horaires s'y affichent ou s'y masquent. */
  sectionsInEditor?: boolean;
  /** Page en ligne, pour dire quelle section masquée cache une information. */
  page: Pick<PublicPageConfig, "sections">;
  cabinetAvailable: boolean;
  homeAvailable: boolean;
  hasOpeningHours: boolean;
  /** Ouvre le réglage qui empêche une information d'apparaître. */
  onOpen: (target: VisibilityTarget) => void;
  /** Rend vrai si l'enregistrement a réussi ; sinon la saisie reste en place. */
  onSave: (value: ProfileSettings) => Promise<boolean>;
  onDirtyChange?: (dirty: boolean) => void;
};

/**
 * Les champs de ce formulaire, et eux seuls : « Mon cabinet », dans une
 * autre section des Paramètres, enregistre les autres. Chacun n'envoie que les siens, pour ne pas
 * rétablir ce que l'autre vient d'enregistrer.
 */
export const PUBLIC_PROFILE_FIELDS = [
  "slug", "photo", "logo", "coverPicture", "tagline", "bio", "paymentMethods", "acceptedPayments", "website", "facebook", "instagram", "linkedin",
  "showPhonePublicly", "showAddressPublicly", "showHoursPublicly", "showSocialsPublicly", "showPaymentsPublicly",
] as const satisfies readonly (keyof ProfileSettings)[];

export type PublicProfileFields = Pick<ProfileSettings, (typeof PUBLIC_PROFILE_FIELDS)[number]>;

export function publicProfileFieldsOf(profile: ProfileSettings): PublicProfileFields {
  return Object.fromEntries(PUBLIC_PROFILE_FIELDS.map((key) => [key, profile[key]])) as PublicProfileFields;
}

const TARGET_LABELS: Record<VisibilityTarget, string> = {
  cabinet: "Compléter dans Mon cabinet",
  "booking-page": "Ouvrir Mise en page",
  availability: "Ouvrir Disponibilités",
  dashboard: "Ouvrir le tableau de bord",
};

const LINK_FIELDS = [
  { key: "website", label: "Site internet", placeholder: "https://…" },
  { key: "facebook", label: "Facebook", placeholder: "https://facebook.com/…" },
  { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/…" },
  { key: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/in/…" },
] as const;

const shortUrl = (value: string | null) => value?.trim().replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") ?? "";

export function PublicProfileSettingsTab({ value, saving = false, canEdit = true, sectionsInEditor = false, page, cabinetAvailable, homeAvailable, hasOpeningHours, onOpen, onSave, onDirtyChange }: PublicProfileSettingsTabProps) {
  const [draft, setDraft] = useState(value);
  // Groupes ouverts en modification ; les autres montrent leur résumé.
  const [open, setOpen] = useState<ReadonlySet<ChecklistGroup>>(new Set());
  const [slugError, setSlugError] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  const changes = PUBLIC_PROFILE_FIELDS.filter((key) => JSON.stringify(draft[key] || null) !== JSON.stringify(value[key] || null)).length;
  const dirty = changes > 0;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  // Un groupe vient de s'ouvrir : on va au champ demandé, déjà affiché.
  useEffect(() => {
    if (!focusId) return;
    const element = document.getElementById(focusId);
    if (!element) return;
    element.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    const field = element.matches("input, textarea, button") ? element : element.querySelector<HTMLElement>("input:not([type=file]), textarea, button, input[type=file]");
    field?.focus({ preventScroll: true });
  }, [focusId, open]);

  function setGroup(group: ChecklistGroup, isOpen: boolean) {
    setFocusId(null);
    setOpen((current) => {
      const next = new Set(current);
      if (isOpen) next.add(group);
      else next.delete(group);
      return next;
    });
  }

  function openAt(group: ChecklistGroup | null, id: string) {
    if (group) setGroup(group, true);
    setFocusId(id);
  }

  function update<K extends keyof ProfileSettings>(key: K, next: ProfileSettings[K]) {
    setDraft((current) => ({ ...current, [key]: next }));
  }

  function updateText<K extends keyof ProfileSettings>(key: K, next: string) {
    update(key, (next.trim() ? next : null) as ProfileSettings[K]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.slug) {
      setSlugError("Indiquez la fin de l’adresse : votre page en a besoin pour exister.");
      openAt("link", "public-slug");
      return;
    }
    setSlugError(null);
    if (await onSave(draft)) {
      setFocusId(null);
      setOpen(new Set());
    }
  }

  const cabinet = hasCabinet(draft.practiceMode);
  const homes = visitsHomes(draft.practiceMode);
  const shown = publicVisibility(draft, { page, cabinetAvailable, homeAvailable, hasOpeningHours });

  /** Le bouton qui mène au réglage en cause, quand il est ailleurs. */
  function fix(visibility: PublicVisibility, fallback?: VisibilityTarget): ReactNode {
    const target = visibility.target ?? (visibility.state === "hidden" ? fallback : undefined);
    if (!target || (target === "booking-page" && !sectionsInEditor)) return null;
    return <Button type="button" variant="secondary" onClick={() => onOpen(target)} icon={<ArrowRight aria-hidden="true" className="h-4 w-4" />}>{TARGET_LABELS[target]}</Button>;
  }

  const editButton = (group: ChecklistGroup, label: string) => open.has(group)
    ? <Button type="button" variant="secondary" onClick={() => setGroup(group, false)} icon={<Check aria-hidden="true" className="h-4 w-4" />}>Terminer</Button>
    : <Button type="button" variant="secondary" onClick={() => setGroup(group, true)} icon={<Pencil aria-hidden="true" className="h-4 w-4" />}>{label}</Button>;

  const fullName = `${draft.firstName} ${draft.lastName}`.trim();
  const accessLines = [
    draft.cabinetInstructions?.trim() ? `Accès : ${draft.cabinetInstructions.trim()}` : "",
    draft.parkingInformation?.trim() ? `Stationnement : ${draft.parkingInformation.trim()}` : "",
    draft.accessibilityInformation?.trim() ? `Accessibilité : ${draft.accessibilityInformation.trim()}` : "",
  ].filter(Boolean);
  const socials = LINK_FIELDS.filter((field) => field.key !== "website" && draft[field.key]?.trim());
  const area = draft.serviceAreaLabel ? serviceAreaText({ label: draft.serviceAreaLabel, radiusKm: draft.serviceAreaRadiusKm }) : "";

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {!canEdit ? (
        <div role="status" className="rounded-2xl border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm font-bold text-animeo-warning">Vous n’avez pas la permission de modifier les paramètres publics. Contactez un administrateur.</div>
      ) : null}
      <fieldset disabled={!canEdit} className="min-w-0 space-y-4 disabled:opacity-60">
        <PublicPageChecklist profile={draft} onOpenCabinet={() => onOpen("cabinet")} onOpenField={openAt} />

        <BookingLinkCard
          slug={draft.slug}
          savedSlug={value.slug}
          editing={open.has("link")}
          error={slugError}
          onEdit={(next) => { setSlugError(null); setGroup("link", next); }}
          onSlugChange={(next) => { setSlugError(null); update("slug", next); }}
        />

        <SettingsBlock id="public-presentation" icon={UserRound} title="Votre présentation" description="Ce que vos clients lisent en arrivant sur votre page.">
          <InfoList>
            <InfoRow
              icon={UserRound}
              label="Nom et métier"
              value={<>{[fullName, draft.profession.trim()].filter(Boolean).join(" · ")}{draft.company.trim() ? <span className="block">Entreprise : {draft.company.trim()}</span> : <span className="block text-animeo-muted">Pas de nom d’entreprise : seul votre nom est affiché.</span>}</>}
              action={<Button type="button" variant="secondary" onClick={() => onOpen("cabinet")} icon={<ArrowRight aria-hidden="true" className="h-4 w-4" />}>Modifier dans Mon cabinet</Button>}
            />
            <InfoRow icon={Images} label="Photo et logo" value={<span className="text-animeo-muted">La photo ronde près de votre nom. Le logo, facultatif, s’affiche en petit à côté.</span>}>
              <div className="grid gap-5 sm:grid-cols-2">
                <div id="public-photo"><ImagePicker label="Photo" name="la photo" value={draft.photo} onChange={(next) => update("photo", next)} onRemove={() => update("photo", "")} /></div>
                <ImagePicker label="Logo (facultatif)" name="le logo" value={draft.logo} onChange={(next) => update("logo", next)} onRemove={() => update("logo", "")} shape="square" />
              </div>
            </InfoRow>
            <InfoRow
              icon={MessageSquareQuote}
              label="Phrase d’accroche"
              value={open.has("texts") ? <span className="text-animeo-muted">Une phrase, juste sous votre nom.</span> : draft.tagline?.trim() ? `« ${draft.tagline.trim()} »` : ""}
              action={editButton("texts", "Modifier les textes")}
            >
              {open.has("texts") ? (
                <Field id="public-tagline" label="Phrase d’accroche" hint={`${(draft.tagline ?? "").length} caractères sur ${BIO_AS_TAGLINE_LENGTH}. Ex. « Ostéopathe animalier diplômée et certifiée ».`}>
                  <input id="public-tagline" value={draft.tagline ?? ""} onChange={(event) => updateText("tagline", event.target.value)} className={inputClassName} maxLength={BIO_AS_TAGLINE_LENGTH} aria-describedby={fieldDescribedBy("public-tagline", { hasHint: true })} />
                </Field>
              ) : null}
            </InfoRow>
            <InfoRow
              icon={FileText}
              label="Présentation"
              value={open.has("texts") ? <span className="text-animeo-muted">Quelques lignes sur votre parcours et votre approche.</span> : draft.bio.trim() ? <span className="line-clamp-3 whitespace-pre-line">{draft.bio.trim()}</span> : ""}
              visibility={shown.bio}
              action={fix(shown.bio)}
            >
              {open.has("texts") ? (
                <Field id="public-bio" label="Présentation" hint="Affichée dans la partie « À propos » de votre page.">
                  <textarea id="public-bio" value={draft.bio} onChange={(event) => update("bio", event.target.value)} className={textareaClassName} aria-describedby={fieldDescribedBy("public-bio", { hasHint: true })} />
                </Field>
              ) : null}
            </InfoRow>
          </InfoList>
        </SettingsBlock>

        <CoverField value={draft.coverPicture ?? ""} onChange={(next) => update("coverPicture", next)} />

        <SettingsBlock id="public-practical" icon={MapPinned} title="Coordonnées et infos pratiques" description="Reprises de « Mon cabinet » et de vos disponibilités : rien à ressaisir ici.">
          <InfoList>
            <InfoRow icon={Phone} label="Téléphone" value={draft.phone.trim()} visibility={shown.phone} action={<>{fix(shown.phone)}<Toggle checked={draft.showPhonePublicly} onChange={(checked) => update("showPhonePublicly", checked)} label="Afficher mon téléphone" /></>} />
            <InfoRow icon={Mail} label="E-mail" value={draft.email.trim()} visibility={shown.email} action={fix(shown.email)} />
            {cabinet ? (
              <>
                <InfoRow
                  icon={MapPin}
                  label="Adresse du cabinet"
                  value={[draft.address.trim(), [draft.postalCode.trim(), draft.city.trim()].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
                  visibility={shown.address}
                  action={<>{fix(shown.address, "booking-page")}{sectionsInEditor ? null : <Toggle checked={draft.showAddressPublicly} onChange={(checked) => update("showAddressPublicly", checked)} label="Afficher l’adresse du cabinet" />}</>}
                />
                <InfoRow icon={Car} label="Accès, stationnement, accessibilité" value={accessLines.length > 0 ? accessLines.map((line) => <span key={line} className="block">{line}</span>) : ""} visibility={shown.access} action={fix(shown.access, "booking-page")} />
              </>
            ) : null}
            {homes ? <InfoRow icon={MapPinned} label="Secteur d’intervention" value={area} visibility={shown.area} action={fix(shown.area)} /> : null}
            {cabinet ? null : (
              <InfoRow icon={Lock} label="Point de départ de vos trajets" value={<span>Privé : jamais affiché à vos clients.</span>} action={<Button type="button" variant="secondary" onClick={() => onOpen("cabinet")} icon={<ArrowRight aria-hidden="true" className="h-4 w-4" />}>Modifier dans Mon cabinet</Button>} />
            )}
            <InfoRow
              icon={Clock}
              label="Horaires"
              value={hasOpeningHours ? "Vos jours et heures de « Disponibilités »" : ""}
              visibility={shown.hours}
              action={<>{fix(shown.hours, "booking-page")}{sectionsInEditor ? null : <Toggle checked={draft.showHoursPublicly} onChange={(checked) => update("showHoursPublicly", checked)} label="Afficher mes horaires" />}</>}
            />
          </InfoList>
          {sectionsInEditor ? <p className="mt-4 flex items-start gap-2 text-xs text-animeo-muted"><PanelsTopLeft aria-hidden="true" className="mt-px h-4 w-4 shrink-0" />L’adresse et les horaires s’affichent ou se masquent dans « Mise en page », avec l’œil de leur section.</p> : null}
        </SettingsBlock>

        <PaymentMethodsField
          methods={draft.paymentMethods}
          note={draft.acceptedPayments ?? ""}
          shown={draft.showPaymentsPublicly}
          visibility={shown.payments}
          visibilityAction={fix(shown.payments)}
          editing={open.has("payments")}
          onEdit={(next) => setGroup("payments", next)}
          onMethodsChange={(next) => update("paymentMethods", next)}
          onNoteChange={(next) => updateText("acceptedPayments", next)}
          onShownChange={(next) => update("showPaymentsPublicly", next)}
        />

        <SettingsBlock id="public-links" icon={Share2} title="Site et réseaux" description="Facultatif : pour les clients qui veulent en savoir plus." action={editButton("links", "Modifier les liens")}>
          <InfoList>
            <InfoRow icon={Globe} label="Site internet" value={shortUrl(draft.website)} visibility={shown.website} action={fix(shown.website)} />
            <InfoRow icon={Share2} label="Réseaux" value={socials.map((field) => field.label).join(", ")} visibility={shown.socials} />
          </InfoList>
          {open.has("links") ? (
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {LINK_FIELDS.map((field) => (
                <Field key={field.key} label={field.label}>
                  <input id={`public-${field.key}`} type="text" inputMode="url" autoComplete="url" value={draft[field.key] ?? ""} onChange={(event) => updateText(field.key, event.target.value)} className={inputClassName} placeholder={field.placeholder} />
                </Field>
              ))}
            </div>
          ) : null}
          <div className="mt-4"><Toggle checked={draft.showSocialsPublicly} onChange={(checked) => update("showSocialsPublicly", checked)} label="Afficher mon site et mes réseaux" /></div>
        </SettingsBlock>

        <SaveBar
          changes={changes}
          saving={saving}
          label="Enregistrer les informations publiques"
          hint="Visible aussitôt par vos clients."
          statusTestId="public-dirty-status"
          onCancel={() => { setDraft(value); setSlugError(null); setFocusId(null); setOpen(new Set()); }}
        />
      </fieldset>
    </form>
  );
}
