# Carnet Muscu

Web app installable (PWA) de suivi de séances de musculation : 100 % hors-ligne, sans compte ni serveur. Les données restent sur le téléphone ; l'export JSON est la sauvegarde.

## Fonctionnalités

- Séances modèles (Push A, Pull A, Legs A, modifiables), la prochaine proposée sur l’accueil, séance vide ou séance passée à une date choisie.
- « Dernière fois : 80 kg × 8, 8, 7 » et valeurs pré-remplies ; série validée en 1 tap ; boutons ±2,5 kg / ±1 rep ; « + Échauffement » (échauffements exclus des stats).
- Minuteur de repos automatique par exercice (+15 s, Passer), son, clignotement, vibration ; écran maintenu allumé.
- Records détectés en direct, résumé de fin de séance, historique corrigeable (suppression avec « Annuler »).
- Tendance par exercice (max estimé, écart sur 4 et 12 semaines, mini-courbe) ; courbes par exercice (charge max, max estimé, ou reps au poids du corps) par semaine / mois / année ; séries effectives par muscle et par semaine (cible 10–20).
- Poids de corps (moyenne mobile 7 jours) et cardio.
- Bibliothèque FR illustrée de 216 exercices, recherche tolérante (« dev couche »), exercices perso avec photo.
- Export JSON versionné, CSV, import avec aperçu, fusion ou remplacement ; partage via la feuille de partage du téléphone.

## Développement

```bash
npm install
npm run dev        # serveur de développement
npm run check      # typage (svelte-check)
npm test           # tests Vitest
npm run build      # build de production dans dist/
npm run exercices  # régénère la bibliothèque depuis free-exercise-db
npm run icones     # régénère les icônes
```

Stack : Vite, Svelte 5 (runes), TypeScript strict, Dexie (IndexedDB), uPlot, vite-plugin-pwa, Vitest.

Déploiement : GitHub Pages via GitHub Actions à chaque push sur `main` (`.github/workflows/deploy.yml`).

Les choix faits en autonomie sont décrits dans [DECISIONS.md](DECISIONS.md).

## Crédits

Exercices et illustrations : [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense, domaine public).
