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
- **Exercices au poids du corps (charge 0)** : record de répétitions max au lieu des records de charge ; max estimé non calculé.
- **Pré-remplissage** : on reprend aussi le statut échauffement de la série correspondante ; au-delà des séries de la dernière fois, la série reprise est une série de travail.
- **Propagation** : si vous modifiez la charge ou les reps d'une série avant de la valider, les séries suivantes non touchées reprennent ces nouvelles valeurs.
- **Valeurs par défaut sans historique** : 20 kg (barre), 0 kg (poids du corps), 10 kg sinon ; 10 reps ; 3 séries.
- **Durées de repos par défaut** : 2 min 30 pour les polyarticulaires, 1 min 30 pour l'isolation (d'après le champ `mechanic` de la source), 3 min pour squat, soulevé de terre et front squat. Un modèle peut surcharger la durée par exercice.
- **« Écart avec la dernière séance du même modèle »** : volume, nombre de séries et meilleure série (au max estimé) de chaque exercice.
- **Courbes** : un point par semaine / mois / année = meilleure valeur de la période.
- **Séries par muscle** : 52 semaines consultables ; à l'ouverture, la semaine courante si elle a déjà des séries, sinon la précédente ; section repliée si tout est à zéro. La bande verte représente la zone 10–20.
- **Tendances de l'accueil** : les 4 exercices les plus pratiqués sur 90 jours, avec leur tendance (voir plus bas).
- **Rappel d'export** : affiché si au moins une séance existe et que la dernière sauvegarde date de 7 jours ou plus (ou n'a jamais eu lieu). Jamais pendant une séance en cours.
- **Échauffements et modèle** : au démarrage d'une séance, le nombre de séries prévues = séries du modèle + nombre d'échauffements de la dernière fois (les échauffements s'ajoutent, ils ne remplacent pas des séries de travail).
- **Repos après un échauffement** : 45 s par défaut (réglable : aucun, 30, 45, 60 s), au lieu du repos de l'exercice.
- **Tendance d'un exercice** : meilleure valeur des 28 derniers jours (jusqu'à la dernière séance de l'exercice), comparée aux 28 jours d'avant (« sur 4 sem. ») et, à défaut, à la même fenêtre 12 semaines plus tôt. Mesure : max estimé ; charge max si toutes les séries dépassent 10 reps ; reps max au poids du corps ou à l'élastique. « Stable » sous 1 % (0,5 rep). Mini-courbe : meilleure valeur par semaine sur 12 semaines.
- **Records affichés** : une ligne par valeur différente (la charge à 1 rep, toujours égale à la charge max, n'est jamais affichée ; une charge à N reps identique à celle à plus de reps est masquée ; le max estimé égal à la charge max est masqué), avec la date et le record précédent (valeur avant la séance qui détient le record).
- **Poids du corps dans les courbes** : séries à 0 kg tracées en reps max ; si l'exercice n'a aucune série chargée (ou est à l'élastique), seule la courbe des reps est affichée. Pas de max estimé pour l'élastique.
- **Tendance du poids** : pente d'une régression linéaire sur les pesées des 30 derniers jours (au moins 2 pesées espacées de 7 jours), en kg/semaine. Objectif facultatif ; date estimée à partir de la moyenne sur 7 jours et de cette pente (non affichée au-delà de 2 ans ou si la tendance s'éloigne de l'objectif).
- **Résumé de fin de séance** : progrès par exercice d'abord (en vert), comparaison sur la meilleure série (max estimé, sinon charge puis reps) ; exercices sautés grisés en fin de liste ; le volume est relégué en « Total soulevé », sans pourcentage.
- **Mettre à jour le modèle** : proposé à la fin d'une séance faite depuis un modèle quand les exercices, l'ordre ou le nombre de séries de travail diffèrent ; le modèle reprend les exercices faits (au moins une série de travail), dans l'ordre de la séance ; le repos propre au modèle est conservé. « Annuler » restaure l'ancien modèle.
- **Remplacer un exercice** : si l'ancien n'a encore aucune série, le nouveau prend sa place avec le même nombre de séries prévues ; sinon l'ancien reste (avec ses séries faites) et le nouveau est inséré juste après avec les séries restantes. Sélecteur ouvert sur le premier muscle principal de l'ancien, exercices récents en premier.

## Export / import

- **Format JSON** : `{ application: "carnet-muscu", version: 1, schemaBase, exporteLe, donnees: { exercices, modeles, seances, series, poids, cardio, reglages } }`. Les photos sont incluses en data URL base64. Un fichier d'une version plus récente est refusé avec un message clair.
- **CSV** : séparateur `;`, virgule décimale et BOM UTF-8 pour ouvrir directement dans Excel en français ; une ligne par série (échauffements compris, signalés).
- **Fusion** : exercices rapprochés par `source` puis par nom ; modèles par nom ; une séance qui a exactement le même début qu'une séance locale est ignorée ; une pesée à la même date est ignorée ; les réglages locaux sont conservés. Les identifiants sont renumérotés.
- **Remplacement** : pas de pop-up de confirmation ; une copie de sécurité est gardée en mémoire et un « Annuler » de 10 secondes permet de revenir en arrière.
- **« Dernière sauvegarde »** : mise à jour quand le partage aboutit ou que le téléchargement est lancé.

## Interface

- **Une seule série « active »** à la fois : la ligne active EST le panneau ± (boutons de 60 px, 64 px de large sous 360 px), sans ligne en double. Les autres séries sont des lignes compactes avec un bouton ✓ (validation en 1 tap). Le numéro de série ne fait que sélectionner la ligne ; l'échauffement se marque avec le bouton « Échauff. » du panneau (fini les échauffements par accident).
- **Séance en direct en plein écran** : la barre d'onglets est masquée (un tap raté ne fait plus quitter la séance), on sort par ← ou « Terminer ». En-tête collant : chrono, « séries faites / prévues », Terminer, et une pastille par exercice (« 2/4 ») pour y sauter. Les exercices terminés se replient sur une ligne (touchez pour rouvrir).
- **Messages en bas d'écran**, au-dessus du minuteur. En changeant d'écran, les anciens messages disparaissent, sauf ceux qui proposent « Annuler ». Un record est marqué sur la ligne (bordure dorée, 🏆) avec un message court « Record : 82,5 × 8 ».
- **Minuteur** : après la validation d'une série (séance en direct), le repos s'affiche en plein écran : grand chrono dans un anneau qui se vide, −15 s / +15 s, « Ensuite : exercice · charge × reps », « Passer le repos ». « Voir la séance » (ou toucher « Ensuite ») le réduit en barre en bas d'écran ; toucher le chrono de la barre le remet en plein écran. Après un rechargement, le repos restauré s'affiche en barre. Pendant le plein écran, les messages (record…) passent en haut.
- **Réordonner** : fenêtre dédiée avec poignée à glisser et flèches ↑↓ ; l'ordre n'est enregistré qu'avec « Terminé ».
- **Lancement avec une séance en cours** : l'appli l'ouvre directement (au lieu de l'accueil).
- **Vocabulaire** : « Max estimé (1 rep) » au lieu de « 1RM estimé », « poids du corps » au lieu de « PDC » (une série au poids du corps s'écrit « 8 reps »), « Total soulevé » au lieu de « volume », « à 1 rep » au singulier.
- **Historique** : recherche (modèle ou exercice), filtre par modèle, en-têtes de mois collants, suppression par balayage vers la gauche (au-delà d'un tiers de la largeur) avec « Annuler ».
- **Filtre par muscle** (bibliothèque et sélecteur) : seulement les exercices où le muscle est principal ; ceux où il n'est que secondaire (ex. développé couché pour les triceps) sont derrière un bouton « + N exercices qui sollicitent aussi… » en fin de liste.
- **Pas de charge selon le matériel** : un réglage pour barre / machine / poulie… (2,5 kg par défaut) et un pour haltères et kettlebells (1 kg par défaut).
- **Photo d'exercice** : sans attribut `capture`, l'iPhone propose Photothèque ou Appareil photo.
- **Contrastes** : thème clair renforcé (vert, bleu, orange, rouge plus foncés), gris du thème sombre éclairci ; puces et segments à 48 px ; libellés de la barre d'onglets à 0,78 rem.
- **Import complet** : la date de dernière sauvegarde de l'appareil est conservée (celle du fichier est ignorée).
- **Cardio** : totaux de la semaine en cours et de la précédente (durée, séances, distance) ; allure en min/km quand une distance est saisie.
- **Saisie au clavier facultative** : toucher la valeur (charge, reps, poids) permet de la taper, utile pour passer de 20 à 100 kg. Les ± restent la voie principale.
- **Thème clair disponible** dans les réglages (sombre par défaut).
- **Pas de charge réglable** : 0,5 / 1 / 1,25 / 2 / 2,5 / 5 kg (haltères : 0,5 / 1 / 2 / 2,5 kg) ; reps : 1 / 2 / 5.
- **Mise à jour de l'appli** : si une nouvelle version est détectée dans les 5 premières secondes du lancement et qu'aucune séance n'est en cours, elle est appliquée immédiatement (avant toute saisie) ; sinon un bandeau l'annonce et elle s'applique au prochain lancement. Le bouton « Mettre à jour » est masqué pendant une séance.
- **Rechargement pendant une séance** : l'URL `#/seance/…` rouvre directement la séance ; une relance depuis l'écran d'accueil du téléphone l'ouvre aussi directement.

## Bibliothèque d'exercices

- 84 exercices de musculation + 8 types de cardio illustrés, choisis dans free-exercise-db (domaine public). L'« Air bike » a été écarté : il n'a pas d'image dans la source.
- Images : première photo de chaque exercice, redimensionnée à 520 px de large, WebP ~16 Ko en moyenne (1,5 Mo au total, mis en cache pour le hors-ligne).
- Les types de cardio de la bibliothèque alimentent la liste du formulaire cardio (avec « Autre » en saisie libre).
