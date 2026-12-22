// Routage simple par hash : #/seance/12, #/progression…

function lire(): string[] {
  const h = location.hash.replace(/^#\/?/, '');
  return h.split('?')[0].split('/').filter(Boolean).map(decodeURIComponent);
}

class Routeur {
  segments = $state<string[]>(lire());
  /** Écrans traversés, pour reconnaître un retour en arrière (bouton ou geste). */
  private pile: string[] = [location.hash];
  private positions = new Map<string, number>();
  /** Retour sur un écran : position de défilement à retrouver quand il est prêt. */
  aRetrouver: number | null = null;

  constructor() {
    history.scrollRestoration = 'manual';
    window.addEventListener('hashchange', () => {
      const h = location.hash;
      this.positions.set(this.pile[this.pile.length - 1], window.scrollY);
      const retour = this.pile[this.pile.length - 2] === h;
      if (retour) this.pile.pop();
      else this.pile = [...this.pile.slice(-20), h];
      this.aRetrouver = retour ? (this.positions.get(h) ?? null) : null;
      this.segments = lire();
      window.scrollTo(0, 0);
    });
  }

  get page(): string {
    return this.segments[0] ?? '';
  }

  get param(): string | undefined {
    return this.segments[1];
  }
}

export const routeur = new Routeur();

/** À appeler quand la liste est affichée : revient là où on était, si on revient en arrière. */
export function retrouverPosition() {
  const y = routeur.aRetrouver;
  if (y === null) return;
  routeur.aRetrouver = null;
  requestAnimationFrame(() => window.scrollTo(0, y));
}

const memoire = new Map<string, unknown>();

/** Réglages d'un écran (recherche, filtre) gardés tant que l'appli est ouverte. */
export function garder<T extends object>(cle: string, defaut: T): T {
  if (!memoire.has(cle)) memoire.set(cle, { ...defaut });
  return memoire.get(cle) as T;
}

export function aller(chemin: string, remplacer = false) {
  const h = '#' + (chemin.startsWith('/') ? chemin : '/' + chemin);
  if (remplacer) {
    history.replaceState(null, '', h);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else location.hash = h;
}

export function retour(defaut = '/') {
  if (history.length > 1) history.back();
  else aller(defaut);
}
