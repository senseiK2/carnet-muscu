// Quand la base refuse une lecture ou une écriture : on le dit, toujours.
// Sur iPhone, la connexion à IndexedDB se perd parfois au retour dans l'appli ;
// la rouvrir suffit en général.

import { db } from './db';
import { toasts } from './toast.svelte';

const PERDUE = /UnknownError|InvalidState|DatabaseClosed|Abort|Connection|Internal/i;

export function connexionPerdue(e: unknown): boolean {
  const x = e as { name?: string; message?: string; inner?: { name?: string } } | undefined;
  return PERDUE.test(`${x?.name} ${x?.inner?.name} ${x?.message}`) && !/Quota/i.test(`${x?.name} ${x?.inner?.name}`);
}

/** Rouvre la connexion à la base. */
let reouverture: Promise<void> | undefined;
export function rouvrirBase(): Promise<void> {
  return (reouverture ??= (async () => {
    db.close({ disableAutoOpen: false });
    await db.open();
  })().finally(() => (reouverture = undefined)));
}

/** Lance une écriture ; si la connexion était perdue, la rouvre et réessaie une seule fois. */
export async function ecrire<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (!connexionPerdue(e)) throw e;
    console.error('Connexion à la base perdue, nouvel essai', e);
    await rouvrirBase();
    return f();
  }
}

let dernierMessage = 0;

/** Message quand quelque chose n'a pas pu être enregistré (un seul à la fois). */
export function signalerEchec(e: unknown, texte = 'Pas enregistré. Ferme l’appli et rouvre-la.') {
  console.error(texte, e);
  if (Date.now() - dernierMessage < 4000) return;
  dernierMessage = Date.now();
  toasts.afficher(texte, { type: 'erreur', duree: 8000 });
}

/** Filet de sécurité : une erreur que personne n'a traitée est au moins annoncée. */
export function surveillerErreurs() {
  window.addEventListener('unhandledrejection', (ev) => signalerEchec(ev.reason));
}

/** La base ne s'ouvre pas du tout : écran de secours, sans rien effacer. `sortirCopie` met une copie automatique à l'abri. */
export function ecranDeSecours(sortirCopie: () => Promise<boolean>) {
  const app = document.getElementById('app')!;
  app.innerHTML = `<main class="page"><h1>Tes données ne s’ouvrent pas</h1>
    <p>Elles sont toujours sur ce téléphone. Ferme l’appli complètement, puis rouvre-la. Si ça ne suffit pas, redémarre l’iPhone.</p>
    <p><strong>Ne supprime pas l’appli : ça effacerait tes séances.</strong></p>
    <button class="btn bloc grand primaire" type="button">Réessayer</button>
    <p>L’appli garde aussi une copie après chaque séance. Tu peux la mettre à l’abri dans Fichiers.</p>
    <button class="btn bloc" type="button">Enregistrer ma dernière copie</button><p role="status"></p></main>`;
  const [reessayer, copie] = app.querySelectorAll('button');
  reessayer.addEventListener('click', () => location.reload());
  copie.addEventListener('click', () => {
    void sortirCopie()
      .catch(() => false)
      .then((ok) => (app.querySelector('[role=status]')!.textContent = ok ? '' : 'Aucune copie trouvée.'));
  });
}
