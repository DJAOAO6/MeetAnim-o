"use client";

import { useState } from "react";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { PageHeader } from "@/components/layout/page-header";
import { ServicesSettingsTab } from "@/components/settings/services-settings-tab";
import { Toggle } from "@/components/settings/settings-fields";
import { Card } from "@/components/ui/card";
import { initialSettings, type ServiceSettings } from "@/data/settings";
import { visitsHomes, type PracticeMode } from "@/lib/practice-mode";
import { hasPermission } from "@/lib/auth/permissions";
import { deleteServiceAction, saveServiceAction } from "@/lib/services-actions";
import { notify } from "@/lib/notify";

type ServicesViewProps = {
  initialServices: ServiceSettings[];
  zoneNames: string[];
  defaultDuration: number;
  practiceMode: PracticeMode;
  /** Dans les Paramètres : leur titre de page suffit, pas de second en-tête. */
  embedded?: boolean;
};

// Le calcul kilométrique reste une préférence d'affichage locale (pas encore
// persistée en base) : elle ne détermine que quelles options sont proposées
// dans le formulaire d'une prestation, jamais les prix enregistrés.
let sessionKilometricFeesEnabled = initialSettings.kilometricFeesEnabled;

export function ServicesView({ initialServices, zoneNames, defaultDuration, practiceMode, embedded = false }: ServicesViewProps) {
  const currentUser = useCurrentUser();
  const canManagePublicSettings = hasPermission(currentUser, "MANAGE_PUBLIC_SETTINGS");
  const [services, setServices] = useState<ServiceSettings[]>(initialServices);
  const [kilometricFeesEnabled, setKilometricFeesEnabled] = useState(() => sessionKilometricFeesEnabled);
  const [saving, setSaving] = useState(false);

  async function saveService(service: ServiceSettings) {
    const isNew = !service.id;
    setSaving(true);
    const result = await saveServiceAction(service);
    setSaving(false);

    if (!result.ok) {
      notify.error(result.error);
      return;
    }

    setServices((current) => {
      const exists = current.some((item) => item.id === result.service.id);
      return exists ? current.map((item) => (item.id === result.service.id ? result.service : item)) : [result.service, ...current];
    });
    notify.success(isNew ? "Prestation créée" : "Prestation modifiée");
  }

  async function toggleService(service: ServiceSettings) {
    const result = await saveServiceAction({ ...service, active: !service.active });
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setServices((current) => current.map((item) => (item.id === result.service.id ? result.service : item)));
    notify.success(service.active ? "Prestation désactivée" : "Prestation activée");
  }

  async function removeService(service: ServiceSettings) {
    const result = await deleteServiceAction(service.id);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setServices((current) => current.filter((item) => item.id !== service.id));
    notify.success("Prestation supprimée");
  }

  function updateKilometricFeesEnabled(value: boolean) {
    sessionKilometricFeesEnabled = value;
    setKilometricFeesEnabled(value);
    notify.success(value ? "Frais kilométriques activés" : "Frais kilométriques désactivés");
  }

  return (
    <>
      {embedded ? null : (
        <PageHeader
          title="Prestations"
          description="Configurez vos prestations, vos tarifs et les frais de déplacement appliqués aux consultations à domicile."
        />
      )}

      <ServicesSettingsTab services={services} practiceMode={practiceMode} zoneNames={zoneNames} kilometricFeesEnabled={kilometricFeesEnabled} defaultDuration={defaultDuration} saving={saving} canEdit={canManagePublicSettings} onSave={saveService} onToggle={toggleService} onDelete={removeService} />

      {/* Options rares, sous le tableau (lot 5, A23). Sans domicile, pas de déplacement à facturer. */}
      {visitsHomes(practiceMode) ? (
        <Card className="mt-6 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-animeo-dark">Options</h3>
            <p className="mt-1 max-w-2xl text-sm text-animeo-muted">Frais au kilomètre : facturer le déplacement selon la distance plutôt qu’un montant fixe. Une fois activés, ils se choisissent dans chaque prestation.</p>
          </div>
          <Toggle checked={kilometricFeesEnabled} onChange={updateKilometricFeesEnabled} label={kilometricFeesEnabled ? "Activés" : "Désactivés"} ariaLabel="Frais kilométriques" disabled={!canManagePublicSettings} />
        </Card>
      ) : null}
    </>
  );
}
