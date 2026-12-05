import type { HTMLAttributes } from "react";

type CardProps = HTMLAttributes<HTMLDivElement>;

export function Card({ className = "", ...props }: CardProps) {
  return (
    <div
      className={`rounded-[var(--theme-card-radius,18px)] border border-animeo-border bg-white ${className}`}
      {...props}
    />
  );
}
