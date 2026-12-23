import type { ChangementDisques } from './disques';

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
  /** Même barre, autre charge : disques à mettre et à enlever de chaque côté. */
  disques?: ChangementDisques;
  /** Conseil de charge pour cette série, à accepter avant de recharger la barre. */
  conseil?: { raison: string; bouton: string; faire: () => void };
  /** Id de l'élément à faire défiler quand on touche le texte. */
  cible: string;
}

/** La série qu'on vient de valider : corrigeable depuis l'écran de repos. */
export interface Faite {
  texte: string;
  echec: boolean;
  /** Absent pour un échauffement. */
  basculerEchec?: () => void;
  /** Enchaîner plus léger, sans repos ; absent sans charge. */
  degressive?: () => void;
  annuler: () => void;
}

export interface Exploit {
  serie: string;
  reps: string;
  avant: string;
}

class Ui {
  /** Série qui vient d'être faite, et record battu (affiché quelques secondes sur le disque du repos). */
  faite = $state.raw<Faite | null>(null);
  exploit = $state.raw<Exploit | null>(null);
  /** Séance en direct : barre d'onglets masquée, minuteur tout en bas. */
  pleinEcran = $state(false);
  /** Prochaine série à faire, affichée dans le minuteur de repos. */
  ensuite = $state.raw<Ensuite | null>(null);
  /** Minuteur de repos affiché en plein écran (après la validation d'une série). */
  reposPlein = $state(false);
  /** Terminer la séance en direct (proposé dans le repos après la dernière série). */
  terminer = $state<(() => void) | null>(null);
  /** Séance qui vient d'être terminée (son résumé dit « Séance enregistrée ! »). */
  termineeId = $state<number | null>(null);
}

export const ui = new Ui();
