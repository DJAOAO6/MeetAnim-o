"use client";

/**
 * Interrupteur sobre (refonte des fenêtres) : une piste de 24 px dans une
 * cible de 44 px. Le libellé est posé à côté, ou donné par `label` quand il
 * ne se lit pas seul (« Ouvert le mardi »).
 */
export function Switch({ checked, onChange, label, labelledBy, disabled = false }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  labelledBy?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className={`relative inline-flex h-6 w-10 rounded-full transition ${checked ? "bg-animeo" : "bg-animeo-subtle"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-[left] ${checked ? "left-[18px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}
