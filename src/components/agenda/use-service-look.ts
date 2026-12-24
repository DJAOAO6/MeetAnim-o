"use client";

import { useCallback, useMemo, type CSSProperties } from "react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useServiceColors } from "@/components/theme/dashboard-theme-provider";
import { solidColor } from "@/lib/place-colors";

/**
 * Le fond d'un rendez-vous confirmé selon sa prestation, quand le compte lui a
 * choisi une couleur ; sinon rien, et la couleur du lieu reste. Un rendez-vous
 * ne garde que le nom de sa prestation : c'est lui qui la retrouve.
 */
export function useServiceLook(): (serviceName: string | undefined) => CSSProperties | undefined {
  const { services } = useAppointments();
  const { serviceColors } = useServiceColors();
  const looks = useMemo(() => new Map(services.flatMap((service) => {
    const color = serviceColors[service.id];
    return color ? [[service.name, { backgroundColor: solidColor(color) }] as const] : [];
  })), [services, serviceColors]);
  return useCallback((serviceName) => (serviceName ? looks.get(serviceName) : undefined), [looks]);
}
