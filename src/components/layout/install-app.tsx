"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Modal } from "@/components/ui/modal";
import { useHandheld } from "@/components/ui/use-handheld";

/** Android et Chrome : l'installation proposée par le navigateur, gardée pour notre bouton. */
type InstallPrompt = Event & { prompt: () => Promise<unknown> };

const STANDALONE_QUERY = "(display-mode: standalone)";
const listeners = new Set<() => void>();
let prompt: InstallPrompt | null = null;
let installed = false;

function changed() { listeners.forEach((listener) => listener()); }

// L'événement arrive une seule fois, avant que « Plus » soit ouvert.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); prompt = event as InstallPrompt; changed(); });
  window.addEventListener("appinstalled", () => { prompt = null; installed = true; changed(); });
}

function subscribe(listener: () => void) {
  const query = window.matchMedia(STANDALONE_QUERY);
  listeners.add(listener);
  query.addEventListener("change", listener);
  return () => { listeners.delete(listener); query.removeEventListener("change", listener); };
}

/** Déjà ouverte depuis l'écran d'accueil (`navigator.standalone` : iPhone et iPad). */
const isInstalled = () => installed || window.matchMedia(STANDALONE_QUERY).matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Un iPad se présente comme un Mac ; seul l'écran tactile le trahit. */
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * « Installer l'application » : proposé au doigt, tant qu'elle ne l'est pas.
 * Le navigateur sait installer lui-même : il le fait. Sinon (iPhone, iPad),
 * la marche à suivre, en trois gestes.
 */
export function useInstallApp(): { available: boolean; install: () => void; guide: ReactNode } {
  const handheld = useHandheld();
  const done = useSyncExternalStore(subscribe, isInstalled, () => true);
  const [guideOpen, setGuideOpen] = useState(false);

  function install() {
    if (!prompt) { setGuideOpen(true); return; }
    const current = prompt;
    // Une proposition ne sert qu'une fois ; refusée, la marche à suivre prend le relais.
    prompt = null;
    current.prompt().catch(() => setGuideOpen(true));
  }

  return { available: handheld && !done, install, guide: guideOpen ? <InstallGuide onClose={() => setGuideOpen(false)} /> : null };
}

function InstallGuide({ onClose }: { onClose: () => void }) {
  // Espaces insécables dans les guillemets : « ⋮ » ne se coupe pas en fin de ligne.
  const steps = isApple()
    ? ["Dans Safari, touchez « Partager ». S’il n’est pas visible, il est dans le menu « ••• ».", "Faites défiler, puis touchez « Sur l’écran d’accueil ».", "Touchez « Ajouter »."]
    : ["Ouvrez le menu du navigateur, en général « ⋮ ».", "Touchez « Installer l’application » ou « Ajouter à l’écran d’accueil ».", "Confirmez."];
  return (
    <Modal title="Installer l’application" onClose={onClose} size="sm">
      <p className="text-[15px] text-animeo-text">1002 Pattes s’ouvrira en plein écran, depuis son icône.</p>
      <ol className="mt-4 space-y-3">
        {steps.map((step, index) => (
          <li key={step} className="flex items-start gap-3 text-[15px] text-animeo-dark">
            <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-animeo-soft text-sm font-bold">{index + 1}</span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-animeo-muted">La première fois, il peut être nécessaire de vous reconnecter.</p>
    </Modal>
  );
}
