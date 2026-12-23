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
- **Propagation** : si vous modifiez la charge ou les reps d'une série (avant ou après l'avoir validée), les séries suivantes qui prévoyaient la même valeur la reprennent, champ par champ. Une pyramide (80, 85, 90) ou une ligne réglée à la main ne bouge pas.
- **Dernière fois** : celle du même modèle d'abord (un jour lourd et un jour léger ne se mélangent pas), sinon la plus récente, tous modèles confondus.
- **Je m'arrête là** (menu ⋯) : garde les séries faites d'un exercice et retire le reste du plan.
- **Pesées** : entre 20 et 300 kg, jamais dans le futur ; toucher une mesure l'ouvre pour la corriger ou la supprimer.
- **Conseils de charge** (`src/lib/coach.ts`) : double progression, avec l'objectif toujours affiché (« Vise 14 partout pour passer à 11 kg »). Dans l'ordre : reprise à 90 % après 3 semaines d'arrêt (80 % après 8), rien au-dessus dès 14 jours ; charge ratée la dernière fois : reprendre à la dernière tenue ; séance plus légère : revenir à la vraie charge si elle était tenue ; objectif atteint partout : un cran de plus, davantage s'il restait 3 reps de marge ou après une longue pause ; quatre séances sans une rep de plus et sous les reps visées : alléger une fois, puis ajouter une série. Tractions et dips : pourcentages sur le total, poids du corps compris. Le conseil s'affiche aussi pendant le repos, avant de recharger la barre. Rien ne change sans l'accord de l'utilisateur. Vérifié sur des mois simulés après la 2e revue (23 décembre 2026), où 18 conseils sur 112 étaient mauvais.
- **Reps proposées** : les reps visées, même après une dernière série un peu ratée (à 2 reps près) ; au-delà des reps visées, ce qui a été fait la dernière fois.
- **Échauffement** : un tap pose 1 à 3 paliers selon la charge (jamais sous la barre), un second les retire ; muscle déjà travaillé : un seul palier.
- **Dégressive et échec** : notés depuis l'écran de repos. Une dégressive compte dans les kg soulevés, pas dans le nombre de séries, les records ni les tendances, et n'est pas reprise la fois suivante. 0 rep = barre ratée.
- **Max estimé** : formule de Brzycki (Epley donnait 95 × 2 au-dessus d'un vrai 100 × 1) ; jamais affiché en isolation, au poids du corps ni à l'élastique.
- **Séance proposée** : le modèle le plus en retard sur son propre rythme, pour qu'un écart n'en fasse oublier aucun.
- **Bibliothèque corrigée** : muscles et repos revus d'après les études (`src/data/corrections.json`) ; appliqué une fois aux bases existantes, sauf là où l'utilisateur a changé quelque chose. Deux photos par exercice (départ, arrivée) et une consigne courte.
- **216 exercices** : 132 ajoutés en décembre 2026 (`scripts/exercices-en-plus.mjs`), avec muscles, repos et consigne écrits à la main ; photos de free-exercise-db, sauf pour onze d'entre eux, absents de cette base. Ils arrivent dans les bases existantes, sauf si l'utilisateur en a déjà créé un du même nom. La recherche comprend aussi les noms anglais.
- **Bip de fin de repos** : iOS mélange le son d'une appli web à la musique sans baisser celle-ci (lu dans le code de WebKit : même le type « transient » ne le fait pas). Le bip « Fort », par défaut, est donc plus riche et répété : environ 11 dB de plus que l'ancien, gardé sous « Doux ».
- **Barre du bas sur iPhone** : iOS 26 et suivants la remontent quand la page devient plus courte que l'écran. La page garde donc au moins la hauteur de l'écran, et un défilement d'un pixel remet la barre en place après un changement d'écran (`src/lib/ecran.ts`).
- **Copies automatiques** : après chaque séance et avant tout import, les 5 dernières, dans une seconde base du téléphone, dont toujours la plus complète (des données effacées par erreur ne la chassent pas). Base vide : l'accueil propose de la récupérer. Elles ne remplacent pas une copie sortie du téléphone.
- **Photo d'un exercice** : toucher son nom, en séance ou sur l'accueil, ouvre la photo en grand et les muscles.
- **Kg soulevés** : aux haltères la charge est notée par haltère, les deux sont comptés (sauf exercice à un seul haltère tenu à deux mains).
- **Séance oubliée** : plus de 3 h sans série, elle est close à la réouverture, à l'heure de sa dernière série, avec « Reprendre » pour annuler.
- **Écriture refusée** : on le dit toujours et la saisie reste ; la connexion à la base est rouverte et l'écriture tentée une seconde fois. Base impossible à ouvrir : écran de secours, qui n'efface rien.
- **Une copie se récupère toujours** : à l'import, une série sans séance est laissée de côté (et comptée), une série d'un exercice disparu recrée l'exercice, masqué. Fusion par identité de séance (`uid`, sinon le début).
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
- **Résumé de fin de séance** : progrès par exercice d'abord (en vert), comparaison sur la meilleure série (la plus lourde, puis le plus de reps) avec, en dessous, l'écart de reps et de volume totaux (« +3 reps · +120 kg de volume ») ; exercices sautés grisés en fin de liste ; le volume est relégué en « Total soulevé », sans pourcentage. « Séance enregistrée ! » seulement juste après « Terminer » : ouvert depuis l'historique ou une fiche, le résumé est une simple fiche de la séance (← revient en arrière, « Corriger la séance » ouvre l'édition).
- **Mettre à jour le modèle** : seuls les vrais changements sont proposés, une case par changement (cochées par défaut), bouton discret : exercice remplacé à sa place pendant la séance (et fait), exercice ajouté et fait, séries en plus, ordre des exercices du modèle effectivement faits (les sautés gardent leur place). Un exercice sauté ou fait avec moins de séries n'est jamais un changement (fatigue, manque de temps). Les remplacements sont notés dans la séance (champ `remplacements`, non indexé : pas de nouvelle version de base). « Annuler » restaure l'ancien modèle.
- **Remplacer un exercice** : si l'ancien n'a encore aucune série, le nouveau prend sa place avec le même nombre de séries prévues ; sinon l'ancien reste (avec ses séries faites) et le nouveau est inséré juste après avec les séries restantes. Sélecteur ouvert sur le premier muscle principal de l'ancien, exercices récents en premier.
- **Tendances (Progrès, accueil)** : la mesure dépend de l'exercice. Élastique : reps. Poids du corps : reps des séries sans lest s'il y en a sur les 12 dernières semaines, sinon le lest. Autres : max estimé si au moins la moitié des séries chargées récentes sont à 10 reps ou moins, sinon « meilleure série » (charge puis reps, ex. « 12 × 14 », écart en reps si la charge n'a pas changé, en kg sinon). « Max estimé » n'est plus répété sur chaque ligne : il est indiqué une fois (« max estimé sauf mention »).
- **Exercices au poids du corps** : pas de max estimé (la charge saisie est un lest) ; fiche avec la courbe des reps (séries sans lest) et une courbe « Lest max » à part ; records renommés « Lest max », « Meilleur lest à N reps ».
- **Exercices épinglés** : l'étoile de la fiche exercice épingle l'exercice sur l'accueil (réglage `epingles`) ; sans épingle, l'accueil montre les 4 exercices les plus pratiqués sur 90 jours. Les épingles ne sont pas reprises par une fusion d'import (identifiants renumérotés).

## Export / import

- **Format JSON** : `{ application: "carnet-muscu", version: 1, schemaBase, exporteLe, donnees: { exercices, modeles, seances, series, poids, cardio, reglages } }`. Les photos sont incluses en data URL base64. Un fichier d'une version plus récente est refusé avec un message clair.
- **CSV** : séparateur `;`, virgule décimale et BOM UTF-8 pour ouvrir directement dans Excel en français ; une ligne par série (échauffements compris, signalés).
- **Fusion** : exercices rapprochés par `source` puis par nom ; modèles par nom ; une séance qui a exactement le même début qu'une séance locale est ignorée ; une pesée à la même date est ignorée ; les réglages locaux sont conservés (l'écran le dit). Sur un téléphone vide, un seul bouton « Tout récupérer », qui remplace tout, réglages compris. Les identifiants sont renumérotés.
- **Remplacement** : pas de pop-up de confirmation ; une copie de sécurité est gardée en mémoire et un « Annuler » de 10 secondes permet de revenir en arrière.
- **« Dernière sauvegarde »** : mise à jour quand le partage aboutit ou que le téléchargement est lancé.

## Style « La fonte »

- **Direction** : fond fonte, texte craie, couleurs des disques olympiques. L'action principale est un bouton craie (plus de vert) ; le jaune marque la série active, l'élément choisi et les records ; le vert ne sert qu'aux progrès. Remplace les règles « vert » décrites plus bas.
- **Police** : Saira Extra Condensed (licence OFL), embarquée dans l'appli pour rester hors-ligne ; titres partout, tous les textes en séance et au repos.
- **Exercice actif en grand** : dessin de la charge, poids et reps en grands chiffres (toujours modifiables au clavier), séries du jour face à la dernière fois. Les autres exercices tiennent sur une ligne à toucher ; les pastilles d'en-tête disparaissent. La photo de l'exercice est dans le menu ⋯.
- **Dessin selon le matériel** : barre (20 kg) et barre EZ (10 kg) avec les disques de chaque côté, haltère, kettlebell, pile de plaques (machine, poulie), lest suspendu ; sans charge, un bâton de craie par rep (60 au plus). Les crans de la pile sont indicatifs. Disques supposés : 25, 20, 15, 10, 5, 2,5 et 1,25 kg ; ce qui ne tombe pas juste est signalé.
- **Accueil** : une seule séance mise en avant, avec sa barre la plus lourde, « Commencer » puis les exercices et la première série prévue. La séance proposée est celle qui a suivi, la dernière fois, le modèle qu'on vient de faire (à défaut, la suivante dans la liste). Toucher un autre modèle le met en avant sans le lancer : deux taps au lieu d'un, mais on voit ce qui est prévu et on ne lance rien par erreur.
- **Rappel de sauvegarde** : sous les exercices, plus en tête d'écran.
- **Onglets** : Séance, Historique, Progrès, Plus. « Corps » (poids et cardio) passe dans « Plus ».
- **Jamais fait** : l'accueil montre alors le nombre de séries du modèle, pas la charge et les reps de départ (10 reps), qui ne sont qu'une proposition en séance.
- **Reps du modèle** : réglage facultatif par exercice. Réglé, il est proposé à chaque série de travail, avec la charge de la dernière fois ; vide, on reprend aussi les reps de la dernière fois (10 si jamais fait).
- **Résumé** : la meilleure série de la séance dessinée (un record d'abord, à la barre si possible), trois grands chiffres, puis une seule liste par exercice : meilleure série, écart avec la dernière fois, record. Une séance saisie après coup n'affiche pas de durée.
- **Autres écrans** : pas de cartes encadrées, des sections séparées par de l'air et des traits fins ; police condensée partout sauf dans les textes longs (classe `lecture`). Historique avec le jour en grand ; fiche d'exercice avec sa charge max dessinée ; plus de photos dans la liste des tendances, plus d'icônes dans « Plus ».
- **Icône** : le bout d'une barre chargée, 25 rouge, 20 bleu, 15 jaune (`npm run icones`). Sur iPhone, l'icône déjà installée ne change pas toute seule ; ne jamais conseiller de supprimer l'appli sans sauvegarde, cela efface ses données.
- **Supersets** : liste de groupes d'exercices sur le modèle et sur la séance (champ facultatif, sans migration ; les anciennes sauvegardes restent lisibles). On enchaîne sans repos dans l'ordre du groupe ; le repos vient à la fin du tour et prend le plus long des exercices qui continuent. Échauffements d'abord. Quand un exercice a plus de séries, les dernières se font seules, avec repos. Un superset changé en séance est proposé pour le modèle dans le résumé.
- **Repos** : le minuteur est un disque rouge qui se vide ; réduit, il tient sur une ligne pour ne pas cacher « Valider ».
- **Saisies refusées** : charge au-delà de 700 kg, 0 rep, plus de 100 reps (600 au poids du corps, pour le gainage en secondes). L'ancienne valeur revient, avec un message.
- **Premier record** : la première séance d'un exercice fixe la référence ; un type de record n'est battu que s'il existait dans une séance précédente.
- **Séance passée quittée vide** : supprimée en quittant l'écran.

## Interface

- **Une seule série « active »** à la fois : la ligne active EST le panneau ± (boutons de 60 px, 64 px de large sous 360 px), sans ligne en double, et seul son bouton « Valider la série » valide (1 tap pour une série faite comme prévu). Sur les autres lignes, le ✓ des séries à faire est gris, en pointillés : le toucher choisit la ligne, il ne valide pas (on validait la mauvaise série). Après une validation, on reste sur l'exercice en cours tant qu'il lui reste des séries ; en passant à l'exercice suivant, l'écran défile jusqu'au début de sa carte (nom et « Dernière fois » visibles).
- **Échauffement** : « + Échauffement » (à côté de « + Série ») ajoute une ligne d'échauffement juste avant la prochaine série à faire, à ~50 % de sa charge (arrondie au pas) et 10 reps ; les séries prévues ne bougent pas. La bascule « Échauff. » du panneau ne sert plus qu'à corriger une série déjà validée.
- **Terminer** : bouton neutre (vert seulement quand toutes les séries sont faites). S'il reste des séries, une feuille demande « Il reste N séries » avec « Continuer la séance » (mis en avant) et « Terminer quand même » : exception assumée à la règle « pas de confirmation », car terminer par erreur est le seul geste qui casse une séance. Les taps sont ignorés 400 ms après la fermeture du repos plein écran (double tap sur « Voir la séance »). Après la dernière série, le repos plein écran propose « Terminer la séance ».
- **Séance en direct en plein écran** : la barre d'onglets est masquée (un tap raté ne fait plus quitter la séance), on sort par ← ou « Terminer ». En-tête collant : chrono, « séries faites / prévues », Terminer, et une pastille par exercice (« 2/4 ») pour y sauter. Les exercices terminés se replient sur une ligne (touchez pour rouvrir).
- **Messages en bas d'écran**, au-dessus du minuteur ; pendant une séance en direct, un seul à la fois, sur l'en-tête (ils ne cachent ni l'exercice, ni « Valider », ni « Passer »). En changeant d'écran, les anciens messages disparaissent, sauf ceux qui proposent « Annuler » ou une autre action (« Lancer »). Un record est marqué sur la ligne (bordure dorée, 🏆) avec un message court « Record : 82,5 kg × 8 ».
- **Minuteur** : après la validation d'une série (séance en direct), le repos s'affiche en plein écran : grand chrono dans un anneau qui se vide, −15 s / +15 s, « Ensuite : exercice · charge × reps », « Passer le repos ». « Voir la séance » (ou toucher « Ensuite ») le réduit en barre en bas d'écran ; toucher le chrono de la barre le remet en plein écran. Après un rechargement ou un retour dans l'appli pendant un repos, il revient en plein écran (la barre cachait « Valider »), et la série active est recentrée. « Passer le repos » est neutre : le vert reste réservé à « Valider la série ».
- **Réordonner** : fenêtre dédiée avec poignée à glisser et flèches ↑↓ ; « Annuler » en haut à gauche (et Échap), l'ordre n'est enregistré qu'avec « Terminé ».
- **Un seul vert par écran** : le vert est réservé à l'action principale (« Valider la série », « Reprendre »…). « Terminer », les ▶ des modèles, « Nouveau », « Créer », « Passer » et les coches sont neutres.
- **Tutoiement partout**, textes explicatifs raccourcis ou rangés derrière un « ? ».
- **Unités partout** : « 80 kg × 8 » ; listes de séries regroupées (« 80 kg × 8, 8, 7 », « 4 × 8 à 78,75 kg », « 3 × 10 reps ») dans « Dernière fois », les exercices repliés et la fiche exercice ; « kg par haltère » rappelé dans le panneau pour les haltères. Records de charge affichés exacts (31,25 kg), max estimé au dixième.
- **Pastilles d'exercices** : 44 px, nom court distinctif (premier mot long abrégé : « Dév. couché barre »).
- **Lancement avec une séance en cours** : l'appli l'ouvre directement (au lieu de l'accueil).
- **Vocabulaire** : « Max estimé (1 rep) » au lieu de « 1RM estimé », « poids du corps » au lieu de « PDC » (une série au poids du corps s'écrit « 8 reps »), « Total soulevé » au lieu de « volume », « à 1 rep » au singulier.
- **Historique** : recherche (modèle, exercice ou date : « septembre », « 3 sept »), sélecteur de mois, filtre par modèle, en-têtes de mois collants, suppression par balayage vers la gauche (au-delà d'un tiers de la largeur) avec « Annuler ». Toucher une séance terminée ouvre son résumé. Les « kg soulevés » ne sont plus listés (incomparables entre Push et Pull).
- **Fiche exercice** : périodes 3 mois / 1 an / Tout (granularité semaine, ou mois pour « Tout » au-delà d'un an) ; explications derrière « ? » ; dates des records avec l'année ; 12 dernières séances puis « Voir les N séances ».
- **Séries par muscle** : vue « Semaine » ou « Moyenne 4 sem. » (4 semaines complètes, sans celle en cours), valeurs arrondies à l'unité.
- **Création d'un modèle** : titre « Nouveau modèle », nom vide avec exemple, choix de plusieurs exercices d'un coup (dans ce mode, toucher coche ; « Ajouter N exercices »), filtre « Jambes » (quadriceps, ischios, fessiers, mollets, adducteurs, abducteurs), puis « Enregistrer le modèle » → message « Modèle enregistré » avec « Lancer ». Un nouveau modèle quitté vide est supprimé ; sans nom, il s'appelle « Mon modèle ».
- **Sauvegarde sans jargon** : « Faire une copie de mes données » (JSON), « Tableur (Excel, Numbers…) » (CSV), « Récupérer une copie » pour l'import (« Nouveau téléphone… Inutile au quotidien ») ; rappel « Tes séances sont seulement sur ce téléphone ».
- **Filtre par muscle** (bibliothèque et sélecteur) : seulement les exercices où le muscle est principal ; ceux où il n'est que secondaire (ex. développé couché pour les triceps) sont derrière un bouton « + N exercices qui sollicitent aussi… » en fin de liste.
- **Pas de charge selon le matériel** : un réglage pour barre / machine / poulie… (2,5 kg par défaut) et un pour haltères et kettlebells (1 kg par défaut).
- **Photo d'exercice** : sans attribut `capture`, l'iPhone propose Photothèque ou Appareil photo.
- **Contrastes** : thème clair renforcé (vert, bleu, orange, rouge plus foncés, gris #5a6376), gris du thème sombre éclairci ; bordures des champs plus marquées (#6b7487 sombre, #8a93a3 clair) ; puces et segments à 48 px (puces des réglages à la ligne) ; libellés de la barre d'onglets à 0,78 rem.
- **Import complet** : la date de dernière sauvegarde de l'appareil est conservée (celle du fichier est ignorée).
- **Cardio** : totaux de la semaine en cours et de la précédente (durée, séances, distance) et des 6 derniers mois ; allure en min/km pour la course et la marche, vitesse en km/h pour le reste (vélo, rameur…).
- **Poids de corps** : champ vide à la toute première pesée (exemple « 75 ») ; suppression d'une mesure par balayage, comme l'historique.
- **Accueil, première visite** : une ligne explique Push / Pull / Legs (« Push = pecs, épaules, triceps… ») ; plus de paragraphe sur − / + et ✓.
- **Saisie au clavier facultative** : toucher la valeur (charge, reps, poids) permet de la taper, utile pour passer de 20 à 100 kg. Les ± restent la voie principale.
- **Thème clair disponible** dans les réglages (sombre par défaut).
- **Pas de charge réglable** : 0,5 / 1 / 1,25 / 2 / 2,5 / 5 kg (haltères : 0,5 / 1 / 2 / 2,5 kg) ; reps : 1 / 2 / 5.
- **Mise à jour de l'appli** : si une nouvelle version est détectée dans les 5 premières secondes du lancement et qu'aucune séance n'est en cours, elle est appliquée immédiatement (avant toute saisie) ; sinon un bandeau l'annonce et elle s'applique au prochain lancement. Le bouton « Mettre à jour » est masqué pendant une séance.
- **Rechargement pendant une séance** : l'URL `#/seance/…` rouvre directement la séance ; une relance depuis l'écran d'accueil du téléphone l'ouvre aussi directement.

## Bibliothèque d'exercices

- 84 exercices de musculation + 8 types de cardio illustrés, choisis dans free-exercise-db (domaine public). L'« Air bike » a été écarté : il n'a pas d'image dans la source.
- Images : première photo de chaque exercice, redimensionnée à 520 px de large, WebP ~16 Ko en moyenne (6,7 Mo au total, mis en cache pour le hors-ligne).
- Les types de cardio de la bibliothèque alimentent la liste du formulaire cardio (avec « Autre » en saisie libre).

## Vitesse et longue durée

- Vérifié avec 5 ans de données fictives (905 séances, 22 000 séries) et un processeur ralenti ×4. Les séries se lisent d'un bloc puis se trient en mémoire : les filtres de Dexie avancent ligne à ligne, dix fois plus lents. L'historique et la liste des pesées s'affichent par paquets.
- **Retour en arrière** : la recherche, les filtres et la place dans la liste sont retrouvés.
- **Minuteur de l'iPhone** : une appli web ne peut pas sonner écran verrouillé. Réglage facultatif (« Non », « Sur un bouton », « Tout seul ») qui ouvre le raccourci « Repos » de l'app Raccourcis avec la durée du repos. « Tout seul » part à chaque série validée, après l'enregistrement ; Raccourcis passe alors devant l'appli. Notifications par un service gratuit (ntfy) étudiées et écartées : peu fiables sur iPhone fin 2026.
- **Appli native** : étudiée et écartée (décembre 2026). Gratuite, elle doit être renouvelée tous les 7 jours par un outil non officiel ; sinon, compte Apple à 99 $ par an.
- **Service worker maison** (`src/sw.ts`) : mêmes caches que Workbox, mais huit téléchargements à la fois (première installation trois fois plus rapide), repris s'ils sont coupés. Une nouvelle version s'installe quand on quitte l'appli, jamais sous le doigt ni pendant une séance.
- **Notes de la 2e revue** (7 agents, 23 décembre 2026, avant ces corrections) : 8,1 pour l'appli entière ; vitesse 8,7, design 8,2, iPhone 7,8, code 7,7, usage 7,7, face aux autres applis 7,6, science 7,3.
