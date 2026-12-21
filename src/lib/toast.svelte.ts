// Messages temporaires, avec un bouton « Annuler » optionnel (aucune pop-up de
// confirmation pour les actions courantes).

export interface Toast {
  id: number;
  texte: string;
  type: 'info' | 'record' | 'erreur';
  annuler?: () => void | Promise<void>;
}

let suivant = 1;

class Toasts {
  liste = $state<Toast[]>([]);

  afficher(texte: string, opts: { annuler?: Toast['annuler']; type?: Toast['type']; duree?: number } = {}) {
    const t: Toast = { id: suivant++, texte, type: opts.type ?? 'info', annuler: opts.annuler };
    this.liste = [...this.liste.slice(-2), t];
    setTimeout(() => this.fermer(t.id), opts.duree ?? (opts.annuler ? 6000 : 3500));
    return t.id;
  }

  fermer(id: number) {
    this.liste = this.liste.filter((t) => t.id !== id);
  }

  async annuler(t: Toast) {
    this.fermer(t.id);
    try {
      await t.annuler?.();
      this.afficher('Action annulée');
    } catch (e) {
      console.error(e);
      this.afficher('Impossible d’annuler', { type: 'erreur' });
    }
  }
}

export const toasts = new Toasts();
