/**
 * Le teckel du logo 1002 Pattes, dessiné et animé (running-dog-notification.tsx).
 *
 * La tête, l'oreille, l'œil et le sourire sont repris du logo. Le reste du
 * corps est recalculé à chaque image : pattes à deux segments qui touchent
 * vraiment le sol, dos qui se plie, oreille et queue qui suivent.
 *
 * Repère du dessin : 460 × 260, sol à y = 232.
 */
export const DOG_WIDTH = 460;
export const DOG_HEIGHT = 260;
export const DOG_GROUND = 232;
/** Longueur d'une foulée, en unités du dessin. */
export const DOG_STRIDE = 274;

const COLOR = { coat: "#B15119", far: "#8E3E12", dark: "#3A1D10", earEdge: "#E39E77", harness: "#D9342B", strap: "#26211F", metal: "#B9C0C7" };
const TAU = Math.PI * 2;
const RAD = Math.PI / 180;

export type Point = { x: number; y: number };
export const mix = (from: number, to: number, ratio: number) => from + (to - from) * ratio;
export const round = (value: number) => Math.round(value * 10) / 10;
const at = (point: Point) => `${round(point.x)} ${round(point.y)}`;

const LEGS = ["farH", "farF", "nearH", "nearF"] as const;
type LegId = (typeof LEGS)[number];
type LegPose = { d: string; paw: string };

/** Trajet d'une patte sur une foulée : posée au sol 36 % du temps, puis ramenée en l'air. */
function footfall(phase: number, reach: number, lift: number) {
  const p = ((phase % 1) + 1) % 1;
  const ground = 0.36;
  if (p < ground) return { x: reach * (1 - (2 * p) / ground), y: 0, angle: 0 };
  const u = (p - ground) / (1 - ground);
  return {
    x: -reach * Math.cos(Math.PI * u),
    y: lift * Math.sin(Math.PI * u),
    angle: 58 * Math.sin(Math.PI * Math.min(1, u * 1.25)) * (1 - u),
  };
}

/** Une patte à deux segments, du haut de la cuisse au pied : renvoie le genou et le pied. */
function bendLeg(top: Point, foot: Point, upper: number, lower: number, bend: 1 | -1) {
  let dx = foot.x - top.x;
  let dy = foot.y - top.y;
  let distance = Math.hypot(dx, dy);
  const longest = upper + lower - 1;
  let end = foot;
  if (distance > longest) {
    dx = (dx * longest) / distance;
    dy = (dy * longest) / distance;
    end = { x: top.x + dx, y: top.y + dy };
    distance = longest;
  }
  const cosine = (upper * upper + distance * distance - lower * lower) / (2 * upper * distance);
  const angle = Math.acos(Math.max(-1, Math.min(1, cosine))) * bend + Math.atan2(dy, dx);
  return { knee: { x: top.x + upper * Math.cos(angle), y: top.y + upper * Math.sin(angle) }, end };
}

/**
 * La pose à un instant donné.
 * @param stride foulées parcourues (la partie décimale compte)
 * @param run 0 : debout comme sur le logo ; 1 : au galop
 * @param time secondes, pour la respiration et la queue
 */
export function dogPose(stride: number, run: number, time: number) {
  const wag = 1 - run;
  const w = TAU * stride;
  const gather = -Math.cos(w - 0.35);
  const breath = wag * Math.sin(time * 2.6) * 1.2;
  const bob = run * (-9 + 7 * Math.cos(2 * w));
  const rock = run * 7 * Math.sin(w - 0.4);

  const hip = { x: 102 + run * 9 * gather, y: 152 + bob + rock };
  const shoulder = { x: 276 - run * 7 * gather, y: 150 + bob - rock + breath * 0.4 };
  const spine = {
    x: (hip.x + shoulder.x) / 2,
    y: (hip.y + shoulder.y) / 2 + 2 * (mix(3, -3 - 17 * gather, run) - breath),
  };
  const head = {
    x: shoulder.x + mix(9, 40, run),
    y: shoulder.y + mix(-83, -52, run) + run * 4 * Math.sin(w + 1) - breath * 0.5,
  };

  const leg = (top: Point, phase: number, reach: number, rest: number, bend: 1 | -1, upper: number, lower: number): LegPose => {
    const step = footfall(phase, reach, 34);
    const target = { x: mix(rest, top.x + step.x + (bend > 0 ? 8 : -4), run), y: DOG_GROUND - 16 - run * step.y };
    const { knee, end } = bendLeg({ x: top.x, y: top.y + 8 }, target, upper, lower, bend);
    return {
      d: `M${at({ x: top.x, y: top.y + 6 })}Q${at(knee)} ${at(end)}`,
      paw: `translate(${at(end)}) rotate(${round(run * step.angle)})`,
    };
  };

  const ear = mix(Math.sin(time * 2.6) * 1.5, -34 - 15 * Math.sin(w + 0.6), run);
  const nod = mix(Math.sin(time * 1.3) * 2.5, 5 + 4 * Math.sin(w + 0.3), run);

  // La queue : deux segments, le second suit avec plus d'ampleur.
  const swing = wag * Math.sin(time * 15) * 13 + run * 8 * Math.sin(w + 2);
  const root = { x: hip.x - 24, y: hip.y - 14 };
  const first = (-140 - run * 18 + swing * 0.6) * RAD;
  const second = (-78 - run * 36 + swing * 1.7) * RAD;
  const curve = { x: root.x + 34 * Math.cos(first), y: root.y + 34 * Math.sin(first) };
  const tip = { x: curve.x + 34 * Math.cos(second), y: curve.y + 34 * Math.sin(second) };
  const side = { x: -Math.sin(first), y: Math.cos(first) };
  const beside = (point: Point, offset: number) => at({ x: point.x + side.x * offset, y: point.y + side.y * offset });

  // La gorge : comble l'angle entre la mâchoire et le poitrail.
  const tilt = nod * RAD;
  const jaw = { x: head.x + 42 * Math.cos(tilt) + 9 * Math.sin(tilt), y: head.y + 42 * Math.sin(tilt) - 9 * Math.cos(tilt) };
  const breast = { x: shoulder.x + mix(33, 31, run), y: shoulder.y - mix(6, -4, run) };
  const throat = {
    x: mix(head.x + 22, (jaw.x + breast.x) / 2 - 3, run),
    y: mix(head.y + 30, (jaw.y + breast.y) / 2 - 1, run),
  };

  // Le harnais suit le dos : point de la colonne juste derrière l'épaule, et son inclinaison.
  const withers = {
    x: 0.04 * hip.x + 0.32 * spine.x + 0.64 * shoulder.x,
    y: 0.04 * hip.y + 0.32 * spine.y + 0.64 * shoulder.y,
  };
  const slope = Math.atan2(
    0.2 * (spine.y - hip.y) + 0.8 * (shoulder.y - spine.y),
    0.2 * (spine.x - hip.x) + 0.8 * (shoulder.x - spine.x),
  );
  const onBack = (x: number, y: number): Point => ({
    x: withers.x + x * Math.cos(slope) - y * Math.sin(slope),
    y: withers.y + x * Math.sin(slope) + y * Math.cos(slope),
  });

  return {
    paths: {
      body: `M${at(hip)}Q${at(spine)} ${at(shoulder)}`,
      neck: `M${at({ x: shoulder.x + 2, y: shoulder.y - 2 })}Q${at({ x: shoulder.x + mix(8, 24, run), y: shoulder.y - 34 })} ${at(head)}`,
      throat: `M${at(jaw)}Q${at(throat)} ${at(breast)}L${at(shoulder)}L${at(head)}Z`,
      tail: `M${beside(root, -9)}Q${beside(curve, -8)} ${at(tip)}Q${beside(curve, 7)} ${beside(root, 11)}Z`,
      tick: `M${at({ x: tip.x - 15, y: tip.y + 20 })}Q${at({ x: tip.x - 20, y: tip.y + 4 })} ${at({ x: tip.x - 10, y: tip.y - 9 })}`,
      girth: `M${at(onBack(-1, -31))}Q${at(onBack(-9, 0))} ${at(onBack(1, 32.5))}`,
      chest: `M${at(onBack(4, -25))}Q${at({ x: shoulder.x + mix(4, 8, run), y: shoulder.y - mix(16, 14, run) })} ${at({ x: shoulder.x + 28.5, y: shoulder.y + 8 })}`,
      saddle: `M${at(onBack(-9, -31))}L${at(onBack(9, -30.5))}`,
      stem: `M${at(onBack(0, -36))}L${at(onBack(-1, -41))}`,
    },
    head: `translate(${at(head)}) rotate(${round(nod)}) scale(-.75 .75) translate(-131 -88)`,
    ear: `rotate(${round(ear)} 122 8)`,
    tickOpacity: round(wag * (Math.sin(time * 15) > 0 ? 1 : 0.25)),
    /** L'anneau du harnais, où s'accroche la laisse. */
    ring: onBack(-3, -45),
    legs: {
      farF: leg(shoulder, stride + 0.13, 50, shoulder.x - 14, 1, 36, 44),
      nearF: leg(shoulder, stride, 52, shoulder.x + 8, 1, 36, 44),
      farH: leg({ x: hip.x + 4, y: hip.y }, stride + 0.6, 52, hip.x + 20, -1, 38, 46),
      nearH: leg(hip, stride + 0.47, 54, hip.x - 6, -1, 38, 46),
    } satisfies Record<LegId, LegPose>,
  };
}

const line = (path: string, color: string, width: number, cap: "round" | "butt" = "butt") =>
  `<path data-path="${path}" stroke="${color}" stroke-width="${width}" stroke-linecap="${cap}" fill="none"/>`;

function legMarkup(id: LegId, far: boolean) {
  const color = far ? COLOR.far : COLOR.coat;
  const claws = far ? "" : `<path d="M12 13Q13 5 8 1M21 13Q22 6 17 2" stroke="${COLOR.dark}" stroke-width="3.6" stroke-linecap="round" fill="none"/>`;
  return `<path data-leg="${id}" stroke="${color}" stroke-width="29" stroke-linecap="round" fill="none"/>`
    + `<g data-paw="${id}"><path d="M-13 14C-15 3-10-9 1-9C15-9 27 0 27 9C27 13 25 14 21 14Z" fill="${color}" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>${claws}</g>`;
}

// De l'arrière vers l'avant : pattes du fond, queue, corps, sangle, pattes proches, cou, harnais, tête.
const DOG_MARKUP = [
  legMarkup("farH", true),
  legMarkup("farF", true),
  `<path data-path="tail" fill="${COLOR.coat}" stroke="${COLOR.coat}" stroke-width="9" stroke-linejoin="round"/>`,
  line("tick", COLOR.dark, 5, "round"),
  line("body", COLOR.coat, 66, "round"),
  legMarkup("nearH", false),
  line("girth", COLOR.strap, 20),
  line("girth", COLOR.harness, 10),
  legMarkup("nearF", false),
  line("neck", COLOR.coat, 54, "round"),
  `<path data-path="throat" fill="${COLOR.coat}"/>`,
  line("chest", COLOR.strap, 20),
  line("chest", COLOR.harness, 10),
  line("stem", COLOR.metal, 4),
  line("saddle", COLOR.strap, 11, "round"),
  `<circle data-part="ring" r="5.5" stroke="${COLOR.metal}" stroke-width="3.2" fill="none"/>`,
  `<g data-part="head">`,
  `<path fill="${COLOR.coat}" d="M4 37C6 29 14 28 25 29C45 30 60 28 74 19C88 10 98 2 116 2C150 2 168 40 168 85C168 108 153 124 131 124C108 124 95 110 92 98C89 86 82 81 72 80C46 79 30 74 20 65C10 56 2 45 4 37Z"/>`,
  `<path fill="${COLOR.dark}" d="M3 37C5 29 14 28 23 28.5C29 36 25 52 10 52C4 46 1 41 3 37Z"/>`,
  `<path d="M82 37C85 27 98 27 101 39" stroke="${COLOR.dark}" stroke-width="5.2" stroke-linecap="round" fill="none"/>`,
  `<path d="M24 69C38 73 53 72 61 62" stroke="${COLOR.dark}" stroke-width="5" stroke-linecap="round" fill="none"/>`,
  `<g data-part="ear"><path d="M121 5C122 30 117 45 112 62C105 85 107 98 113 106C119 115 128 117 138 114" stroke="${COLOR.earEdge}" stroke-width="7" stroke-linecap="round" fill="none"/>`,
  `<path fill="${COLOR.dark}" d="M121 3C123 30 120 40 114 60C109 80 110 90 113 100C118 112 128 115 134 114C150 112 161 100 161 85C160 55 142 10 121 3Z"/></g></g>`,
].join("");

/** Pose le chien dans un groupe SVG ; la fonction rendue le redessine et donne la position de l'anneau. */
export function mountDog(group: SVGGElement): (stride: number, run: number, time: number) => Point {
  group.innerHTML = DOG_MARKUP;
  const find = (selector: string) => group.querySelector(selector)!;
  const paths = [...group.querySelectorAll<SVGPathElement>("[data-path]")];
  const legs = LEGS.map((id) => ({ id, leg: find(`[data-leg="${id}"]`), paw: find(`[data-paw="${id}"]`) }));
  const head = find('[data-part="head"]');
  const ear = find('[data-part="ear"]');
  const ring = find('[data-part="ring"]');
  const tick = find('[data-path="tick"]');
  return (stride, run, time) => {
    const pose = dogPose(stride, run, time);
    for (const path of paths) path.setAttribute("d", pose.paths[path.dataset.path as keyof typeof pose.paths]);
    for (const { id, leg, paw } of legs) {
      leg.setAttribute("d", pose.legs[id].d);
      paw.setAttribute("transform", pose.legs[id].paw);
    }
    head.setAttribute("transform", pose.head);
    ear.setAttribute("transform", pose.ear);
    tick.setAttribute("opacity", String(pose.tickOpacity));
    ring.setAttribute("cx", String(round(pose.ring.x)));
    ring.setAttribute("cy", String(round(pose.ring.y)));
    return pose.ring;
  };
}
