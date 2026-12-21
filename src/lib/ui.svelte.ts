// État d'interface partagé entre l'écran de séance et les éléments fixes
// (barre d'onglets, minuteur, messages).

export interface Ensuite {
  /** « Développé couché · 65 kg × 8 » */
  texte: string;
  /** Id de l'élément à faire défiler quand on touche le texte. */
  cible: string;
}

class Ui {
  /** Séance en direct : barre d'onglets masquée, minuteur tout en bas. */
  pleinEcran = $state(false);
  /** Prochaine série à faire, affichée dans le minuteur de repos. */
  ensuite = $state<Ensuite | null>(null);
  /** Minuteur de repos affiché en plein écran (après la validation d'une série). */
  reposPlein = $state(false);
}

export const ui = new Ui();
