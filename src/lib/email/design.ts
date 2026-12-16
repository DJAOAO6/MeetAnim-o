/**
 * Mise en page des e-mails, dans la même famille que la page de réservation :
 * mêmes couleurs, identité du professionnel, date en évidence. Pas de
 * bannière (décision de Loïc, 15 décembre 2026).
 *
 * Tableaux et styles en ligne seulement : c'est ce que Gmail, Outlook et les
 * webmails affichent de façon fiable. Pas de SVG ni d'image en data: (Gmail
 * les retire) : la photo et le logo sont des images servies par nous, et
 * l'e-mail reste complet si elles sont bloquées.
 */

export type EmailTheme = {
  primary: string;
  background: string;
  tint: string;
  line: string;
  ink: string;
};

/** Le professionnel, tel que ses clients le reconnaissent. */
export type EmailIdentity = {
  /** « Pauline Faucillon » */
  name: string;
  /** « Ostéopathe animalier · PF Ostéo Animale » */
  subtitle: string;
  /** Adresse https de sa photo ; vide : ses initiales. */
  photoUrl: string;
  initials: string;
  theme: EmailTheme;
};

export const PLATFORM_THEME: EmailTheme = {
  primary: "#a9531c",
  background: "#faf5ed",
  tint: "#f5ebe0",
  line: "#f1e3d5",
  ink: "#3a261a",
};

const TEXT = "#1f2933";
const MUTED = "#5b6672";
const FONT = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const TABLE = `role="presentation" cellpadding="0" cellspacing="0" border="0"`;
const RESET = "border-collapse:separate;border-spacing:0;";

/**
 * Les gabarits interpolent des valeurs saisies sur le formulaire public ou
 * par le professionnel : toujours échappées avant d'entrer dans le HTML.
 */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** « 14:00 » → « 14 h », « 09:30 » → « 9 h 30 ». Autre chose : inchangé. */
export function timeLabel(time: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return time;
  return match[2] === "00" ? `${Number(match[1])} h` : `${Number(match[1])} h ${match[2]}`;
}

export type StatusTone = "pending" | "success" | "info" | "stopped";

const STATUS: Record<Exclude<StatusTone, "info">, { color: string; background: string }> = {
  pending: { color: "#7d500f", background: "#fff3df" },
  success: { color: "#2b5f3c", background: "#e6f4ea" },
  stopped: { color: "#9a382d", background: "#fbe7e4" },
};

export type LayoutOptions = {
  /** Texte affiché par les messageries sous l'objet, jamais visible dans le corps. */
  preheader: string;
  title: string;
  body: string;
  footer: string;
  status?: { tone: StatusTone; label: string };
  /** Présent : e-mail au nom du professionnel. Absent : e-mail de 1002 Pattes. */
  identity?: EmailIdentity;
};

export function layout({ preheader, title, body, footer, status, identity }: LayoutOptions): string {
  const theme = identity?.theme ?? PLATFORM_THEME;
  const pill = status
    ? status.tone === "info" ? { color: theme.primary, background: theme.tint } : STATUS[status.tone]
    : null;

  // Le rond des initiales, toujours là : la photo se pose dessus. Si elle ne
  // s'affiche pas (images bloquées, WebP dans l'ancien Outlook), son texte de
  // remplacement, ce sont les initiales, mises en forme comme le rond : le
  // client reconnaît quand même le professionnel (décision de Loïc, 16
  // décembre 2026).
  const initialsStyle = `color:${theme.primary};font-family:${FONT};font-size:18px;line-height:56px;font-weight:700;text-align:center;`;
  const photo = identity
    ? `<table ${TABLE} style="${RESET}"><tr><td width="56" height="56" align="center" valign="middle" style="width:56px;height:56px;border-radius:28px;background:${theme.tint};${initialsStyle}">${identity.photoUrl
      ? `<img src="${escapeHtml(identity.photoUrl)}" width="56" height="56" alt="${escapeHtml(identity.initials)}" style="display:block;border:0;width:56px;height:56px;border-radius:28px;background:${theme.tint};${initialsStyle}">`
      : escapeHtml(identity.initials)}</td></tr></table>`
    : "";
  const header = identity
    ? `<tr><td style="padding:28px 28px 0;"><table ${TABLE} style="${RESET}"><tr>
              <td width="56" valign="middle" style="width:56px;">${photo}</td>
              <td valign="middle" style="padding-left:14px;font-family:${FONT};">
                <div style="font-size:17px;line-height:1.3;font-weight:700;color:${theme.ink};">${escapeHtml(identity.name)}</div>
                <div style="font-size:14px;line-height:1.4;color:${MUTED};">${escapeHtml(identity.subtitle)}</div>
              </td></tr></table></td></tr>`
    // Logo bloqué : « 1002 Pattes » s'écrit à sa place, en gras, dans sa couleur.
    : `<tr><td style="padding:28px 28px 0;"><img src="${appUrl()}/1002-pattes-logo.png" width="102" height="60" alt="1002 Pattes" style="display:block;border:0;width:102px;height:60px;color:${PLATFORM_THEME.primary};font-family:${FONT};font-size:15px;line-height:1.3;font-weight:700;"></td></tr>`;

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${theme.background};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<table ${TABLE} width="100%" style="${RESET}width:100%;background:${theme.background};"><tr><td align="center" style="padding:28px 12px;">
  <table ${TABLE} width="100%" style="${RESET}width:100%;max-width:600px;">
    <tr><td style="background:#ffffff;border:1px solid ${theme.line};border-radius:18px;overflow:hidden;">
      <table ${TABLE} width="100%" style="${RESET}width:100%;">
        ${header}
        <tr><td style="padding:22px 28px 28px;font-family:${FONT};font-size:16px;line-height:1.55;color:${TEXT};">
          ${pill && status ? `<table ${TABLE} style="${RESET}margin:0 0 12px;"><tr><td style="padding:5px 12px;border-radius:14px;background:${pill.background};color:${pill.color};font-family:${FONT};font-size:14px;line-height:1.3;font-weight:600;">${escapeHtml(status.label)}</td></tr></table>` : ""}
          <h1 style="margin:0 0 14px;font-size:25px;line-height:1.25;font-weight:700;color:${theme.ink};">${escapeHtml(title)}</h1>
          ${body}
        </td></tr>
      </table>
    </td></tr>
    <tr><td align="center" style="padding:20px 16px 0;font-family:${FONT};font-size:13px;line-height:1.6;color:${MUTED};">${footer}</td></tr>
  </table>
</td></tr></table>
</body>
</html>`;
}

export function paragraph(html: string): string {
  return `<p style="margin:0 0 14px;">${html}</p>`;
}

export function mutedParagraph(html: string): string {
  return `<p style="margin:0 0 14px;color:${MUTED};font-size:14px;line-height:1.5;">${html}</p>`;
}

/** La date, en évidence : une feuille de calendrier, puis l'heure et la prestation. */
export function dateCard(theme: EmailTheme, params: { dateLabel: string; time: string; lines?: string[]; crossed?: boolean }): string {
  const parts = /^(\S+)\s+(\d{1,2})(?:er)?\s+(\S+)/.exec(params.dateLabel.trim());
  const color = params.crossed ? MUTED : theme.primary;
  const strike = params.crossed ? "text-decoration:line-through;" : "";
  const tile = parts
    ? `<td width="80" valign="top" style="width:80px;"><table ${TABLE} width="80" style="${RESET}width:80px;background:#ffffff;border:1px solid ${theme.line};border-radius:12px;">
        <tr><td align="center" style="padding:5px 4px;background:${color};border-radius:11px 11px 0 0;color:#ffffff;font-family:${FONT};font-size:13px;line-height:1.3;font-weight:600;">${escapeHtml(parts[3])}</td></tr>
        <tr><td align="center" style="padding:5px 4px 8px;font-family:${FONT};font-size:28px;line-height:1.15;font-weight:700;color:${params.crossed ? MUTED : theme.ink};">${escapeHtml(parts[2])}</td></tr>
      </table></td>`
    : "";
  const lines = (params.lines ?? []).filter(Boolean).map((line) => `<div style="margin-top:3px;font-size:15px;line-height:1.45;color:${TEXT};">${escapeHtml(line)}</div>`).join("");
  return `<table ${TABLE} width="100%" style="${RESET}width:100%;margin:4px 0 18px;background:${theme.tint};border-radius:14px;"><tr><td style="padding:16px;"><table ${TABLE} width="100%" style="${RESET}width:100%;"><tr>
      ${tile}
      <td valign="middle" style="padding-left:${parts ? 16 : 0}px;font-family:${FONT};">
        <div style="font-size:18px;line-height:1.35;font-weight:700;color:${params.crossed ? MUTED : theme.ink};${strike}">${escapeHtml(params.dateLabel)} à ${escapeHtml(timeLabel(params.time))}</div>${lines}
      </td></tr></table></td></tr></table>`;
}

/** Horaires proposés, par ordre de préférence. */
export function choicesList(theme: EmailTheme, labels: string[]): string {
  const rows = labels.map((label, index) => `<tr>
      <td width="84" valign="top" style="width:84px;padding:7px 0;font-size:14px;line-height:1.5;color:${MUTED};">${index + 1}${index === 0 ? "er" : "e"} choix</td>
      <td valign="top" style="padding:7px 0;font-size:16px;line-height:1.4;font-weight:600;color:${theme.ink};">${escapeHtml(label.replace(/(\d{1,2}:\d{2})$/, (time) => timeLabel(time)))}</td></tr>`).join("");
  return `<table ${TABLE} width="100%" style="${RESET}width:100%;margin:4px 0 18px;background:${theme.tint};border-radius:14px;"><tr><td style="padding:10px 18px;"><table ${TABLE} width="100%" style="${RESET}width:100%;font-family:${FONT};">${rows}</table></td></tr></table>`;
}

/** Récapitulatif libellé → valeur, une ligne fine entre chaque ; valeurs échappées ici. */
export function detailsTable(theme: EmailTheme, rows: Array<[label: string, value: string]>): string {
  const filled = rows.filter(([, value]) => value);
  if (filled.length === 0) return "";
  const cells = filled.map(([label, value], index) => {
    const border = index === 0 ? "" : `border-top:1px solid ${theme.line};`;
    return `<tr>
      <td width="112" valign="top" style="width:112px;padding:10px 12px 10px 0;${border}font-size:14px;line-height:1.5;color:${MUTED};">${escapeHtml(label)}</td>
      <td valign="top" style="padding:10px 0;${border}font-size:15px;line-height:1.45;font-weight:600;color:${TEXT};">${escapeHtml(value)}</td></tr>`;
  }).join("");
  return `<table ${TABLE} width="100%" style="${RESET}width:100%;margin:0 0 18px;font-family:${FONT};">${cells}</table>`;
}

/** Où en est la demande : les mêmes trois étapes que sur la page de réservation. */
export function progressSteps(theme: EmailTheme, steps: Array<{ label: string; state: "done" | "current" | "next" }>): string {
  const rows = steps.map((step, index) => {
    const circle = step.state === "done"
      ? `background:${theme.primary};color:#ffffff;`
      : step.state === "current" ? `background:${theme.tint};color:${theme.primary};` : `background:#eef0f2;color:${MUTED};`;
    return `<tr>
      <td width="28" valign="middle" style="width:28px;padding:5px 0;"><table ${TABLE} style="${RESET}"><tr><td width="28" height="28" align="center" valign="middle" style="width:28px;height:28px;border-radius:14px;${circle}font-family:${FONT};font-size:14px;line-height:1;font-weight:700;">${step.state === "done" ? "&#10003;" : index + 1}</td></tr></table></td>
      <td valign="middle" style="padding:5px 0 5px 12px;font-size:15px;line-height:1.4;${step.state === "current" ? `font-weight:600;color:${theme.ink};` : `color:${step.state === "done" ? TEXT : MUTED};`}">${escapeHtml(step.label)}</td></tr>`;
  }).join("");
  return `<table ${TABLE} width="100%" style="${RESET}width:100%;margin:0 0 18px;font-family:${FONT};">${rows}</table>`;
}

/** Bouton : plein pour l'action principale, une seule par e-mail ; en contour sinon. */
export function button(theme: EmailTheme, href: string, label: string, variant: "primary" | "secondary" = "primary"): string {
  const primary = variant === "primary";
  return `<table ${TABLE} style="${RESET}margin:6px 0 18px;"><tr><td align="center" style="border-radius:10px;background:${primary ? theme.primary : "#ffffff"};border:1px solid ${primary ? theme.primary : "#c9cfd5"};">
      <a href="${escapeHtml(href)}" style="display:inline-block;padding:13px 22px;font-family:${FONT};font-size:16px;line-height:1.25;font-weight:600;color:${primary ? "#ffffff" : TEXT};text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>
    </td></tr></table>`;
}

/** Code de connexion : gros, espacé, facile à recopier. */
export function codeBlock(theme: EmailTheme, code: string): string {
  return `<table ${TABLE} width="100%" style="${RESET}width:100%;margin:6px 0 18px;"><tr><td align="center" style="background:${theme.tint};border-radius:14px;padding:22px 12px;font-family:${FONT};font-size:36px;line-height:1.1;font-weight:700;letter-spacing:8px;color:${theme.ink};">${escapeHtml(code)}</td></tr></table>`;
}

/** Lien à recopier quand le bouton ne marche pas. */
export function fallbackLink(theme: EmailTheme, url: string): string {
  return mutedParagraph(`Le bouton ne fonctionne pas ? Copiez ce lien dans votre navigateur :<br><a href="${escapeHtml(url)}" style="color:${theme.primary};word-break:break-all;">${escapeHtml(url)}</a>`);
}

/** Itinéraire vers l'adresse du cabinet. */
export function directionsUrl(address: string): string {
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("destination", address);
  return url.toString();
}
