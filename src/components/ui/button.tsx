"use client";

import type { ComponentProps, ReactNode } from "react";
import { actionIconElement } from "@/components/ui/action-icons";
import { buttonBaseClassName, buttonSizeClassName, buttonVariantClassName, type ButtonSize, type ButtonVariant } from "@/components/ui/button-styles";

export { buttonBaseClassName, buttonSizeClassName, buttonVariantClassName, type ButtonSize, type ButtonVariant } from "@/components/ui/button-styles";

type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /**
   * Icône posée à gauche du texte. Absente : celle de l'action, d'après le
   * libellé (voir action-icons) ; `null` : aucune icône.
   */
  icon?: ReactNode;
  /** Bouton secondaire qui tient un mode allumé (« Zones de tournée », un outil en cours) : il reste marqué. */
  active?: boolean;
  children: ReactNode;
};

export function Button({ variant = "primary", size = "md", icon, active = false, className = "", children, ...props }: ButtonProps) {
  // Actif : mêmes classes que le bouton à icône qui tient un panneau ouvert.
  const look = active && variant === "secondary" ? "border border-animeo bg-animeo-soft text-animeo-dark hover:bg-animeo-soft-strong" : buttonVariantClassName[variant];
  const shownIcon = icon === undefined && typeof children === "string" ? actionIconElement(children) : icon;
  return (
    <button {...props} className={`${buttonBaseClassName} ${look} ${buttonSizeClassName[size]} ${className}`}>
      {shownIcon}
      {children}
    </button>
  );
}
