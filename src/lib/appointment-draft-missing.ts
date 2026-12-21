/** Une information sans laquelle le rendez-vous ne peut pas être créé. */
export type AppointmentPart = "client" | "animal" | "service" | "date" | "start" | "address";

type DraftFields = {
  clientName: string;
  animalName: string;
  serviceName: string;
  date: string;
  start: string;
  place: "cabinet" | "home" | "tour";
  addressLine: string;
};

/** Ce qui manque, dans l'ordre du formulaire. Mêmes règles que son enregistrement. */
export function missingAppointmentParts(draft: DraftFields): AppointmentPart[] {
  const missing: AppointmentPart[] = [];
  if (!draft.clientName.trim()) missing.push("client");
  if (!draft.animalName.trim()) missing.push("animal");
  if (!draft.serviceName.trim()) missing.push("service");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) missing.push("date");
  if (!/^\d{2}:\d{2}$/.test(draft.start)) missing.push("start");
  if (draft.place !== "cabinet" && !draft.addressLine.trim()) missing.push("address");
  return missing;
}

/** Identifiant de la section du formulaire où se saisit chaque information. */
export function appointmentPartId(part: AppointmentPart): string {
  if (part === "client" || part === "animal") return "appointment-part-client";
  if (part === "service") return "appointment-part-service";
  if (part === "date" || part === "start") return "appointment-part-when";
  return "appointment-part-place";
}
