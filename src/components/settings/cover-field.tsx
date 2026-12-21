"use client";

import Image from "next/image";
import { Image as ImageIcon, Monitor, Smartphone } from "lucide-react";
import { ImageActions, isImageSource, useImageFile } from "@/components/settings/settings-fields";
import { InfoNote, SettingsBlock } from "@/components/settings/settings-blocks";

/** Les proportions du bandeau réel (booking-cover) : 1440 × 176 et 390 × 112. */
const FORMATS = [
  { id: "desktop", label: "Sur ordinateur", icon: Monitor, className: "aspect-[1440/176] w-full" },
  { id: "phone", label: "Sur téléphone", icon: Smartphone, className: "aspect-[564/162] w-full max-w-64" },
] as const;

/** Photo de couverture, montrée aux proportions exactes du bandeau : le client n'en voit que ce qui apparaît ici. */
export function CoverField({ value, onChange }: { value: string; onChange: (value: string | null) => void }) {
  const { error, preparing, handleFile } = useImageFile(onChange);
  const hasImage = isImageSource(value);

  return (
    <SettingsBlock id="public-cover" icon={ImageIcon} title="Photo de couverture" description="Le bandeau tout en haut de votre page, derrière votre nom." action={<ImageActions name="la photo de couverture" hasImage={hasImage} preparing={preparing} onFile={handleFile} onRemove={() => onChange(null)} />}>
      {error ? <p role="alert" className="mb-3 text-sm font-semibold text-animeo-danger">{error}</p> : null}
      {hasImage ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-end">
          {FORMATS.map((format) => (
            <figure key={format.id}>
              <div className={`relative overflow-hidden rounded-lg border border-animeo-border bg-animeo-bg ${format.className}`} data-testid={`cover-${format.id}`}>
                <Image src={value} alt="" fill unoptimized className="object-cover" />
              </div>
              <figcaption className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-animeo-muted"><format.icon aria-hidden="true" className="h-3.5 w-3.5" />{format.label}</figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-animeo-border-strong bg-animeo-bg px-4 py-5 text-sm text-animeo-text">Sans photo, votre page montre une illustration avec les animaux que vous soignez.</p>
      )}
      <div className="mt-4">
        <InfoNote>Le bandeau est très large et peu haut : seul le milieu de la photo se voit. Une photo en largeur, avec le sujet au centre, rend mieux.</InfoNote>
      </div>
    </SettingsBlock>
  );
}
