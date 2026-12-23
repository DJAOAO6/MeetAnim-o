"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Dog, LayoutDashboard, UserRound } from "lucide-react";
import { useDashboardTheme } from "@/components/theme/dashboard-theme-provider";
import { Card } from "@/components/ui/card";
import { NavigationBehaviourPanel } from "@/components/settings/navigation-behaviour-panel";
import { PersonalizationPreview } from "@/components/settings/personalization-preview";
import { InfoNote, SettingsBlock } from "@/components/settings/settings-blocks";
import { PublicPageEditor, type EditorTarget } from "@/components/settings/public-page-editor";
import { ThemeColorsPanel, type ThemeDraft } from "@/components/settings/theme-colors-panel";
import type { DashboardThemeSettings } from "@/data/dashboard-theme";
import type { ProfileSettings } from "@/data/settings";
import type { PublicProfessional } from "@/data/public-booking";
import type { PublicPageState } from "@/lib/public-page-actions";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { Toggle } from "@/components/settings/settings-fields";
import { Button } from "@/components/ui/button";
import { DOG_PREVIEW_EVENT } from "@/components/notifications/running-dog-notification";
import { setNewRequestAnimationAction } from "@/lib/dashboard-layout-actions";
import { notify } from "@/lib/notify";

/**
 * L'ancienne « Personnalisation » découpée en trois sections des Paramètres
 * (refonte de décembre 2026) : elle cachait quatre sous-onglets dans un
 * onglet, un second niveau qu'on ne voyait pas.
 * - Apparence : le thème du logiciel, avec son aperçu ;
 * - Menu et accueil : le comportement du menu, les blocs de l'accueil et
 *   l'annonce des nouvelles demandes ;
 * - Mise en page : la page de réservation vue par les clients.
 */

function draftFromTheme(theme: DashboardThemeSettings): ThemeDraft {
  return {
    mode: theme.mode,
    palette: theme.palette,
    primaryColor: theme.primaryColor,
    secondaryColor: theme.secondaryColor,
    accentColor: theme.accentColor,
    displayOptions: theme.displayOptions,
  };
}

export function AppearanceSettings({ profile, saving = false, canEdit = true, onSaveTheme, onDirtyChange }: {
  profile: ProfileSettings;
  saving?: boolean;
  canEdit?: boolean;
  onSaveTheme: (draft: ThemeDraft) => void;
  /** Prévient la page : changer de rubrique demande alors confirmation. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { theme } = useDashboardTheme();
  const [draft, setDraft] = useState<ThemeDraft>(() => draftFromTheme(theme));

  // Le thème réel n'est relu du stockage local qu'après le premier rendu : à
  // cet instant précis, le brouillon ci-dessus est une copie des valeurs par
  // défaut, pas des réglages du professionnel. Sans cette remise à niveau, le
  // panneau affiche des réglages qui ne sont pas les siens — et « Enregistrer »
  // les écrit par-dessus les vrais.
  //
  // Une fois synchronisé, `theme` ne change plus que lorsque ce panneau
  // enregistre : une modification en cours n'est donc jamais écrasée.
  const [syncedTheme, setSyncedTheme] = useState(theme);
  if (syncedTheme !== theme) {
    setSyncedTheme(theme);
    setDraft(draftFromTheme(theme));
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(draftFromTheme(theme));
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  return (
    // grid-cols-1 : sans colonne déclarée sur téléphone, l'aperçu élargissait
    // toute la grille. Il vient à droite à partir de xl (lot 5, A24), sous
    // les réglages en dessous.
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 xl:order-1">
        <ThemeColorsPanel draft={draft} onChange={setDraft} saving={saving} canEdit={canEdit} dirty={dirty} onCancel={() => setDraft(draftFromTheme(theme))} onSave={() => onSaveTheme(draft)} />
      </div>
      <div className="min-w-0 xl:order-2">
        <PersonalizationPreview
          firstName={profile.firstName}
          mode={draft.mode}
          palette={draft.palette}
          primaryColor={draft.primaryColor}
          secondaryColor={draft.secondaryColor}
          accentColor={draft.accentColor}
          displayOptions={draft.displayOptions}
        />
      </div>
    </div>
  );
}

export function MenuAndHomeSettings() {
  return (
    <div className="space-y-6">
      <NavigationBehaviourPanel />
      <DashboardLayoutPanel />
      <NewRequestAnimationPanel />
    </div>
  );
}

export function BookingPageSettings({ canEdit, publicPage, publicProfessional, profile, onStateChange, onOpen }: {
  canEdit: boolean;
  publicPage: PublicPageState;
  publicProfessional: PublicProfessional | null;
  profile: ProfileSettings;
  onStateChange: (state: PublicPageState) => void;
  onOpen: (target: EditorTarget) => void;
}) {
  return canEdit && publicProfessional
    ? <PublicPageEditor initialState={publicPage} professional={publicProfessional} profile={profile} onStateChange={onStateChange} onOpen={onOpen} />
    : <Card className="p-5 text-sm font-bold text-animeo-dark">Vous n’avez pas la permission de modifier la page publique.</Card>;
}

/**
 * La disposition se règle sur le vrai accueil, pas ici : on déplace
 * ses blocs là où on les regarde, à leur taille réelle et avec leur contenu
 * réel. Ce panneau est le point d'entrée, pour que le réglage se trouve avec
 * les autres réglages.
 */
function DashboardLayoutPanel() {
  return (
    <SettingsBlock icon={LayoutDashboard} title="Blocs de l’accueil" description="Les blocs affichés sur votre accueil, leur ordre et leur largeur.">
      <InfoNote icon={UserRound}>Enregistré pour votre compte, sur tous vos appareils : chaque professionnel du cabinet garde sa disposition.</InfoNote>
      <ul className="mt-4 space-y-1.5 text-sm text-animeo-muted">
        <li>• Déplacez un bloc par sa poignée, à la souris, au doigt ou au clavier.</li>
        <li>• Réglez sa largeur de 1 à 4 colonnes, ou masquez-le.</li>
        <li>• Ajoutez les blocs masqués depuis le panneau du bas.</li>
        <li>• « Tout remettre d’origine » rétablit la disposition initiale si le résultat ne vous plaît pas.</li>
      </ul>
      <Link
        href="/dashboard?personnaliser=1"
        className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-animeo px-5 text-sm font-extrabold text-white transition hover:bg-animeo-hover"
      >
        Personnaliser mon accueil
      </Link>
    </SettingsBlock>
  );
}

/**
 * Le teckel qui traverse l'écran à chaque nouvelle demande de rendez-vous :
 * chacun choisit pour lui-même. Éteint, la demande arrive quand même — dans
 * la cloche et sur l'accueil —, sans animation.
 */
function NewRequestAnimationPanel() {
  const currentUser = useCurrentUser();
  const [enabled, setEnabled] = useState(currentUser?.newRequestAnimation ?? true);
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    setEnabled(next);
    startTransition(async () => {
      const result = await setNewRequestAnimationAction(next);
      if (!result.ok) {
        setEnabled(!next);
        notify.error(result.error);
        return;
      }
      notify.success(next ? "Le teckel annoncera vos nouvelles demandes." : "Nouvelles demandes annoncées sans animation.");
    });
  }

  return (
    <SettingsBlock id="new-request-animation" icon={Dog} title="Annonce des nouvelles demandes" description="Quand un client demande un rendez-vous, le teckel 1002 Pattes arrive avec sa banderole en haut de l’écran, s’arrête le temps de la lire, puis repart ; un clic sur sa banderole ouvre la demande. Éteint, elle arrive toujours dans la cloche.">
      <InfoNote icon={UserRound}>Réglage propre à votre compte, appliqué tout de suite.</InfoNote>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Toggle checked={enabled} onChange={change} disabled={pending} label={enabled ? "Animation activée" : "Animation désactivée"} labelledBy="new-request-animation-title" />
        <Button type="button" variant="secondary" onClick={() => window.dispatchEvent(new Event(DOG_PREVIEW_EVENT))}>Voir l’animation</Button>
      </div>
    </SettingsBlock>
  );
}
