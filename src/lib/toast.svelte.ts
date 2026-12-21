// Messages temporaires, avec un bouton « Annuler » optionnel (aucune pop-up de
// confirmation pour les actions courantes).

export interface Toast {
  id: number;
  texte: string;
  type: 'info' | 'record' | 'erreur';
  annuler?: () => unknown;
  /** Autre action proposée (ex. « Lancer » après la création d'un modèle). */
  action?: { libelle: string; faire: () => unknown };
  cree: number;
}

let suivant = 1;

class Toasts {
  liste = $state<Toast[]>([]);

  afficher(texte: string, opts: { annuler?: Toast['annuler']; action?: Toast['action']; type?: Toast['type']; duree?: number } = {}) {
    const t: Toast = { id: suivant++, texte, type: opts.type ?? 'info', annuler: opts.annuler, action: opts.action, cree: Date.now() };
    this.liste = [...this.liste.slice(-2), t];
    setTimeout(() => this.fermer(t.id), opts.duree ?? (opts.annuler || opts.action ? 6000 : 3500));
    return t.id;
  }

  /**
   * Changement d'écran : on retire les messages déjà anciens, sauf ceux qui
   * proposent « Annuler » (on doit pouvoir revenir sur une suppression).
   */
  nettoyer() {
    const limite = Date.now() - 600;
    this.liste = this.liste.filter((t) => t.annuler || t.action || t.cree > limite);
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
