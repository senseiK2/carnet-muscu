# Deuxième série de tests utilisateurs simulés (décembre 2026)

Version testée : celle avec la séance en plein écran et le repos plein écran (commit 16baf24).
Quatre testeurs simulés, iPhone émulé (320 à 430 px de large), thèmes sombre et clair.

| Testeur | Profil | Note |
|---|---|---|
| Marc | Développeur senior d'applis mobiles : confort, textes, couleurs, contrastes mesurés | 7,5/10 confort |
| Karim | Push/Pull/Legs 4×/semaine, une main, a utilisé Strong et Hevy | 7,5/10 |
| Léa | Débutante, découvre l'appli vide, ne lit pas l'aide | 6,5/10 clarté |
| Thomas | Accro aux chiffres, 12 mois d'historique injectés (198 séances, 4 606 séries) | 7/10 « je vois si je progresse » |

## Ce que tout le monde garde

- Le repos plein écran (anneau, gros chrono, « Ensuite », −15/+15 s).
- 1 tap par série faite comme prévu ; valeurs « Dernière fois » pré-remplies ; propagation d'une charge modifiée.
- Exercices terminés repliés « ✓ 80 × 8 · … » ; pastilles d'exercices.
- Aucune perte de données : réouverture directe sur la séance, repos et séries intacts.
- Les « Annuler » ; le filtre par muscle de la bibliothèque (corrigé).
- Calculs justes : Thomas a vérifié 9 chiffres à la main (tendances, records, séries par muscle, volume, pente du poids, date d'objectif, cardio, export) : tous corrects.
- Performances : 50 à 250 ms par écran avec un an de données (moins de 1 s même processeur ralenti ×4).

> **État (décembre 2026)** : les lots A, B, C et D sont faits (détails dans `DECISIONS.md`). Restent à décider : les demandes hors périmètre en fin de rapport.

## Lot A : pièges qui font perdre ou casser quelque chose (effort S, priorité absolue)

1. **« Terminer » clôt la séance sans confirmation** (les 4). Il est vert, en haut à droite, au même endroit que « Voir la séance » du repos : Karim a fermé sa séance Pull par un double tap. → bouton neutre (vert seulement quand tout est fait), confirmation « Il reste 12 séries — Terminer quand même ? » s'il reste des séries, taps ignorés 400 ms après la fermeture du repos ; « Terminer la séance » proposé dans la carte « Ensuite » après la dernière série.
2. **« Mettre à jour le modèle » retire les exercices sautés** (les 4) : après une séance incomplète, accepter vide le modèle. → ne jamais compter un exercice sauté comme un changement ; proposer seulement les vrais changements (remplacement, ajout, ordre, nombre de séries), idéalement avec une case par changement ; bouton discret.
3. **Les ✓ des séries pas encore faites sont vertes et actives** (Marc, Karim) : on les confond avec les séries validées et on valide la mauvaise série. → coches neutres (gris), validation seulement sur la ligne active.
4. **Après réouverture pendant un repos, la barre du minuteur cache « Valider »** (Karim) ; un tap a retiré 15 s sans qu'il le voie. → restaurer le repos en plein écran et recentrer la série active.
5. **En séance, le toast « Annuler » couvre « Valider »** pendant 6 s (Karim). → toasts en haut pendant une séance.
6. **En passant à l'exercice suivant, son nom passe sous l'en-tête** et « Valider » sort parfois de l'écran (Karim, Léa). → faire défiler jusqu'au début de la carte de l'exercice.
7. **« Échauff. » transforme la série 1 au lieu d'ajouter un échauffement** (Léa, Marc) : 20 séries prévues deviennent 19. → bouton « + Échauffement » qui ajoute une ligne en tête.

## Lot B : couleurs, textes inutiles, cohérence (effort S)

8. **Un seul vert par écran** (Marc) : jusqu'à 6 éléments verts en séance. « Terminer » neutre, coches neutres, « Échauff. » gris tant qu'inactif, ▶ des modèles neutres, « Créer » / « Nouveau » discrets.
9. **Contrastes du thème clair** (Marc, mesurés) : `--gris` #6b7487 → #5a6376 (4,3:1 → 5,5:1) ; bordures des champs #2f3542 → #6b7487 (sombre) et #d6dbe3 → #8a93a3 (clair).
10. **Tutoiement partout** (Marc, Léa) : aujourd'hui « Crée ta séance » côtoie « Pensez à sauvegarder », « Balayez », « Exportez ».
11. **Textes à supprimer ou raccourcir** (Marc, Léa), par exemple :
    - séance : « Première fois : valeurs par défaut » → « Première fois : commence léger » ; « Série 2 · validée » → « Série 2 » ;
    - Réordonner : supprimer « Faites glisser la poignée ≡, ou utilisez les flèches. » ;
    - résumé : supprimer « Meilleure série de chaque exercice. », le doublon « Aussi : charge max… », « Première séance de ce modèle : … » ;
    - Progrès : « Meilleure performance des 4 dernières semaines, comparée aux 4 semaines d'avant. » → « 4 dernières semaines vs 4 précédentes » ; « Max estimé » une seule fois dans l'en-tête au lieu de 20 ;
    - fiche exercice : paragraphe sous la courbe derrière un « ? » ; « 78,75 × 8 · 78,75 × 8 · 78,75 × 8 · 78,75 × 8 » → « 4 × 8 à 78,75 kg » ;
    - export, réglages, Plus, Corps : paragraphes explicatifs raccourcis (liste complète dans les rapports).
12. **Unités partout** (Léa) : « 20 kg × 10 » dans « Dernière fois », « Ensuite » et le résumé ; « 28,5 kg » en Progrès ; « kg par haltère » pour les haltères.
13. **Finitions** (Marc) : puces de Réglages coupées hors écran (retour à la ligne) ; pastilles d'exercices indistinctes (« Développé cou… » ×3) et à 40 px ; libellé « Repos » devant « −15 ⏱ 2:30 +15 » ; liens de 17 px de haut ; icône Modèles identique à Historique ; poubelles rouges ×10 dans Corps (balayage comme l'Historique) ; « Lancez « Muscu » » dans l'Aide.

## Lot C : chiffres plus justes et historique plus pratique (effort S à M)

14. **Tractions / dips lestés** (Thomas) : le lest est compté comme la charge totale (« max estimé 9,3 kg ») et efface 10 mois de reps. → notion de lest (poids du corps + lest, avec la dernière pesée) ou courbe des reps conservée et lest à part.
15. **Exercices faits à plus de 10 reps** (Thomas) : mollets à 12 reps, élévations latérales, leg extension paraissent « stables » ou sont mesurés sur les séries ratées. → mesurer la meilleure série (charge puis reps : « 12 kg × 14, +2 reps ») quand le max estimé ne s'applique pas.
16. **Historique : chercher par date** (« septembre », « 3 sept » → 0 résultat) et sélecteur de mois.
17. **Résumé : progrès en reps et en volume** par exercice (« +3 reps »), pas seulement la meilleure série.
18. **Fiche exercice : périodes 3 mois / 1 an / Tout** au lieu de Semaine / Mois / Année (« Année » = 2 points trompeurs) ; dates des records avec l'année ; « voir tout » après 12 séances.
19. **Accueil : épingler ses exercices clés** (aujourd'hui choisis au nombre de séries : mollets et latérales devant le rowing).
20. **Historique : « kg soulevés »** non comparable entre Push / Pull (poids du corps = 0) → à retirer de la liste ou comparer seulement au même modèle.
21. **Ouvrir une ancienne séance sur son résumé** (avec « Corriger ») plutôt qu'en mode édition ; retour du résumé vers l'Historique.
22. **Cardio** : vitesse en km/h pour le vélo, totaux par mois.
23. **Séries par muscle** : vue sur plusieurs semaines d'un coup (grille ou mini-courbe), valeurs arrondies pour les débutants.

## Lot D : premier contact d'une débutante (effort S à M)

24. **Accueil** : expliquer Push / Pull / Legs en une ligne (« Push = haut du corps : pecs, épaules, triceps ») ; supprimer le paragraphe sur − / + et ✓.
25. **Sauvegarde sans jargon** : « Faire une copie de mes données » au lieu de « Sauvegarde complète (JSON) » ; « Récupérer une copie (nouveau téléphone) — inutile au quotidien » pour l'import ; rappel « Tes séances sont seulement sur ce téléphone ».
26. **Créer un modèle** : titre « Nouveau modèle », champ vide avec exemple, choix de plusieurs exercices d'un coup, filtre « Jambes » regroupant quadriceps, ischios, fessiers, mollets, message « Modèle enregistré » + « Lancer ».
27. **Corps** : champ du poids vide au premier usage (et non « 75 kg »).

## Demandes hors du périmètre initial (à décider)

Exclues du cahier des charges de départ, mais demandées par les testeurs :

- **Supersets** (Karim, et toi) : lier deux exercices, repos seulement après le second.
- Suggestion de charge (« 4 × 8 réussi → +2,5 kg ? »), note par exercice (réglage du siège), calcul des disques (Karim).
- Import d'un tableur CSV « date;exercice;charge;reps », export CSV des pesées et du cardio (Thomas).

## Points de désaccord

- « Passer le repos » : Marc le veut en « Passer » vert (action naturelle sous le pouce), Léa en gris (attendre est l'action normale). Proposition : bouton neutre « Passer » ; le vert reste réservé à « Valider la série ».
