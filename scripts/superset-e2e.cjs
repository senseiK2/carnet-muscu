const { chromium } = require('playwright');
// Supersets dans Chromium, à deux tailles d'iPhone. Mêmes prérequis que parcours-e2e.cjs.
const D = require('os').tmpdir() + '/';
const URL = process.env.URL_APPLI ?? 'http://localhost:4173/carnet-muscu/';

async function parcours(b, nom, viewport) {
  const ok = (c, m) => { if (!c) throw new Error(`ÉCHEC (${nom}) : ${m}`); console.log(`✓ ${nom} : ${m}`); };
  const ctx = await b.newContext({ viewport, hasTouch: true });
  const p = await ctx.newPage();
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
  const pause = (ms = 250) => p.waitForTimeout(ms);
  const shot = (n) => p.screenshot({ path: `${D}ss-${nom}-${n}.png` });
  const actif = () => p.locator('.panneau h2.nom').textContent();
  const legende = () => p.locator('.tete-panneau').textContent();
  const valider = () => p.click('.panneau .btn.primaire');
  const series = () => p.evaluate(() => window.db.series.count());
  const enHaut = () => p.evaluate(() => document.querySelector('#panneau-actif').getBoundingClientRect().top);

  await p.goto(URL);
  await p.waitForSelector('.programme strong');
  ok((await p.locator('.programme strong').allTextContents()).every((t) => /^\d+ (séries?|× \d+ reps)$/.test(t)), 'accueil sans historique : séries et reps du modèle, rien d’inventé');
  // La suite part d'un modèle sans reps visées.
  await p.evaluate(() => window.db.modeles.get(1).then((m) => window.db.modeles.update(1, { items: m.items.map(({ reps, ...i }) => i) })));
  await shot('accueil-vide');

  // Modèle : lier les 5e et 6e exercices de Push A (dips, extension à la poulie), 2 et 3 séries
  await p.goto(URL + '#/modele/1');
  await p.waitForSelector('button.tete');
  for (const t of await p.locator('button.tete').all()) await t.click(); // tous les réglages dépliés
  await pause();
  await p.locator('.lien button').nth(4).click(); await pause();
  await p.locator('[aria-label="Moins de séries"]').nth(4).click(); await pause();
  const m = await p.evaluate(() => window.db.modeles.get(1));
  ok(m.supersets.length === 1 && m.items.slice(4).every((i) => m.supersets[0].includes(i.exerciceId)), 'modèle : deux exercices liés');
  // Reps visées : 8 au clavier sur le 1er, + sur le 2e, valeur refusée, vidé, repos remis par défaut sans perdre les reps
  const r = p.locator('[aria-label="Reps par série"]');
  await r.nth(0).fill('8'); await r.nth(0).press('Enter'); await pause();
  await p.locator('[aria-label="Plus de reps"]').nth(1).click(); await pause();
  await p.locator('[aria-label="Plus de reps"]').nth(1).click(); await pause();
  await r.nth(2).fill('0'); await r.nth(2).press('Enter'); await pause();
  ok((await r.nth(2).inputValue()) === '' && (await p.locator('.toast.erreur').count()) === 1, 'modèle : 0 rep refusé');
  await p.locator('[aria-label="Plus de repos"]').nth(0).click(); await pause();
  await p.click('text=Repos par défaut'); await pause();
  const it = await p.evaluate(() => window.db.modeles.get(1).then((x) => x.items));
  ok(it[0].reps === 8 && it[0].reposSec === undefined && it[1].reps === 11 && it[2].reps === undefined, 'modèle : reps visées enregistrées');
  await p.evaluate(() => scrollTo(0, 0)); await pause(); await shot('modele-reps');
  await r.nth(1).fill(''); await r.nth(1).press('Enter'); await pause();
  ok((await p.evaluate(() => window.db.modeles.get(1).then((x) => x.items[1].reps))) === undefined, 'modèle : champ vidé = comme la dernière fois');
  await p.locator('.lien.lie').scrollIntoViewIfNeeded(); await shot('modele');
  await p.goto(URL + '#/'); await p.waitForSelector('.programme .lie');
  ok((await p.locator('.programme strong').first().textContent()) === '4 × 8 reps', 'accueil : reps du modèle');
  await shot('accueil');

  await p.click('text=Commencer'); await p.waitForSelector('.panneau');
  ok((await p.locator('.rangee .jour').allTextContents()).every((t) => t === '20 × 8'), 'séance : 8 reps proposées à chaque série');
  await p.locator('.resume-exo:has-text("Dips")').click(); await pause(600);
  ok((await legende()).includes('Superset, série 1') && /puis Extension triceps.*sans repos/s.test(await p.locator('.valider').textContent()), 'le bouton annonce l’exercice enchaîné');
  await shot('a1');
  await p.locator('.panneau .btn.primaire').dblclick(); await pause(900);
  ok((await series()) === 1 && (await actif()).startsWith('Extension'), 'double tap : une seule série, et on enchaîne');
  ok((await p.locator('.ecran-repos').count()) === 0 && (await p.locator('.barre').count()) === 0, 'pas de repos entre les deux');
  const y = await enHaut();
  ok(y > 0 && y < 120, 'exercice enchaîné amené en haut de l’écran');
  await shot('b1');
  await p.reload(); await p.waitForSelector('.panneau'); await pause(500);
  ok((await actif()).startsWith('Extension'), 'rechargement en plein tour : on reprend au bon exercice');
  await valider(); await pause(500);
  const repos = await p.locator('.ecran-repos').textContent();
  ok(/Ensuite, série 2.*Dips.*puis.*Extension/s.test(repos), 'fin du tour : repos, avec les deux exercices suivants');
  await shot('repos');
  await p.click('text=Passer le repos'); await pause(500);
  ok((await actif()).startsWith('Dips'), 'tour 2 : retour au premier');
  await valider(); await pause(700); await valider(); await pause(400);
  ok(/Ensuite, série 3.*Extension/s.test(await p.locator('.ecran-repos').textContent()) && !/puis/.test(await p.locator('.suivant').textContent()), 'dernière série seule : repos normal');
  await p.click('text=Passer le repos'); await pause();
  await valider(); await pause(400);
  await p.click('text=Passer le repos'); await pause(500);
  ok((await actif()).startsWith('Développé couché'), 'superset fini : on passe au reste de la séance');

  // Lier pendant la séance, annuler, puis avec un exercice de la bibliothèque
  await p.locator('.panneau [aria-label="Options de l’exercice"]').click(); await shot('outils');
  await p.click('text=Superset avec…'); await p.waitForSelector('.candidats'); await pause(); await shot('feuille');
  await p.click('.candidats >> text=Élévations latérales'); await pause(600);
  const ordre = async () => (await p.locator('h2.nom').allTextContents()).map((t) => t.trim());
  ok((await ordre())[1].startsWith('Élévations'), 'séance : exercices liés côte à côte');
  await p.click('.toast >> text=Annuler'); await pause();
  ok((await ordre())[1].startsWith('Développé incliné') && /série 1/i.test(await legende()) && !(await legende()).includes('Superset'), 'lien annulé, ordre rendu');
  await p.locator('.panneau [aria-label="Options de l’exercice"]').click();
  await p.click('text=Superset avec…'); await p.click('text=Un autre exercice');
  await p.fill('input[type=search]', 'curl marto'); await pause();
  await p.locator('.resultats .element').first().click(); await pause(600);
  ok((await ordre())[1].startsWith('Curl marteau') && (await legende()).includes('Superset'), 'superset avec un exercice ajouté');
  await valider(); await pause(700); await valider(); await pause(500);
  ok((await p.locator('.ecran-repos').count()) === 1, 'tour complet : repos');
  await p.click('text=Voir la séance'); await pause(500);
  const largeur = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  ok(largeur[0] === largeur[1], 'rien ne déborde en largeur');
  await shot('barre');
  // Réordonner : le superset se déplace d'un bloc
  await p.locator('.panneau [aria-label="Options de l’exercice"]').click();
  await p.click('.outils >> text=Réordonner');
  await p.click('[role=dialog] [aria-label="Descendre"] >> nth=0'); await p.click('[role=dialog] >> text=Terminé'); await pause();
  const o = await ordre();
  ok(o[0].startsWith('Développé incliné') && o[1].startsWith('Développé couché') && o[2].startsWith('Curl marteau'), 'réordonner : le superset bouge d’un bloc');
  await p.locator('.panneau [aria-label="Options de l’exercice"]').click();
  await p.click('text=Sortir du superset'); await pause();
  ok(!(await legende()).includes('Superset'), 'sorti du superset');
  await p.click('.toast:has-text("sorti du superset") >> text=Annuler'); await pause();
  await pause(500);
  await p.click('header .btn:has-text("Terminer")'); await p.click('text=Terminer quand même');
  await p.waitForSelector('.maj');
  ok(/Supersets : .*couché barre \+ Curl marteau/.test(await p.locator('.maj').textContent()), 'résumé : propose de garder le superset dans le modèle');
  await p.locator('.maj').scrollIntoViewIfNeeded(); await shot('resume');
  await p.click('text=Mettre à jour le modèle'); await pause();
  ok((await p.evaluate(() => window.db.modeles.get(1))).supersets.length === 2, 'modèle mis à jour');
  // Séance suivante : charges de la dernière fois, reps du modèle ; valider sans rien changer ne touche pas aux suivantes
  await p.evaluate(async () => {
    const bench = (await window.db.modeles.get(1)).items[0].exerciceId;
    const { id, ...b } = await window.db.series.where('exerciceId').equals(bench).first();
    await window.db.series.update(id, { charge: 80, reps: 12 });
    await window.db.series.add({ ...b, ordre: 1, charge: 70, reps: 12, faiteA: b.faiteA + 1 });
  });
  await p.goto(URL + '#/'); await p.waitForSelector('button.modele');
  await p.click('button.modele:has-text("Push A")'); await p.click('text=Commencer'); await p.waitForSelector('.panneau'); await pause(400);
  const jours = () => p.locator('.rangee .jour').allTextContents();
  ok((await jours()).slice(0, 2).join() === '80 × 8,70 × 8', 'séance suivante : charge de la dernière fois, reps du modèle');
  await valider(); await pause(900);
  if (await p.locator('.ecran-repos').count()) await p.click('text=Voir la séance');
  if (!(await actif()).startsWith('Développé couché')) await p.locator('.resume-exo:has-text("Développé couché")').click();
  await pause(400);
  ok((await jours()).slice(0, 2).join() === '80 × 8,70 × 8', 'valider sans rien changer : la série suivante garde sa charge');
  ok(erreurs.length === 0, 'aucune erreur dans la console' + erreurs.join(' / '));
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  const r = await Promise.allSettled([parcours(b, 'iphone', { width: 390, height: 760 }), parcours(b, 'se', { width: 375, height: 667 })]);
  await b.close();
  for (const x of r) if (x.status === 'rejected') { console.log(x.reason.message); process.exitCode = 1; }
})();
