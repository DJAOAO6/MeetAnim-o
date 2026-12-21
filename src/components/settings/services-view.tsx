"use client";

import { useState } from "react";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { PageHeader } from "@/components/layout/page-header";
import { ServicesSettingsTab } from "@/components/settings/services-settings-tab";
import type { ServiceSettings } from "@/data/settings";
import type { PracticeMode } from "@/lib/practice-mode";
import { hasPermission } from "@/lib/auth/permissions";
import { deleteServiceAction, saveServiceAction } from "@/lib/services-actions";
import { notify } from "@/lib/notify";

type ServicesViewProps = {
  initialServices: ServiceSettings[];
  zoneNames: string[];
  /** Délai général des relances, en clair. */
  generalDelay: string;
  /** Garde la liste à jour quand on change de rubrique. */
  onServicesChange?: (services: ServiceSettings[]) => void;
  defaultDuration: number;
  practiceMode: PracticeMode;
  /** Dans les Paramètres : leur titre de page suffit, pas de second en-tête. */
  embedded?: boolean;
};

const UNREACHABLE = "Connexion impossible. Votre saisie est gardée : réessayez dans un instant.";

export function ServicesView({ initialServices, zoneNames, generalDelay, defaultDuration, practiceMode, onServicesChange, embedded = false }: ServicesViewProps) {
  const currentUser = useCurrentUser();
  const canManagePublicSettings = hasPermission(currentUser, "MANAGE_PUBLIC_SETTINGS");
  const [services, setLocalServices] = useState<ServiceSettings[]>(initialServices);
  const [saving, setSaving] = useState(false);

  function setServices(next: ServiceSettings[]) {
    setLocalServices(next);
    onServicesChange?.(next);
  }

  async function saveService(service: ServiceSettings): Promise<boolean> {
    const isNew = !service.id;
    setSaving(true);
    const result = await saveServiceAction(service).catch(() => ({ ok: false as const, error: UNREACHABLE }));
    setSaving(false);

    if (!result.ok) {
      notify.error(result.error);
      return false;
    }

    const exists = services.some((item) => item.id === result.service.id);
    setServices(exists ? services.map((item) => (item.id === result.service.id ? result.service : item)) : [result.service, ...services]);
    notify.success(isNew ? "Prestation créée" : "Prestation modifiée");
    return true;
  }

  async function toggleService(service: ServiceSettings) {
    const result = await saveServiceAction({ ...service, active: !service.active }).catch(() => ({ ok: false as const, error: UNREACHABLE }));
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setServices(services.map((item) => (item.id === result.service.id ? result.service : item)));
    notify.success(service.active ? "Prestation désactivée" : "Prestation activée");
  }

  async function removeService(service: ServiceSettings) {
    const result = await deleteServiceAction(service.id).catch(() => ({ ok: false as const, error: UNREACHABLE }));
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setServices(services.filter((item) => item.id !== service.id));
    notify.success("Prestation supprimée");
  }

  return (
    <>
      {embedded ? null : (
        <PageHeader
          title="Prestations"
          description="Configurez vos prestations, vos tarifs et les frais de déplacement appliqués aux consultations à domicile."
        />
      )}

      <ServicesSettingsTab services={services} practiceMode={practiceMode} zoneNames={zoneNames} generalDelay={generalDelay} defaultDuration={defaultDuration} saving={saving} canEdit={canManagePublicSettings} onSave={saveService} onToggle={toggleService} onDelete={removeService} />
    </>
  );
}
