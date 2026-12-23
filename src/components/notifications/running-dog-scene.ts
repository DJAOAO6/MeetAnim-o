import { DOG_GROUND, DOG_HEIGHT, DOG_STRIDE, DOG_WIDTH, mix, mountDog, round } from "./running-dog-drawing";

/**
 * La scène du teckel : il arrive au galop avec sa banderole, freine, attend
 * en remuant la queue le temps qu'on la lise, puis repart.
 *
 * Tout est dessiné image par image, sans passer par React. L'onglet mis en
 * arrière-plan suspend la scène ; elle reprend au retour.
 */
const HOLD_SECONDS = 4.6;
/** Banderole survolée ou au clavier : il attend, mais pas indéfiniment (souris oubliée dessus). */
const MAX_HOLD_SECONDS = 20;
const LEAVE_SECONDS = 1.15;
/** En dessous de cette largeur, chien et banderole réduits. */
const SMALL_WIDTH = 780;
const FOLD_STEPS = 10;

export type DogScene = {
  /** Il repart tout de suite (la demande vient d'être ouverte). */
  leave: () => void;
  stop: () => void;
};

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

export function playDogScene({ layer, runner, reducedMotion, onFinished }: {
  layer: HTMLElement;
  runner: HTMLElement;
  reducedMotion: boolean;
  onFinished: () => void;
}): DogScene {
  const find = <T extends Element>(name: string) => runner.querySelector<T>(`[data-rdn="${name}"]`)!;
  const banner = runner.querySelector<HTMLButtonElement>(".rdn-banner")!;
  const svg = find<SVGSVGElement>("scene");
  const dog = find<SVGGElement>("dog");
  const shadow = find<SVGEllipseElement>("shadow");
  const dust = find<SVGGElement>("dust");
  const cloth = find<SVGPathElement>("cloth");
  const fold = find<SVGPathElement>("fold");
  const gradient = find<SVGLinearGradientElement>("fold-gradient");
  const bridle = find<SVGPathElement>("bridle");
  const leash = find<SVGPathElement>("leash");

  // Mesures, une fois au départ.
  const view = layer.clientWidth;
  const small = view < SMALL_WIDTH;
  runner.dataset.size = small ? "small" : "large";
  const dogWidth = small ? Math.min(140, view * 0.36) : 212;
  const scale = dogWidth / DOG_WIDTH;
  const height = DOG_HEIGHT * scale;
  const clothHeight = small ? 48 : 62;
  const gap = small ? 14 : 34;
  const tail = small ? 34 : 74;
  const padding = small ? 14 : 22;
  banner.style.maxWidth = `${Math.max(110, view - 12 - tail - padding - gap - dogWidth)}px`;
  const clothWidth = tail + banner.offsetWidth + padding;
  const dogLeft = clothWidth + gap;
  const total = dogLeft + dogWidth;
  const clothTop = Math.max(6, height * 0.4 - clothHeight / 2);
  const stopAt = Math.max(6, (view - total) / 2);
  const enterSeconds = small ? 1.25 : 1.7;

  banner.style.left = `${tail}px`;
  banner.style.top = `${clothTop}px`;
  banner.style.height = `${clothHeight}px`;
  banner.style.transformOrigin = `${clothWidth - tail}px 0`;
  svg.setAttribute("width", String(round(total)));
  svg.setAttribute("height", String(round(height)));
  shadow.setAttribute("cx", String(round(dogLeft + 200 * scale)));
  shadow.setAttribute("cy", String(round(234 * scale)));
  shadow.setAttribute("ry", String(round(5 * scale)));
  gradient.setAttribute("x2", String(tail));
  dust.replaceChildren();
  const poseDog = mountDog(dog);

  let state: "enter" | "hold" | "leave" = "enter";
  let clock = 0;
  let held = 0;
  let x = -total;
  let run = 1;
  let stride = 0;
  let leaveFrom = stopAt;
  const puffs: { x: number; age: number; size: number; node: SVGCircleElement }[] = [];

  function draw(time: number, lean: number) {
    runner.style.transform = `translate3d(${round(x)}px, 0, 0)`;
    dog.setAttribute("transform", `translate(${round(dogLeft)} 0) scale(${scale}) rotate(${round(lean)} 190 230)`);
    const ring = poseDog(stride, run, time);
    shadow.setAttribute("rx", String(round((150 - run * 11 * (1 + Math.cos(4 * Math.PI * stride))) * scale)));

    // Le tissu : la partie écrite est tendue et pivote d'un bloc avec son
    // texte ; seule la queue du drapeau ondule.
    const live = reducedMotion ? 0 : 1;
    const slope = live * (0.007 * Math.sin(time * 1.8) + run * 0.007 * Math.sin(time * 5));
    const lift = live * run * 1.2 * Math.sin(time * 5 + 1);
    const wave = (q: number) => {
      const u = clamp((tail - q) / tail);
      return lift + slope * (q - clothWidth) + live * u * u * (3 + run * 5) * Math.sin(q * 0.075 + time * (4.5 + 6.5 * run));
    };
    const edge = (offset: number) => {
      const points = Array.from({ length: 21 }, (_, index) => (tail * index) / 20);
      return [...points, clothWidth].map((q) => `${round(q)} ${round(clothTop + offset + wave(q))}`);
    };
    const notch = tail * 0.3;
    const outline = `M${edge(0).join("L")}L${edge(clothHeight).reverse().join("L")}L${round(notch)} ${round(clothTop + clothHeight / 2 + wave(notch))}Z`;
    cloth.setAttribute("d", outline);
    fold.setAttribute("d", outline);
    for (let index = 0; index <= FOLD_STEPS; index += 1) {
      const q = (tail * index) / FOLD_STEPS;
      const shade = clamp((wave(q + 2) - wave(q - 2)) / 4 - slope, 0, 0.6) * 0.42;
      gradient.children[index]?.setAttribute("stop-opacity", shade.toFixed(2));
    }
    banner.style.transform = `translateY(${lift.toFixed(2)}px) skewY(${Math.atan(slope).toFixed(5)}rad)`;

    // La laisse, de l'anneau du harnais aux deux coins du drapeau.
    const ringX = dogLeft + ring.x * scale;
    const ringY = ring.y * scale;
    const knotX = clothWidth + gap * 0.8;
    const top = clothTop + 7 + wave(clothWidth);
    const bottom = clothTop + clothHeight - 7 + wave(clothWidth);
    const slack = 1 - run;
    const knotY = mix((top + bottom) / 2, ringY, 0.3) + slack * 3;
    bridle.setAttribute("d", `M${round(clothWidth - 5)} ${round(top)}L${round(knotX)} ${round(knotY)}L${round(clothWidth - 5)} ${round(bottom)}`);
    leash.setAttribute("d", `M${round(knotX)} ${round(knotY)}Q${round((knotX + ringX) / 2)} ${round((knotY + ringY) / 2 + slack * 2)} ${round(ringX)} ${round(ringY)}`);
  }

  if (reducedMotion) {
    // Debout, immobile : la feuille de style fait apparaître puis s'effacer l'ensemble.
    x = stopAt;
    run = 0;
    draw(0, 0);
    runner.dataset.ready = "true";
    return { leave: () => {}, stop: () => {} };
  }

  function puff() {
    const node = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dust.append(node);
    puffs.push({ x: dogLeft + (0.25 + 0.5 * Math.random()) * dogWidth, age: 0, size: 3 + 4 * Math.random(), node });
  }

  function step(time: number, delta: number): boolean {
    clock += delta;
    const before = x;
    let lean = 0;
    if (state === "enter") {
      const k = clamp(clock / enterSeconds);
      x = -total + (stopAt + total) * (1 - (1 - k) ** 2.2);
      run = 1 - clamp((k - 0.8) / 0.2);
      lean = -5 * Math.sin(Math.PI * clamp((k - 0.7) / 0.3));
      if (k > 0.72 && puffs.length < 7 && Math.random() < delta * 28) puff();
      if (k === 1) {
        state = "hold";
        clock = 0;
      }
    } else if (state === "hold") {
      run = 0;
      held += delta;
      if (held < MAX_HOLD_SECONDS && banner.matches(":hover, :focus-visible")) clock = Math.min(clock, HOLD_SECONDS - 1.6);
      if (clock > HOLD_SECONDS) leave();
    } else {
      const k = clock / LEAVE_SECONDS;
      x = leaveFrom + (view + 30 - leaveFrom) * k * k;
      run = Math.max(run, clamp(clock / 0.22));
      if (k >= 1) return false;
    }
    const speed = delta ? Math.abs(x - before) / delta : 0;
    stride += delta * clamp(speed / (DOG_STRIDE * scale), run > 0.5 ? 1.5 : 0, 2.9);
    draw(time, lean);
    for (const item of puffs) {
      item.age += delta;
      item.node.setAttribute("cx", String(round(item.x - item.age * 30)));
      item.node.setAttribute("cy", String(round(DOG_GROUND * scale - item.age * 16)));
      item.node.setAttribute("r", String(round(item.size * (1 + item.age * 2))));
      item.node.setAttribute("opacity", Math.max(0, 0.6 - item.age).toFixed(2));
    }
    return true;
  }

  function leave() {
    if (state === "leave") return;
    state = "leave";
    leaveFrom = x;
    clock = 0;
  }

  let last = performance.now();
  let frame = 0;
  const loop = (now: number) => {
    const delta = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (step(now / 1000, delta)) frame = requestAnimationFrame(loop);
    else onFinished();
  };
  draw(last / 1000, 0);
  runner.dataset.ready = "true";
  frame = requestAnimationFrame(loop);
  return { leave, stop: () => cancelAnimationFrame(frame) };
}
