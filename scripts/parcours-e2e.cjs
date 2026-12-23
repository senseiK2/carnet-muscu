const { chromium } = require('playwright');
const fs = require('fs');
// Parcours complet dans Chromium (390×844). Prérequis : npm run build && npx vite preview --port 4173
const D = require('os').tmpdir() + '/';
const URL = process.env.URL_APPLI ?? 'http://localhost:4173/carnet-muscu/';
const ok = (c, m) => { if (!c) throw new Error('ÉCHEC : ' + m); console.log('✓ ' + m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, acceptDownloads: true });
  const p = await ctx.newPage();
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') erreurs.push('console: ' + m.text()); });
  const nb = (t) => p.evaluate((t) => window.db[t].count(), t);
  const shot = (n) => p.screenshot({ path: D + n + '.png' });

  await p.goto(URL);
  await p.waitForSelector('button.modele');

  // 0) Séance passée ouverte puis quittée sans rien saisir : rien ne reste
  await p.click('text=Autre date');
  await p.click('text=Saisir cette séance');
  await p.waitForSelector('text=Séance vide');
  await p.click('text=Fermer'); await p.waitForTimeout(300);
  ok((await nb('seances')) === 0, 'séance passée quittée vide : pas gardée');
  await p.goto(URL + '#/'); await p.waitForSelector('button.modele');

  // 1) Séance passée (hier) Push A : 2 séries au développé couché à 80 kg
  await p.click('text=Autre date');
  await p.selectOption('.passee select', { label: 'Push A' });
  await p.click('text=Saisir cette séance');
  await p.waitForSelector('.panneau');
  const charge = p.locator('.panneau input[aria-label="Charge en kg"]');
  await charge.fill('8000'); await charge.press('Enter'); await p.waitForTimeout(150);
  ok((await charge.inputValue()) === '20' && (await p.locator('.toast.erreur').count()) === 1, 'charge de 8000 kg refusée');
  await charge.fill('80'); await charge.press('Enter'); await p.waitForTimeout(150);
  const reps = p.locator('.panneau input[aria-label="Répétitions"]');
  await reps.fill('8'); await reps.press('Enter'); await p.waitForTimeout(150);
  await p.click('.panneau .btn.primaire'); await p.waitForTimeout(250);
  await p.click('.panneau .btn.primaire'); await p.waitForTimeout(250);
  ok((await nb('series')) === 2, 'séance passée : 2 séries enregistrées');
  ok(await p.locator('.barre').count() === 0, 'pas de minuteur pour une séance passée');
  await p.click('text=Fermer');
  await p.waitForSelector('h1:has-text("Historique")');
  ok(await p.locator('text=Push A').count() >= 1, 'historique liste la séance passée');

  // 2) Séance du jour Push A
  await p.click('a[href="#/"]');
  await p.waitForTimeout(300);
  ok((await p.locator('h1').textContent()) === 'Pull A', 'accueil : après Push A, propose Pull A');
  await p.click('button.modele:has-text("Push A")');
  await p.waitForTimeout(300);
  ok((await p.locator('h1').textContent()) === 'Push A' && /80 × 8/.test(await p.locator('.programme').textContent()), 'accueil : autre modèle choisi, avec ses charges prévues');
  await p.click('text=Commencer');
  await p.waitForSelector('.panneau');
  const derniere = await p.locator('.rangee .avant').allTextContents();
  ok(derniere[0] === '80 × 8' && derniere[1] === '80 × 8', 'affiche la dernière fois sous chaque série : ' + derniere.join(' | '));
  ok((await p.locator('.tete-panneau').textContent()).includes('Par côté : 25 + 5'), '80 kg : 25 + 5 de chaque côté');
  ok((await charge.inputValue()) === '80', 'charge pré-remplie à 80');
  ok(await p.locator('nav.nav').count() === 0, 'séance en direct en plein écran (pas de barre d’onglets)');
  ok(await p.locator('.panneau .btn.ech').count() === 0, 'pas de bascule « Échauff. » sur une série à faire');
  ok(!(await p.locator('header .btn:has-text("Terminer")').getAttribute('class')).includes('primaire'), '« Terminer » neutre tant qu’il reste des séries');
  // ✓ d'une série à faire : sélectionne la ligne, ne valide pas
  const nbAvantCoche = await nb('series');
  await p.locator('.rangee.a-faire').first().click(); await p.waitForTimeout(150);
  ok((await nb('series')) === nbAvantCoche && (await p.locator('.panneau .tete-panneau').textContent()).includes('Série 2'), '✓ d’une série à faire : sélectionne la ligne sans valider');
  // « + Échauffement » : la montée en charge (50 % puis 75 %) avant la première série ; un second tap la retire
  const lignesAvant = await p.locator('#exo-' + (await p.evaluate(() => window.db.seances.toArray().then((l) => l.at(-1).exercices[0]))) + ' .rangee').count();
  await p.locator('button.ajout:has-text("Échauffement")').first().click(); await p.waitForTimeout(200);
  const premierExo = await p.evaluate(() => window.db.seances.toArray().then((l) => l.at(-1).exercices[0]));
  ok((await p.locator('#exo-' + premierExo + ' .rangee').count()) === lignesAvant + 2, '« + Échauffement » ajoute deux paliers (les séries prévues restent)');
  await p.click('button.ajout:has-text("Échauffement")'); await p.waitForTimeout(200);
  ok((await p.locator('#exo-' + premierExo + ' .rangee').count()) === lignesAvant, 'second tap : montée retirée');
  await p.click('button.ajout:has-text("Échauffement")'); await p.waitForTimeout(200);
  ok((await p.locator('.panneau .tete-panneau').textContent()).includes('Échauffement') && (await charge.inputValue()) === '40', 'échauffement en tête, à 40 kg (50 %)');
  await p.click('.panneau .btn.primaire'); await p.waitForTimeout(300);
  ok(await p.locator('.ecran-repos').count() === 1, 'minuteur de repos en plein écran après ✓');
  await p.click('text=Voir la séance'); await p.waitForTimeout(100);
  ok(await p.locator('.barre').count() === 1, '« Voir la séance » réduit le minuteur en barre');
  const repos = await p.evaluate(() => window.db.reglages.get('repos').then((r) => (r.valeur.fin - Date.now()) / 1000));
  ok(repos > 30 && repos <= 45, 'repos court après un échauffement : ' + Math.round(repos) + ' s');
  await p.click('.panneau .btn.primaire'); await p.waitForTimeout(300);
  ok(/Mets 25.*enlève/.test(await p.locator('.changer').textContent()), 'repos : ce qu’il faut changer sur la barre');
  await p.click('text=Voir la séance'); await p.waitForTimeout(100);
  // Série de travail : +2,5 → 82,5 → record
  await p.click('.panneau .btn.pas >> nth=1'); await p.waitForTimeout(100);
  ok((await charge.inputValue()) === '82,5', 'bouton +2,5 kg');
  await p.click('.panneau .btn.primaire');
  await p.waitForSelector('.exploit', { timeout: 3000 });
  ok(/Record.*82,5 kg/s.test(await p.locator('.exploit').textContent()), 'record annoncé sur le disque du repos');
  await shot('e2e-record');
  ok(await p.locator('.rangee.record').count() === 1, 'record marqué sur la série');
  ok(/Ensuite, série 2.*82,5 kg × 8.*Par côté/s.test(await p.locator('.ecran-repos').textContent()), 'minuteur plein écran : « Ensuite … »');
  await p.click('[aria-label="Ajouter 15 secondes"]');
  await p.click('text=Voir la séance'); await p.waitForTimeout(100);
  await p.click('.panneau .btn.primaire'); await p.waitForTimeout(300);
  await p.click('text=Voir la séance'); await p.waitForTimeout(100);
  const s = await p.evaluate(() => window.db.series.toArray());
  const today = s.filter((x) => x.seanceId !== s[0].seanceId);
  ok(today.length === 4 && today[0].echauffement && today[1].echauffement && !today[2].echauffement, 'échauffements marqués en base');
  // Ajuste la série suivante (brouillon) sans valider : doit survivre au rechargement
  await p.click('.panneau .btn.pas >> nth=3'); await p.waitForTimeout(300); // +1 rep

  // 3) Fermer et rouvrir
  await p.reload();
  await p.waitForSelector('.panneau');
  ok(true, 'rechargement : la séance se rouvre directement');
  await p.goto(URL); // relance de l'appli installée (start_url = accueil)
  await p.waitForSelector('.panneau');
  ok(p.url().includes('#/seance/'), 'relance : la séance en cours s’ouvre directement');
  ok(await p.locator('.ecran-repos').count() === 1, 'minuteur restauré en plein écran après rechargement');
  await p.click('text=Voir la séance'); await p.waitForTimeout(100);
  ok((await p.locator('.rangee.validee').count()) === 4, '4 séries validées retrouvées');
  ok((await reps.inputValue()) === '9', 'valeur modifiée non validée retrouvée (9 reps)');
  // Réordonner : descend le 1er exercice
  await p.locator('[aria-label="Options de l’exercice"]').first().click();
  await p.click('.outils >> text=Réordonner');
  await p.click('[role=dialog] [aria-label="Descendre"] >> nth=0');
  await p.click('[role=dialog] >> text=Terminé');
  await p.waitForTimeout(200);
  ok((await p.locator('h2.nom').first().textContent()).includes('incliné'), 'exercice déplacé vers le bas');
  // Ajout d'un exercice via la recherche tolérante
  await p.click('text=Ajouter un exercice');
  await p.fill('input[type=search]', 'curl marto');
  await p.waitForTimeout(150);
  ok((await p.locator('.resultats .element').first().textContent()).includes('Curl marteau'), 'recherche « curl marto » → Curl marteau');
  await p.locator('.resultats .element').first().click();
  await p.waitForTimeout(200);
  ok((await p.locator('h2.nom').last().textContent()).includes('Curl marteau'), 'exercice ajouté en cours de séance');
  await shot('e2e-seance');
  // Remplacer un exercice pas encore commencé (machine prise) : sélecteur filtré sur le même muscle
  const nomAvant = (await p.locator('h2.nom').nth(2).textContent()).trim();
  await p.locator('[aria-label="Options de l’exercice"]').nth(2).click();
  await p.click('.outils >> text=Remplacer');
  await p.waitForSelector('text=Remplacer l’exercice');
  await p.locator('.resultats .element:not([disabled])').first().click();
  await p.waitForTimeout(300);
  const nomApres = (await p.locator('h2.nom').nth(2).textContent()).trim();
  ok(nomApres !== nomAvant, `remplacer : ${nomAvant} → ${nomApres}`);
  // Une série sur le remplaçant (choisie via son ✓, validée dans le panneau)
  await p.locator('.exo').nth(2).locator('.resume-exo').click(); await p.waitForTimeout(150);
  await p.click('.panneau .btn.primaire'); await p.waitForTimeout(300);
  await p.click('text=Voir la séance'); await p.waitForTimeout(100);

  // 4) Terminer : taps ignorés juste après la fermeture du repos, puis confirmation
  const bt = await p.locator('header .btn:has-text("Terminer")').boundingBox();
  await p.mouse.click(bt.x + bt.width / 2, bt.y + bt.height / 2);
  ok(await p.locator('.feuille').count() === 0, 'tap sur « Terminer » juste après « Voir la séance » ignoré');
  await p.waitForTimeout(450);
  await p.click('header .btn:has-text("Terminer")');
  await p.waitForSelector('.feuille');
  ok(/Il reste \d+ séries/.test(await p.locator('.feuille').textContent()), 'confirmation : « Il reste N séries »');
  await p.click('.feuille >> text=Continuer la séance');
  ok((await p.evaluate(() => window.db.seances.toArray().then((l) => l.at(-1).statut))) === 'en_cours', '« Continuer » : la séance reste ouverte');
  await p.click('header .btn:has-text("Terminer")');
  await p.click('.feuille >> text=Terminer quand même');
  await p.waitForSelector('.fiche .chiffres-cles');
  const resume = await p.locator('.page').textContent();
  ok(/Séance enregistrée/.test(resume), 'résumé : « Séance enregistrée »');
  ok(/Record/.test(resume) && /82,5/.test(resume), 'résumé : records battus');
  ok(/Par rapport au/.test(resume), 'résumé : écart avec la dernière séance du même modèle');
  ok(/Mettre à jour «\sPush A\s»/.test(resume) && resume.includes(nomAvant + ' → ' + nomApres), 'résumé : propose seulement le remplacement');
  await p.click('button:has-text("Mettre à jour le modèle")'); await p.waitForTimeout(300);
  const items = await p.evaluate(() => window.db.modeles.get(1).then((m) => m.items));
  const idApres = await p.evaluate((n) => window.db.exercices.toArray().then((l) => l.find((e) => e.nom === n).id), nomApres);
  ok(items.length === 6 && items.some((i) => i.exerciceId === idApres), 'modèle mis à jour : 6 exercices, remplaçant inclus (exercices sautés gardés)');
  await p.click('.toast:has-text("mis à jour") >> text=Annuler'); await p.waitForTimeout(300);
  ok((await p.evaluate((id) => window.db.modeles.get(1).then((m) => m.items.some((i) => i.exerciceId === id)), idApres)) === false, 'mise à jour du modèle annulée');
  await shot('e2e-resume');

  // 5) Progression
  await p.click('a[href="#/progression"]');
  await p.waitForSelector('.exos .element');
  await shot('e2e-progression');
  await p.click('.exos .element >> text=Développé couché barre');
  await p.waitForSelector('canvas');
  ok(true, 'courbe uPlot affichée');
  await p.click('.segment >> text=Tout'); await p.waitForTimeout(200);
  await shot('e2e-courbe');

  // 6) Corps
  await p.click('a[href="#/plus"]');
  await p.click('a[href="#/corps"]');
  await p.click('text=+0,1');
  await p.click('.saisie .btn.primaire');
  await p.waitForTimeout(200);
  ok((await nb('poids')) === 1, 'poids enregistré');

  // 7) Export puis réimport
  const avant = { seances: await nb('seances'), series: await nb('series'), poids: await nb('poids') };
  await p.goto(URL + '#/donnees');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=Faire une copie de mes données')]);
  const chemin = D + 'export.json';
  await dl.saveAs(chemin);
  const json = JSON.parse(fs.readFileSync(chemin, 'utf8'));
  ok(json.application === 'carnet-muscu' && json.version === 1, 'export JSON versionné téléchargé');
  const [dlcsv] = await Promise.all([p.waitForEvent('download'), p.click('text=Tableur')]);
  await dlcsv.saveAs(D + 'export.csv');
  ok(fs.readFileSync(D + 'export.csv', 'utf8').split('\r\n').length >= 7, 'export CSV');
  // Efface tout, puis réimporte
  await p.evaluate(async () => { await window.db.series.clear(); await window.db.seances.clear(); await window.db.poids.clear(); });
  await p.setInputFiles('input[type=file]', chemin);
  const tout = p.locator('button:has-text("Tout récupérer"), button:has-text("Remplacer toutes mes données")');
  await tout.waitFor();
  ok(true, 'aperçu : ' + (await p.locator('.gros').textContent()).trim());
  await tout.click();
  await p.waitForTimeout(500);
  const apres = { seances: await nb('seances'), series: await nb('series'), poids: await nb('poids') };
  ok(JSON.stringify(avant) === JSON.stringify(apres), 'réimport identique : ' + JSON.stringify(apres));
  // Fusion du même fichier : aucun doublon
  await p.setInputFiles('input[type=file]', chemin);
  await p.click('text=Fusionner avec mes données');
  await p.waitForTimeout(500);
  ok((await nb('series')) === avant.series, 'fusion sans doublon');

  // Modèle modifiable (régression : objets Dexie devenus proxys non clonables)
  await p.goto(URL + '#/modele/1'); await p.waitForSelector('text=Séries');
  const n0 = await p.evaluate(() => window.db.modeles.get(1).then((m) => m.items[0].series));
  await p.locator('button.tete').first().click(); await p.waitForTimeout(150); // réglages dépliés
  await p.click('[aria-label="Plus de séries"] >> nth=0'); await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.db.modeles.get(1).then((m) => m.items[0].series))) === n0 + 1, 'modèle : +1 série enregistrée');

  // Historique : balayer une séance vers la gauche la supprime, « Annuler » la restaure
  await p.goto(URL + '#/historique'); await p.waitForSelector('.balayable');
  const n1 = await nb('seances');
  const box = await p.locator('.balayable').first().boundingBox();
  await p.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(box.x + box.width - 20 - i * 25, box.y + box.height / 2);
  await p.mouse.up(); await p.waitForTimeout(500);
  ok((await nb('seances')) === n1 - 1, 'historique : balayage = suppression');
  await p.click('.toast:has-text("Séance supprimée") >> text=Annuler'); await p.waitForTimeout(300);
  ok((await nb('seances')) === n1, 'historique : suppression annulée');
  ok(p.url().endsWith('#/historique'), 'balayage : la séance ne s’ouvre pas');

  // Visite de tous les écrans
  for (const r of ['', 'corps', 'plus', 'modeles', 'modele/1', 'exercices', 'exercice/1', 'exercice/nouveau', 'reglages', 'aide', 'historique', 'progression', 'resume/2']) {
    await p.goto(URL + '#/' + r); await p.waitForTimeout(350);
    await shot('ecran-' + (r.replace('/', '-') || 'accueil'));
  }
  ok(true, 'tous les écrans visités');

  // 8) Hors-ligne
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForTimeout(1500);
  await ctx.setOffline(true);
  await p.goto(URL);
  await p.waitForSelector('button.modele', { timeout: 5000 });
  const img = await p.evaluate(async () => (await fetch('exercices/barbell-bench-press-medium-grip.webp')).ok);
  ok(img, 'hors-ligne : appli et images servies par le service worker');
  await p.goto(URL + '#/historique'); await p.waitForTimeout(300);
  await shot('e2e-historique');
  await ctx.setOffline(false);

  console.log(erreurs.length ? 'ERREURS NAVIGATEUR :\n' + erreurs.join('\n') : '✓ aucune erreur dans la console');
  await b.close();
})().catch(async (e) => { console.error(e.message); process.exit(1); });
