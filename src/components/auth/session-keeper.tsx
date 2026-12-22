"use client";

import { useEffect } from "react";

/** Session à prolonger (au plus une fois par jour) : fait en silence, un échec attendra la prochaine visite. */
export function SessionKeeper({ due }: { due: boolean }) {
  useEffect(() => {
    if (due) void fetch("/api/session", { method: "POST" }).catch(() => {});
  }, [due]);
  return null;
}
