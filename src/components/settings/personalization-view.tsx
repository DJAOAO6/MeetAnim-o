"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useDashboardTheme } from "@/components/theme/dashboard-theme-provider";
import { Card } from "@/components/ui/card";
import { NavigationBehaviourPanel } from "@/components/settings/navigation-behaviour-panel";
import { PersonalizationPreview } from "@/components/settings/personalization-preview";
import { PublicPageEditor } from "@/components/settings/public-page-editor";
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

export function AppearanceSettings({ profile, saving = false, canEdit = true, onSaveTheme }: {
  profile: ProfileSettings;
  saving?: boolean;
  canEdit?: boolean;
  onSaveTheme: (draft: ThemeDraft) => void;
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

export function BookingPageSettings({ canEdit, publicPage, publicProfessional }: {
  canEdit: boolean;
  publicPage: PublicPageState;
  publicProfessional: PublicProfessional | null;
}) {
  return canEdit && publicProfessional
    ? <PublicPageEditor initialState={publicPage} professional={publicProfessional} />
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
    <Card className="p-6">
      <h2 className="text-lg font-black text-animeo-dark">Blocs de l’accueil</h2>
      <p className="mt-2 max-w-xl text-sm leading-6 text-animeo-muted">
        Choisissez les blocs affichés sur votre accueil, leur ordre et leur largeur. La disposition est
        enregistrée pour votre compte : chaque professionnel du cabinet garde la sienne.
      </p>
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
    </Card>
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
    <Card className="p-6">
      <h2 id="new-request-animation-title" className="text-lg font-black text-animeo-dark">Annonce des nouvelles demandes</h2>
      <p className="mt-2 max-w-xl text-sm leading-6 text-animeo-muted">
        Quand un client demande un rendez-vous depuis votre page de réservation, le teckel 1002 Pattes traverse le haut de l’écran avec la demande. Un clic sur sa banderole l’ouvre. Éteint, la demande arrive toujours dans la cloche, sans animation. Réglage propre à votre compte.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Toggle checked={enabled} onChange={change} disabled={pending} label={enabled ? "Animation activée" : "Animation désactivée"} labelledBy="new-request-animation-title" />
        <Button type="button" variant="secondary" onClick={() => window.dispatchEvent(new Event(DOG_PREVIEW_EVENT))}>Voir l’animation</Button>
      </div>
    </Card>
  );
}
