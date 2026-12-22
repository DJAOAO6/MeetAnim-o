import { appVersion } from "@/lib/app-version";
import { offlineDayEnabled } from "@/lib/offline/enabled";

export const dynamic = "force-dynamic";

/**
 * Service worker de « Ma journée » (étude du 2026-12-22). Il ne garde qu'un
 * fichier, la page sans réseau, et ne la sert que si le serveur ne répond
 * pas : aucune page du logiciel n'est gardée, donc aucune version périmée.
 * La version dans le texte fait reprendre la page à chaque mise en ligne.
 */
const worker = (version: string) => `
const CACHE = ${JSON.stringify(`ma-journee-${version}`)};
const PAGE = "/ma-journee.html";
const PATIENCE = 12000;
let slowAt = 0;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(PAGE, { cache: "reload" }))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((name) => name.startsWith("ma-journee-") && name !== CACHE).map((name) => caches.delete(name)))));
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return;
  const page = () => caches.match(PAGE);
  const network = fetch(event.request);
  // Réseau trop faible : la copie après douze secondes. Une seule fois : qui
  // redemande le logiciel ensuite l'attend autant qu'il faut.
  const patient = Date.now() - slowAt < 300000;
  const answer = patient ? network : Promise.race([network, new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
  event.respondWith(answer.then(async (response) => {
    if (response) return response;
    slowAt = Date.now();
    network.catch(() => {});
    return (await page()) || network;
  }).catch(async (error) => {
    const saved = await page();
    if (saved) return saved;
    throw error;
  }));
});
`;

/** Fonction retirée : le service worker se défait lui-même. */
const farewell = `
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith("ma-journee-")).map((name) => caches.delete(name))))
    .then(() => self.registration.unregister()));
});
`;

export function GET() {
  return new Response(offlineDayEnabled() ? worker(appVersion() ?? "dev") : farewell, {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
