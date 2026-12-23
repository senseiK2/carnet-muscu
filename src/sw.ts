/// <reference lib="webworker" />
// Service worker : tout le nécessaire est gardé sur le téléphone.
// Workbox télécharge un fichier à la fois : avec plus de 400 images, l'attente du réseau s'ajoute
// 400 fois. On télécharge donc d'abord huit fichiers à la fois, puis Workbox vérifie et complète.
import { cleanupOutdatedCaches, PrecacheController, PrecacheRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope;

const controleur = new PrecacheController();
const fichiers = self.__WB_MANIFEST as { url: string; revision: string | null }[];
controleur.addToCacheList(fichiers);

async function telecharger() {
  const cache = await caches.open(controleur.strategy.cacheName);
  const deja = new Set((await cache.keys()).map((r) => r.url));
  const file = fichiers.map((f) => ({ ...f, cle: controleur.getCacheKeyForURL(f.url)! })).filter((f) => !deja.has(f.cle));
  let arret = false;
  const ouvrier = async () => {
    for (let f = file.shift(); f && !arret; f = file.shift()) {
      try {
        const r = await fetch(f.url, { cache: f.revision ? 'reload' : 'default', credentials: 'same-origin' });
        if (r.ok && !r.redirected) await cache.put(f.cle, r);
      } catch {
        arret = true; // réseau coupé : ce qui est déjà là reste, la suite au prochain essai
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, ouvrier));
}

self.addEventListener('install', (e) => e.waitUntil(telecharger().then(() => controleur.install(e))));
self.addEventListener('activate', (e) => e.waitUntil(controleur.activate(e)));
self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

cleanupOutdatedCaches();
registerRoute(new PrecacheRoute(controleur));
registerRoute(new NavigationRoute(({ request }) => controleur.matchPrecache('index.html').then((r) => r ?? fetch(request))));
