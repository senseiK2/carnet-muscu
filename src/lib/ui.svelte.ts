// État d'interface partagé entre l'écran de séance et les éléments fixes
// (barre d'onglets, minuteur, messages).

export interface Ensuite {
  /** « Développé couché · 65 kg × 8 » */
  texte: string;
  /** « Série 3 », « 97,5 kg × 8 » et « Développé couché · Par côté : 25 + 10 » (repos plein écran). */
  numero: string;
  serie: string;
  detail: string;
  /** Superset : l'exercice enchaîné juste après, sans repos. */
  puis?: string;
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
  /** Instant de la dernière fermeture du repos plein écran (pour ignorer un double tap). */
  reposFermeA = 0;
  /** Terminer la séance en direct (proposé dans le repos après la dernière série). */
  terminer = $state<(() => void) | null>(null);
  /** Séance qui vient d'être terminée (son résumé dit « Séance enregistrée ! »). */
  termineeId = $state<number | null>(null);
}

export const ui = new Ui();
