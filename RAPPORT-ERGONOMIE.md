# Synthèse des tests utilisateurs simulés (décembre 2026)

Quatre testeurs simulés ont manipulé l'appli dans un iPhone émulé :

| Testeur | Profil | Ce qu'il a regardé |
|---|---|---|
| Karim | Push/Pull/Legs, 4 séances/semaine, une main à la salle | Vitesse de saisie, zone du pouce, minuteur |
| Léa | Débutante, ne lit pas l'aide | Prise en main, vocabulaire, création d'un modèle |
| Thomas | Accro aux données, 11 mois d'historique (≈ 5 000 séries) | Courbes, records, historique, sauvegarde |
| Designer UX | Audit mesuré sur 4 tailles d'iPhone | Cibles tactiles, contrastes, zone du pouce |

## Ce que tout le monde aime (à garder)

- « Dernière fois » + valeurs pré-remplies, ✓ en 1 tap, gros boutons ±, propagation d'une charge modifiée aux séries suivantes.
- Minuteur qui part tout seul ; séance intacte après fermeture de l'appli.
- Recherche tolérante (« squat goblet », « fesse », « hip trust »).
- « Annuler » au lieu des pop-ups ; rappel de sauvegarde ; export / import fiable (vérifié au comptage).
- Rapidité : moins de 250 ms par écran avec 5 000 séries.

## Déjà corrigé

- **Modèles impossibles à modifier** dès qu'ils contenaient un exercice (ajout, ± séries, repos, réordonner). Les objets lus en base devenaient des proxys Svelte qu'IndexedDB ne sait pas copier. Corrigé dans `src/lib/live.svelte.ts` et ajouté au script de parcours.

## État (décembre 2026)

Les 27 propositions des 4 lots ci-dessous sont implémentées. Les choix de détail sont notés dans `DECISIONS.md` ; le script `scripts/parcours-e2e.cjs` vérifie les principaux nouveaux comportements (plein écran, repos court après échauffement, record sur la ligne, « Ensuite », Remplacer, mise à jour du modèle, balayage dans l'historique, ouverture directe de la séance en cours).

## Propositions classées

Effort : S = petit, M = moyen, L = gros.

### Lot 1 : défauts de logique et bugs (effort S, impact fort)

1. **Les échauffements mangent les séries prévues** : un modèle à 4 séries n'en propose plus que 2 de travail quand la dernière fois comptait 2 échauffements. Les échauffements doivent s'ajouter aux séries du modèle. *(Karim)*
2. **Pas de repos de 2:30 après un échauffement** : repos court (45 s) ou aucun. *(Karim)*
3. **Exercices au poids du corps** (tractions, dips) : la courbe trace 0 kg ; tracer les répétitions max à la place. *(Thomas)*
4. **Toucher le numéro de série le transforme en échauffement** par accident : garder le bouton É dans le panneau uniquement. *(Léa)*
5. **Axe « 2025, 2025, 2026 »** en vue Année ; valeur d'un point illisible au doigt (légende remplie seulement au survol). *(Thomas, Léa)*
6. Débordements sur petit écran : charge tronquée « 57, », champ du poids de 7 px dans Corps ; ▷ qui chevauche « il y a 4 j » sur l'accueil. *(Designer)*
7. « Créer « … » » ne doit jamais être le premier résultat de recherche quand d'autres existent. *(Karim)*

### Lot 2 : écran de séance plus ergonomique (effort S à M, impact fort)

8. **Mode séance plein écran** : pas de barre d'onglets pendant une séance en direct (un tap raté fait quitter la séance), minuteur posé tout en bas dans la zone du pouce. *(les 4)*
9. **En-tête collant** : chrono, « 5/21 séries » et Terminer toujours visibles. *(Designer)*
10. **Toasts en bas**, au-dessus du minuteur ; le record s'affiche sur la ligne validée (bordure dorée) plutôt qu'en bandeau qui cache l'écran, sans décimales ni jargon (« Record : 67,5 × 7 »). *(les 4)*
11. **Minuteur enrichi** : −15 s, et « Ensuite : Développé couché · 65 kg × 8 ». *(Karim, Designer)*
12. **Ligne active et panneau ± fusionnés** (plus de doublon, pas de saut d'écran) ; **exercices terminés repliés** sur une ligne ; pastilles « 3/7 » pour sauter d'un exercice à l'autre. *(Designer)*
13. **Bouton « Remplacer »** (machine prise) : sélecteur filtré sur les mêmes muscles, exercices récents en premier. En fin de séance, proposer de mettre à jour le modèle. *(Karim)*
14. Réordonner par appui long + glisser au lieu d'un tap par place. *(Karim)*

### Lot 3 : « Est-ce que je progresse ? » (effort M, impact fort)

15. **Tendance par exercice** dans Progrès et sur l'accueil : max estimé actuel, écart sur 4 et 12 semaines (« +4,2 kg ↑ », « stable »), mini-courbe. Inspiration : Tendances d'Apple Forme. *(Thomas, Léa, Designer)*
16. **Progrès réorganisé** : exercices et tendances en premier ; séries par muscle ouvertes sur la dernière semaine complète, repliées si tout est à zéro, historique au-delà de 12 semaines. *(les 4)*
17. **Records dédoublonnés** : une ligne par valeur différente, avec date et record précédent. *(Thomas, Léa)*
18. **Résumé de fin positif** : progrès par exercice en vert ; volume relégué en petit, sans « −18 % » rouge quand on a sauté un exercice ; « 0 min » et « 0 exercice en record » remplacés par des phrases. *(les 4)*
19. Poids : écart de tendance (« −0,3 kg/sem. »), objectif facultatif. Inspiration : Happy Scale. *(Thomas)*

### Lot 4 : clarté et finitions (effort S à M, impact moyen)

20. **Vocabulaire en clair** : « Max estimé » au lieu de « 1RM est. », « Poids du corps » au lieu de « PDC », « Échauff. », petit « ? » sur « séries effectives » ; « à 1 reps » → « à 1 rep ». *(Léa)*
21. Historique : recherche / filtre par modèle, en-têtes de mois, suppression par balayage au lieu d'une poubelle par ligne. *(Thomas, Designer)*
22. Premier lancement : carte « Crée ta séance », sous-titre des modèles (« Pectoraux, épaules, triceps »). *(Léa)*
23. Pas de charge selon le matériel (1 kg haltères, 2,5 kg barre) ; pas de max estimé pour élastique. *(Léa)*
24. Photo d'exercice : laisser le choix Photothèque / Appareil photo. *(Léa)*
25. Contrastes du thème clair, filtres et onglets à 48 px, libellés de la barre d'onglets plus lisibles. *(Designer)*
26. Ouvrir directement la séance en cours au lancement ; pas de rappel de sauvegarde pendant une séance. *(Karim)*
27. Cardio : total par semaine, allure. *(Thomas)*

## Inspirations retenues

Strong et Hevy (séance plein écran, PR marqué sur la ligne, « Replace exercise », mise à jour du modèle), Apple Forme / Santé (tendances avec flèche, résumé d'abord), Happy Scale / Withings (tendance du poids en une phrase), Strava (récap positif, efforts remarquables), Things 3 / Gmail (« Annuler » en bas d'écran), Mail iOS (balayage pour supprimer). Les comparaisons viennent des connaissances des testeurs, sans recherche web.
