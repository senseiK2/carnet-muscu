# Décisions prises en autonomie

Ce fichier liste les choix faits sans consigne explicite, avec l'option la plus simple et la plus robuste.

## Outillage

- **Versions** : Vite 8, Svelte 5.63, vite-plugin-pwa 2, Vitest 5, Dexie 4, uPlot 1.6 (dernières versions disponibles).
- **TypeScript 5** plutôt que 7 : `svelte-check` ne prend en charge TypeScript 7 qu'à titre expérimental (il ne vérifiait plus les fichiers `.svelte`).
- **Syntaxe Svelte 5.63** : `{@const}` et `class:` sont dépréciés dans cette version ; le code utilise les nouvelles balises de déclaration (`{const x = $derived(...)}`) et `class={[...]}`. `npm run check` échoue au moindre avertissement (`--fail-on-warnings`).
- **Chemin de base Vite** : `/carnet-muscu/` par défaut ; la CI le recalcule à partir du nom réel du dépôt (`BASE_PATH`), donc renommer le dépôt ne casse rien.
- **Icônes** : générées par `scripts/build-icones.mjs` (haltère verte sur fond sombre), y compris une icône « maskable » pour Android et une `apple-touch-icon` pour iOS.

## Données

- **Champ `source` ajouté à `Exercice`** (facultatif) : identifiant free-exercise-db des exercices de la bibliothèque. Il sert à rapprocher les exercices lors d'une fusion d'import et permettra de mettre à jour la bibliothèque plus tard. Pas d'index, donc pas de nouvelle version de schéma.
- **Brouillon de séance** : les valeurs modifiées mais pas encore validées et le nombre de séries prévues sont stockés dans `reglages` (clé `brouillon:<idSéance>`), écrits à chaque tap. Ils sont supprimés à la fin de la séance.
- **Minuteur** : l'échéance est stockée dans `reglages` (clé `repos`). Si la fin du repos remonte à plus d'une minute au retour dans l'appli, on n'émet pas d'alerte tardive.
- **Une seule séance en cours à la fois.** Relancer un modèle pendant une séance renvoie vers la séance en cours.
- **Séance terminée sans aucune série ni cardio** : supprimée (rien n'est enregistré). Les exercices sans série sont retirés de la liste de la séance à la fin.
- **Séance passée** : créée directement au statut « terminée », datée à midi ; ses séries reçoivent des horodatages fictifs ordonnés (midi + n minutes) pour que le pré-remplissage et les records restent cohérents. Changer la date d'une séance décale tous ses horodatages.
- **Exercices de la bibliothèque** : jamais effacés, seulement masqués (sinon ils réapparaîtraient en cas de réinstallation). Un exercice perso sans série est réellement supprimé (avec « Annuler »).
- **Gainage** : la colonne « reps » sert à noter les secondes.

## Règles métier

- **Records « meilleure charge à N reps »** : meilleure charge sur une série d'**au moins** N reps (une série 82,5×8 compte aussi pour 5 reps). En direct et dans le résumé, on n'annonce que le N le plus proche des reps faites, pour éviter 4 alertes pour une seule série.
- **Pas de record pour la toute première série d'un exercice** : il faut un historique à battre. Égaler un record ne compte pas.
- **Exercices au poids du corps (charge 0)** : record de répétitions max au lieu des records de charge ; 1RM non calculé.
- **Pré-remplissage** : on reprend aussi le statut échauffement de la série correspondante ; au-delà des séries de la dernière fois, la série reprise est une série de travail.
- **Propagation** : si vous modifiez la charge ou les reps d'une série avant de la valider, les séries suivantes non touchées reprennent ces nouvelles valeurs.
- **Valeurs par défaut sans historique** : 20 kg (barre), 0 kg (poids du corps), 10 kg sinon ; 10 reps ; 3 séries.
- **Durées de repos par défaut** : 2 min 30 pour les polyarticulaires, 1 min 30 pour l'isolation (d'après le champ `mechanic` de la source), 3 min pour squat, soulevé de terre et front squat. Un modèle peut surcharger la durée par exercice.
- **« Écart avec la dernière séance du même modèle »** : volume, nombre de séries et meilleure série (au 1RM estimé) de chaque exercice.
- **Courbes** : un point par semaine / mois / année = meilleure valeur de la période.
- **Séries par muscle** : semaine courante et 11 précédentes ; la bande verte représente la zone 10–20.
- **Exercices clés de l'accueil** : les 4 exercices les plus pratiqués sur 90 jours.
- **Rappel d'export** : affiché si au moins une séance existe et que la dernière sauvegarde date de 7 jours ou plus (ou n'a jamais eu lieu).

## Export / import

- **Format JSON** : `{ application: "carnet-muscu", version: 1, schemaBase, exporteLe, donnees: { exercices, modeles, seances, series, poids, cardio, reglages } }`. Les photos sont incluses en data URL base64. Un fichier d'une version plus récente est refusé avec un message clair.
- **CSV** : séparateur `;`, virgule décimale et BOM UTF-8 pour ouvrir directement dans Excel en français ; une ligne par série (échauffements compris, signalés).
- **Fusion** : exercices rapprochés par `source` puis par nom ; modèles par nom ; une séance qui a exactement le même début qu'une séance locale est ignorée ; une pesée à la même date est ignorée ; les réglages locaux sont conservés. Les identifiants sont renumérotés.
- **Remplacement** : pas de pop-up de confirmation ; une copie de sécurité est gardée en mémoire et un « Annuler » de 10 secondes permet de revenir en arrière.
- **« Dernière sauvegarde »** : mise à jour quand le partage aboutit ou que le téléchargement est lancé.

## Interface

- **Une seule série « active »** à la fois, avec un grand panneau ± (boutons de 60 px). Les autres séries sont des lignes compactes avec un bouton ✓ (validation en 1 tap). Le numéro de série est aussi le bouton « É ».
- **Saisie au clavier facultative** : toucher la valeur (charge, reps, poids) permet de la taper, utile pour passer de 20 à 100 kg. Les ± restent la voie principale.
- **Thème clair disponible** dans les réglages (sombre par défaut).
- **Pas de charge réglable** : 0,5 / 1 / 1,25 / 2 / 2,5 / 5 kg ; reps : 1 / 2 / 5.
- **Mise à jour de l'appli** : si une nouvelle version est détectée dans les 5 premières secondes du lancement et qu'aucune séance n'est en cours, elle est appliquée immédiatement (avant toute saisie) ; sinon un bandeau l'annonce et elle s'applique au prochain lancement. Le bouton « Mettre à jour » est masqué pendant une séance.
- **Rechargement pendant une séance** : l'URL `#/seance/…` rouvre directement la séance ; une relance depuis l'écran d'accueil du téléphone affiche « Reprendre ».

## Bibliothèque d'exercices

- 84 exercices de musculation + 8 types de cardio illustrés, choisis dans free-exercise-db (domaine public). L'« Air bike » a été écarté : il n'a pas d'image dans la source.
- Images : première photo de chaque exercice, redimensionnée à 520 px de large, WebP ~16 Ko en moyenne (1,5 Mo au total, mis en cache pour le hors-ligne).
- Les types de cardio de la bibliothèque alimentent la liste du formulaire cardio (avec « Autre » en saisie libre).
