"use client";

import Link from "next/link";
import { useState } from "react";
import { Building2, Car, ChevronRight, Clock, Copy, Globe, House, MailCheck, PawPrint, Pencil, Plus, Power, Stethoscope, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { ActionMenuButton, type ActionMenuItem } from "@/components/ui/action-menu";
import { Switch } from "@/components/ui/switch";
import { SectionTitle } from "@/components/settings/settings-fields";
import { ServiceModal } from "@/components/settings/service-modal";
import { hasCabinet, visitsHomes, type PracticeMode } from "@/lib/practice-mode";
import type { ServiceSettings } from "@/data/settings";

type ServicesSettingsTabProps = {
  services: ServiceSettings[];
  zoneNames: string[];
  generalDelay: string;
  practiceMode: PracticeMode;
  defaultDuration: number;
  saving: boolean;
  canEdit?: boolean;
  /** Rend vrai si l'enregistrement a réussi ; sinon la fenêtre garde la saisie. */
  onSave: (service: ServiceSettings) => Promise<boolean>;
  onToggle: (service: ServiceSettings) => void;
  onDelete: (service: ServiceSettings) => void;
};

type ModalState = { kind: "edit"; service: ServiceSettings } | { kind: "new"; template?: ServiceSettings } | null;

/**
 * Prestations (lot 5, A23) : un tableau où chaque prestation se compare
 * d'un coup d'œil — animaux, durée, prix au cabinet et à domicile,
 * déplacement, rappel, réservable en ligne. « — » : pas proposée à cet
 * endroit. Sur téléphone, une ligne par prestation.
 */
export function ServicesSettingsTab({ services, zoneNames, generalDelay, practiceMode, defaultDuration, saving, canEdit = true, onSave, onToggle, onDelete }: ServicesSettingsTabProps) {
  const [modal, setModal] = useState<ModalState>(null);
  const [deleting, setDeleting] = useState<ServiceSettings | null>(null);
  const showCabinet = hasCabinet(practiceMode);
  const showHome = visitsHomes(practiceMode);
  const online = services.filter((service) => service.active).length;
  const summary = services.length === 0 ? "aucune pour l’instant"
    : online === services.length ? (services.length === 1 ? "1, proposée en ligne" : `${services.length}, toutes proposées en ligne`)
      : `${services.length}, dont ${online} en ligne`;

  async function saveService(service: ServiceSettings) {
    if (await onSave(service)) setModal(null);
  }

  function menuItems(service: ServiceSettings, withToggle: boolean): ActionMenuItem[] {
    return [
      { label: "Modifier", icon: <Pencil aria-hidden="true" className="h-4 w-4" />, onSelect: () => setModal({ kind: "edit", service }) },
      ...(withToggle ? [{ label: service.active ? "Retirer de la réservation en ligne" : "Proposer en ligne", icon: <Power aria-hidden="true" className="h-4 w-4" />, onSelect: () => onToggle(service) }] : []),
      { label: "Dupliquer", icon: <Copy aria-hidden="true" className="h-4 w-4" />, onSelect: () => setModal({ kind: "new", template: { ...service, id: "", name: `${service.name} (copie)` } }) },
      { label: "Supprimer", icon: <Trash2 aria-hidden="true" className="h-4 w-4" />, destructive: true, onSelect: () => setDeleting(service) },
    ];
  }

  return (
    <>
      <SectionTitle
        icon={Stethoscope}
        title={`Prestations · ${summary}`}
        description="Un nouveau tarif vaut pour les prochaines réservations ; les rendez-vous passés gardent le leur."
        action={canEdit ? <Button type="button" onClick={() => setModal({ kind: "new" })} icon={<Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.75} />}>Nouvelle prestation</Button> : null}
      />

      {!canEdit ? (
        <div role="status" className="mb-5 rounded-2xl border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm font-bold text-animeo-warning">Vous n’avez pas la permission de modifier les prestations. Contactez un administrateur.</div>
      ) : null}

      <fieldset disabled={!canEdit} className="min-w-0 disabled:opacity-60">
        {services.length === 0 ? (
          <Card className="p-6 text-sm text-animeo-muted">Aucune prestation. Créez la première : elle apparaîtra sur votre page de réservation.</Card>
        ) : (
          <>
            {/* Grand écran : le tableau. En dessous de 1280 px, à côté du menu des réglages, il serait trop serré. */}
            <Card className="relative hidden overflow-x-auto xl:block" data-testid="services-table">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-animeo-border text-left text-xs font-medium text-animeo-muted">
                    <th scope="col" className="px-4 py-3 font-medium"><HeadLabel icon={Stethoscope}>Prestation</HeadLabel></th>
                    {showCabinet ? <th scope="col" className="px-2 py-3 text-right font-medium"><HeadLabel icon={Building2}>Cabinet</HeadLabel></th> : null}
                    {showHome ? <th scope="col" className="px-2 py-3 text-right font-medium"><HeadLabel icon={House}>Domicile</HeadLabel></th> : null}
                    {showHome ? <th scope="col" className="px-2 py-3 font-medium"><HeadLabel icon={Car}>Déplacement</HeadLabel></th> : null}
                    <th scope="col" className="px-2 py-3 font-medium"><HeadLabel icon={MailCheck}>Relance</HeadLabel></th>
                    <th scope="col" className="px-2 py-3 font-medium"><HeadLabel icon={Globe}>En ligne</HeadLabel></th>
                    <th scope="col" className="px-2 py-3"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {services.map((service) => (
                    <tr key={service.id} className="border-b border-animeo-border-soft last:border-0 hover:bg-animeo-surface-alt">
                      <th scope="row" className="px-4 py-2 text-left font-semibold">
                        {/* Le nom ouvre la prestation : toute la ligne n'est pas un bouton, pour que l'interrupteur et « ⋯ » restent distincts. */}
                        <button type="button" onClick={() => setModal({ kind: "edit", service })} className={`flex min-h-9 items-end text-left hover:underline ${service.active ? "text-animeo-dark" : "text-animeo-muted"}`}>
                          {service.name}
                        </button>
                        <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs font-normal text-animeo-muted">
                          <span className="inline-flex items-center gap-1 whitespace-nowrap"><Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{service.duration} min</span>
                          <span className="inline-flex items-start gap-1"><PawPrint aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />{service.animals.join(", ")}</span>
                        </span>
                      </th>
                      {showCabinet ? <PriceCell enabled={service.cabinetEnabled} price={service.cabinetPrice} /> : null}
                      {showHome ? <PriceCell enabled={service.homeEnabled} price={service.homePrice} /> : null}
                      {showHome ? <td className={`px-2 py-2 ${service.homeEnabled && service.travelFeesEnabled ? "text-animeo-dark" : "text-animeo-muted"}`}>{service.homeEnabled ? travelFeeLabel(service) : "—"}</td> : null}
                      <td className="px-2 py-2 text-animeo-dark">{reminderLabel(service)}</td>
                      <td className="px-2 py-1">
                        {/* Un état qu'on allume ou éteint : un interrupteur qui agit tout de suite. */}
                        <Switch checked={service.active} onChange={() => onToggle(service)} label={`Prestation ${service.name} active`} />
                      </td>
                      <td className="px-2 py-1">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" aria-label={`Modifier : ${service.name}`} onClick={() => setModal({ kind: "edit", service })} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-animeo-dark transition hover:bg-animeo-soft">
                            <Pencil aria-hidden="true" className="h-4 w-4 text-animeo max-2xl:hidden" />Modifier
                          </button>
                          <ActionMenuButton label={`Actions : ${service.name}`} items={menuItems(service, false)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            {/* Téléphone et tablette : une ligne par prestation. */}
            <Card className="divide-y divide-animeo-border-soft overflow-hidden xl:hidden" data-testid="services-list">
              {services.map((service) => (
                <div key={service.id} className="flex items-center gap-1 pr-1">
                  <button type="button" onClick={() => setModal({ kind: "edit", service })} className="flex min-w-0 flex-1 items-center gap-2 px-4 py-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={`font-semibold ${service.active ? "text-animeo-dark" : "text-animeo-muted"}`}>{service.name}</span>
                        {service.active ? null : <span className="rounded-md bg-animeo-surface-alt px-1.5 py-0.5 text-xs text-animeo-muted">Pas en ligne</span>}
                      </span>
                      <span className="mt-0.5 block text-xs text-animeo-muted">{[service.animals.join(", "), `${service.duration} min`, service.suggestedReminder === "Aucun" ? "sans relance" : service.suggestedReminder === "Délai général" ? null : `relance ${service.suggestedReminder}`].filter(Boolean).join(" · ")}</span>
                      <span className="mt-0.5 block text-sm text-animeo-dark">{phonePrices(service, showCabinet, showHome)}</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-subtle" />
                  </button>
                  <ActionMenuButton label={`Actions : ${service.name}`} items={menuItems(service, true)} sheetTitle={service.name} />
                </div>
              ))}
            </Card>
          </>
        )}
      </fieldset>

      {deleting ? (
        <ConfirmModal
          title="Supprimer cette prestation ?"
          message={`« ${deleting.name} » ne sera plus proposée, ni sur votre page de réservation ni dans vos rendez-vous. Les rendez-vous déjà enregistrés gardent leur intitulé et leur prix.`}
          confirmLabel="Supprimer"
          onConfirm={() => { onDelete(deleting); setDeleting(null); }}
          onClose={() => setDeleting(null)}
        />
      ) : null}

      {modal ? (
        <ServiceModal
          service={modal.kind === "edit" ? modal.service : undefined}
          template={modal.kind === "new" ? modal.template : undefined}
          practiceMode={practiceMode}
          zoneNames={zoneNames}
          generalDelay={generalDelay}
          defaultDuration={defaultDuration}
          saving={saving}
          onClose={() => setModal(null)}
          onSave={saveService}
        />
      ) : null}
    </>
  );
}

export function ServicesSettingsShortcut() {
  return (
    <>
      <SectionTitle title="Prestations" description="La gestion des prestations et des frais de déplacement dispose maintenant de sa propre page." />
      <Card className="p-5 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-black text-animeo-dark">Gérez vos prestations au même endroit</h3>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-animeo-muted">Durées, espèces, tarifs Cabinet et Domicile, rappels conseillés et frais de déplacement sont regroupés sur la page Prestations.</p>
          </div>
          <Link href="/dashboard/prestations" className="inline-flex shrink-0 items-center justify-center rounded-2xl bg-animeo px-5 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-animeo-hover">Gérer mes prestations</Link>
        </div>
      </Card>
    </>
  );
}

function HeadLabel({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Icon aria-hidden="true" className="h-3.5 w-3.5 text-animeo" />{children}</span>;
}

function reminderLabel(service: ServiceSettings) {
  return service.suggestedReminder === "Aucun" ? "Aucune" : service.suggestedReminder;
}

function PriceCell({ enabled, price }: { enabled: boolean; price: number }) {
  return <td className={`px-2 py-2 text-right tabular-nums ${enabled ? "text-animeo-dark" : "text-animeo-muted"}`}>{enabled ? `${formatNumber(price, 2)} €` : <><span aria-hidden="true">—</span><span className="sr-only">Non proposée</span></>}</td>;
}

function phonePrices(service: ServiceSettings, showCabinet: boolean, showHome: boolean) {
  const parts: string[] = [];
  if (showCabinet && service.cabinetEnabled) parts.push(`Cabinet ${formatNumber(service.cabinetPrice, 2)} €`);
  if (showHome && service.homeEnabled) {
    const fee = !service.travelFeesEnabled ? "" : service.travelFeeMode === "zone" ? " + déplacement selon le secteur" : ` + ${travelFeeLabel(service).replace(" fixes", "")}`;
    parts.push(`Domicile ${formatNumber(service.homePrice, 2)} €${fee}`);
  }
  return parts.join(" · ") || "Aucun lieu proposé";
}

function travelFeeLabel(service: ServiceSettings) {
  if (!service.travelFeesEnabled) return "Aucun";
  if (service.travelFeeMode === "fixed") return `${formatNumber(service.fixedTravelFee)} € fixes`;
  if (service.travelFeeMode === "zone") return "Selon le secteur";
  // Indicatif : ni affiché au client, ni ajouté au prix.
  return `${formatNumber(service.kilometricRate, 2)} €/km, non affiché`;
}

function formatNumber(value: number, digits = 0) {
  return new Intl.NumberFormat("fr-FR", { minimumFractionDigits: value % 1 === 0 ? 0 : digits, maximumFractionDigits: digits }).format(value);
}
