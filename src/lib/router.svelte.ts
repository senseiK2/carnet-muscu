// Routage simple par hash : #/seance/12, #/progression…

function lire(): string[] {
  const h = location.hash.replace(/^#\/?/, '');
  return h.split('?')[0].split('/').filter(Boolean).map(decodeURIComponent);
}

class Routeur {
  segments = $state<string[]>(lire());

  constructor() {
    window.addEventListener('hashchange', () => {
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
