import { beforeEach, describe, expect, it } from 'vitest';
import { BaseMuscu, initialiserBase, MODELES_PAR_DEFAUT } from '../src/lib/db';
import {
  demarrerSeance,
  derniereFois,
  deplacerExercice,
  lireBrouillon,
  retirerExercice,
  annulerRetrait,
  restaurerSeance,
  seanceEnCours,
  supprimerSeance,
  supprimerSiVide,
  terminerSeance,
  validerSerie,
  changerDateSeance,
  remplacerExercice,
  annulerRemplacement,
  changementsSeance,
  mettreAJourModele,
  lierExercices,
  sortirDuSuperset,
  annulerSuperset,
  cloreSiOubliee,
  rouvrirSeance,
  restaurerSerie,
  supprimerSerie,
  nettoyerVides,
  enregistreeLe,
  ecrireBrouillon,
} from '../src/lib/seance';
import { resumeSeance, seriesParMuscleSemaines } from '../src/lib/stats';

let base: BaseMuscu;
let i = 0;
beforeEach(async () => {
  base = new BaseMuscu(`test-seance-${i++}`);
  await initialiserBase(base);
});

const ech = (charge: number, reps: number) => ({ charge, reps, echauffement: true });
const tr = (charge: number, reps: number) => ({ charge, reps, echauffement: false });

describe('Initialisation', () => {
  it('crée la bibliothèque et les modèles Push A / Pull A / Legs A', async () => {
    expect(await base.exercices.count()).toBeGreaterThan(70);
    const modeles = await base.modeles.toArray();
    expect(modeles.map((m) => m.nom)).toEqual(MODELES_PAR_DEFAUT.map((m) => m.nom));
    expect(modeles[0].items).toHaveLength(6);
    expect(await initialiserBase(base)).toBe(false); // idempotent
  });
});

describe('Déroulé d’une séance', () => {
  it('une seule séance en cours ; brouillon initialisé depuis le modèle', async () => {
    const push = (await base.modeles.toArray())[0];
    const id = await demarrerSeance({ modeleId: push.id }, base);
    expect(await demarrerSeance({}, base)).toBe(id);
    expect((await seanceEnCours(base))?.id).toBe(id);
    const b = await lireBrouillon(id, base);
    expect(b.nb[push.items[0].exerciceId]).toBe(4);
  });

  it('dernière fois, records en direct et résumé', async () => {
    const push = (await base.modeles.toArray())[0];
    const bench = push.items[0].exerciceId;
    // Séance 1 (passée)
    const s1 = await demarrerSeance({ modeleId: push.id, date: '2025-01-06' }, base);
    await validerSerie(s1, bench, ech(40, 10), base);
    await validerSerie(s1, bench, tr(80, 8), base);
    await validerSerie(s1, bench, tr(80, 8), base);
    await validerSerie(s1, bench, tr(80, 7), base);
    await terminerSeance(s1, base);

    // Séance 2 (aujourd'hui)
    const s2 = await demarrerSeance({ modeleId: push.id }, base);
    // L'échauffement de la dernière fois s'ajoute aux séries du modèle.
    expect((await lireBrouillon(s2, base)).nb[bench]).toBe(push.items[0].series + 1);
    const df = await derniereFois(bench, Date.now() + 1, s2, base);
    expect(df.date).toBe('2025-01-06');
    expect(df.series.map((s) => `${s.charge}x${s.reps}`)).toEqual(['40x10', '80x8', '80x8', '80x7']);

    const r1 = await validerSerie(s2, bench, ech(100, 10), base);
    expect(r1.records).toEqual([]); // échauffement : jamais de record
    const r2 = await validerSerie(s2, bench, tr(82.5, 8), base);
    expect(r2.records.map((r) => r.type)).toContain('charge');
    expect(r2.serie.ordre).toBe(1);

    expect(await terminerSeance(s2, base)).toBe(true);
    const resume = await resumeSeance(s2, base);
    expect(resume?.nbSeries).toBe(1);
    expect(resume?.nbEchauffements).toBe(1);
    expect(resume?.volume).toBe(82.5 * 8);
    expect(resume?.precedente?.volume).toBe(80 * 8 + 80 * 8 + 80 * 7);
    expect(resume?.records.find((r) => r.type === 'charge')?.valeur).toBe(82.5);
    const ecartBench = resume?.ecarts.find((e) => e.exerciceId === bench);
    expect(ecartBench?.avant).toEqual({ charge: 80, reps: 8 });
    expect(ecartBench?.maintenant).toEqual({ charge: 82.5, reps: 8 });
    const seance = await base.seances.get(s2);
    expect(seance?.exercices).toEqual([bench]); // exercices sans série retirés
  });

  it('une séance vide terminée est supprimée', async () => {
    const id = await demarrerSeance({}, base);
    expect(await terminerSeance(id, base)).toBe(false);
    expect(await base.seances.get(id)).toBeUndefined();
  });

  it('réordonner, retirer puis annuler', async () => {
    const push = (await base.modeles.toArray())[0];
    const id = await demarrerSeance({ modeleId: push.id }, base);
    const [a, b] = push.items.map((x) => x.exerciceId);
    await deplacerExercice(id, b, -1, base);
    expect((await base.seances.get(id))?.exercices.slice(0, 2)).toEqual([b, a]);
    await validerSerie(id, a, tr(80, 8), base);
    const annul = await retirerExercice(id, a, base);
    expect((await base.seances.get(id))?.exercices).not.toContain(a);
    expect(await base.series.count()).toBe(0);
    await annulerRetrait(annul, base);
    expect((await base.seances.get(id))?.exercices).toContain(a);
    expect(await base.series.count()).toBe(1);
  });

  it('supprimer une séance puis annuler restaure tout', async () => {
    const id = await demarrerSeance({ date: '2025-02-03' }, base);
    const exo = (await base.exercices.toArray())[0].id!;
    await validerSerie(id, exo, tr(50, 5), base);
    await base.cardio.add({ date: '2025-02-03', seanceId: id, type: 'Vélo', dureeSec: 600 });
    const inst = await supprimerSeance(id, base);
    expect(await base.series.count()).toBe(0);
    expect(await base.cardio.count()).toBe(0);
    await restaurerSeance(inst!, base);
    expect(await base.series.count()).toBe(1);
    expect(await base.cardio.count()).toBe(1);
    expect((await base.seances.get(id))?.date).toBe('2025-02-03');
  });

  it('changer la date décale les horodatages', async () => {
    const id = await demarrerSeance({ date: '2025-02-03' }, base);
    const exo = (await base.exercices.toArray())[0].id!;
    const { serie } = await validerSerie(id, exo, tr(50, 5), base);
    await changerDateSeance(id, '2025-02-05', base);
    const apres = await base.series.get(serie.id!);
    expect(apres!.faiteA - serie.faiteA).toBe(2 * 86_400_000);
  });

  it('séries par muscle de la semaine courante (échauffements exclus)', async () => {
    const push = (await base.modeles.toArray())[0];
    const bench = push.items[0].exerciceId;
    const id = await demarrerSeance({ modeleId: push.id }, base);
    await validerSerie(id, bench, ech(40, 10), base);
    await validerSerie(id, bench, tr(80, 8), base);
    await validerSerie(id, bench, tr(80, 8), base);
    const semaines = await seriesParMuscleSemaines(2, base);
    expect(semaines[0].muscles.get('Pectoraux')).toBe(2);
    expect(semaines[0].muscles.get('Triceps')).toBe(1);
  });

  it('remplacer un exercice (machine prise) puis annuler', async () => {
    const push = (await base.modeles.toArray())[0];
    const id = await demarrerSeance({ modeleId: push.id }, base);
    const [a, b] = push.items.map((x) => x.exerciceId);
    const autre = (await base.exercices.toArray()).find((e) => !push.items.some((i) => i.exerciceId === e.id))!.id!;
    const annul = await remplacerExercice(id, a, autre, base);
    let s = await base.seances.get(id);
    expect(s?.exercices.slice(0, 2)).toEqual([autre, b]);
    expect((await lireBrouillon(id, base)).nb[autre]).toBe(4);
    await annulerRemplacement(annul, base);
    s = await base.seances.get(id);
    expect(s?.exercices.slice(0, 2)).toEqual([a, b]);
    // Avec des séries déjà faites : l'ancien reste, le nouveau vient juste après.
    await validerSerie(id, a, tr(80, 8), base);
    await remplacerExercice(id, a, autre, base);
    s = await base.seances.get(id);
    expect(s?.exercices.slice(0, 3)).toEqual([a, autre, b]);
    expect((await lireBrouillon(id, base)).nb[autre]).toBe(3);
  });

  it('mettre à jour le modèle depuis la séance : jamais les exercices sautés', async () => {
    const push = (await base.modeles.toArray())[0];
    const id = await demarrerSeance({ modeleId: push.id }, base);
    const [a, b] = push.items.map((x) => x.exerciceId);
    const autre = (await base.exercices.toArray()).find((e) => !push.items.some((i) => i.exerciceId === e.id))!.id!;
    await validerSerie(id, a, ech(40, 10), base);
    for (let k = 0; k < push.items[0].series + 1; k++) await validerSerie(id, a, tr(80, 8), base);
    // b remplacé à sa place par « autre », fait avec 2 séries ; le reste est sauté.
    await remplacerExercice(id, b, autre, base);
    await validerSerie(id, autre, tr(20, 10), base);
    await validerSerie(id, autre, tr(20, 10), base);
    await terminerSeance(id, base);
    const ch = await changementsSeance(id, base);
    expect(ch).toEqual([
      { type: 'remplacement', ancien: b, nouveau: autre },
      { type: 'series', exerciceId: a, avant: push.items[0].series, apres: push.items[0].series + 1 },
    ]);
    const avant = await mettreAJourModele(id, ch, base);
    expect(avant?.items).toHaveLength(push.items.length);
    const m = await base.modeles.get(push.id!);
    expect(m?.items).toHaveLength(push.items.length); // rien de retiré
    expect(m?.items[0]).toMatchObject({ exerciceId: a, series: push.items[0].series + 1 });
    expect(m?.items[1]).toMatchObject({ exerciceId: autre, series: push.items[1].series });
    expect(await changementsSeance(id, base)).toEqual([]); // plus rien à changer
  });

  it('une séance passée quittée vide est supprimée, jamais une séance remplie ou en cours', async () => {
    const push = (await base.modeles.toArray())[0];
    const vide = await demarrerSeance({ modeleId: push.id, date: '2025-01-06' }, base);
    expect(await supprimerSiVide(vide, base)).toBe(true);
    expect(await base.seances.get(vide)).toBeUndefined();
    const remplie = await demarrerSeance({ date: '2025-01-07' }, base);
    await validerSerie(remplie, push.items[0].exerciceId, tr(80, 8), base);
    expect(await supprimerSiVide(remplie, base)).toBe(false);
    const enCours = await demarrerSeance({}, base);
    expect(await supprimerSiVide(enCours, base)).toBe(false);
  });
});

describe('Supersets', () => {
  it('lier rapproche les exercices, le résumé propose de le garder dans le modèle', async () => {
    const push = (await base.modeles.toArray())[0];
    const [a, b, c, d, e] = push.items.map((x) => x.exerciceId);
    const id = await demarrerSeance({ modeleId: push.id }, base);
    const avant = await lierExercices(id, a, d, base);
    let s = (await base.seances.get(id))!;
    expect(s.supersets).toEqual([[a, d]]);
    expect(s.exercices.slice(0, 5)).toEqual([a, d, b, c, e]);
    await annulerSuperset(id, avant!, base);
    expect((await base.seances.get(id))!.exercices.slice(0, 4)).toEqual([a, b, c, d]);
    await lierExercices(id, a, d, base);
    for (const x of [a, d, b, c]) await validerSerie(id, x, tr(20, 10), base);
    await terminerSeance(id, base);
    const ch = await changementsSeance(id, base);
    expect(ch).toEqual([{ type: 'supersets', supersets: [[a, d]] }]);
    const undo = await mettreAJourModele(id, ch, base);
    const m = (await base.modeles.get(push.id!))!;
    expect(m.supersets).toEqual([[a, d]]);
    expect(m.items.map((x) => x.exerciceId).slice(0, 4)).toEqual([a, d, b, c]);
    expect(undo!.items).toEqual(push.items);
    expect(await changementsSeance(id, base)).toEqual([]);
    // La séance suivante reprend le superset ; sans y toucher, rien n'est proposé.
    const s2 = await demarrerSeance({ modeleId: push.id }, base);
    expect((await base.seances.get(s2))!.supersets).toEqual([[a, d]]);
    await sortirDuSuperset(s2, d, base);
    s = (await base.seances.get(s2))!;
    expect(s.supersets).toEqual([]);
  });

  it('remplacer garde la place dans le superset ; retirer la libère, et tout s’annule', async () => {
    const push = (await base.modeles.toArray())[0];
    const [a, b] = push.items.map((x) => x.exerciceId);
    const autre = (await base.exercices.toArray()).find((x) => !push.items.some((i) => i.exerciceId === x.id))!.id!;
    const id = await demarrerSeance({ modeleId: push.id }, base);
    await lierExercices(id, a, b, base);
    const r = await remplacerExercice(id, b, autre, base);
    expect((await base.seances.get(id))!.supersets).toEqual([[a, autre]]);
    await annulerRemplacement(r, base);
    expect((await base.seances.get(id))!.supersets).toEqual([[a, b]]);
    const x = await retirerExercice(id, b, base);
    expect((await base.seances.get(id))!.supersets).toEqual([]);
    await annulerRetrait(x, base);
    expect((await base.seances.get(id))!.supersets).toEqual([[a, b]]);
  });

  it('séance oubliée ouverte : elle finit à la dernière série, plus le cardio', async () => {
    const bench = (await base.modeles.toArray())[0].items[0].exerciceId;
    const id = await demarrerSeance({}, base);
    const { serie } = await validerSerie(id, bench, tr(80, 8), base);
    const h = 3600_000;
    const recule = async (ms: number) => {
      await base.seances.update(id, { debut: serie.faiteA - ms - h, statut: 'en_cours' });
      await base.series.update(serie.id!, { faiteA: serie.faiteA - ms });
      await terminerSeance(id, base);
      return (await base.seances.get(id))!;
    };
    const a = await recule(20 * h);
    expect(a.fin! - a.debut).toBe(h);
    await base.cardio.add({ date: '2025-01-06', seanceId: id, type: 'Vélo', dureeSec: 600 });
    const b = await recule(20 * h);
    expect(b.fin! - b.debut).toBe(h + 600_000);
    const c = await recule(h);
    // Terminée une heure après la dernière série : elle finit à cette série (et son cardio).
    expect(c.fin! - c.debut).toBe(h + 600_000);
  });

  it('dernière fois : le même modèle d’abord, sinon la plus récente', async () => {
    const [push, pull] = await base.modeles.toArray();
    const bench = push.items[0].exerciceId;
    const autre = push.items[1].exerciceId;
    const s1 = await demarrerSeance({ modeleId: push.id, date: '2024-01-06' }, base);
    await validerSerie(s1, bench, tr(70, 10), base);
    const s2 = await demarrerSeance({ modeleId: pull.id, date: '2024-01-08' }, base);
    await validerSerie(s2, bench, tr(90, 3), base);
    await validerSerie(s2, autre, tr(30, 8), base);
    const avant = new Date('2024-01-10').getTime();
    const charge = async (e: number, m?: number) => (await derniereFois(e, avant, undefined, base, m)).series[0]?.charge;
    expect(await charge(bench, push.id)).toBe(70);
    expect(await charge(bench, pull.id)).toBe(90);
    expect(await charge(bench)).toBe(90);
    expect(await charge(autre, push.id)).toBe(30);
  });

  it('oubliée : close au retour à sa dernière série, et on peut la reprendre', async () => {
    const push = (await base.modeles.toArray())[0];
    const bench = push.items[0].exerciceId;
    const id = await demarrerSeance({ modeleId: push.id }, base);
    const { serie } = await validerSerie(id, bench, tr(80, 8), base);
    expect(await cloreSiOubliee(base)).toBeUndefined();
    const h = 3600_000;
    await base.seances.update(id, { debut: serie.faiteA - 49 * h });
    await base.series.update(serie.id!, { faiteA: serie.faiteA - 48 * h });
    const o = (await cloreSiOubliee(base))!;
    expect(o.gardee).toBe(true);
    let s = (await base.seances.get(id))!;
    expect([s.statut, s.fin! - s.debut]).toEqual(['terminee', h]);
    await rouvrirSeance(o.seance, o.brouillon, base);
    s = (await base.seances.get(id))!;
    expect(s.statut).toBe('en_cours');
    expect(s.exercices).toHaveLength(push.items.length);
    expect((await lireBrouillon(id, base)).nb[bench]).toBe(4);
    // Reprise à l'instant : elle n'est pas refermée aussitôt, même sans nouvelle série.
    expect(await cloreSiOubliee(base)).toBeUndefined();
    // Vide : supprimée.
    await base.series.clear();
    await base.seances.update(id, { repriseLe: 0 });
    expect((await cloreSiOubliee(base))?.gardee).toBe(false);
    expect(await base.seances.get(id)).toBeUndefined();
  });

  it('une série ne revient jamais sans sa séance', async () => {
    const bench = (await base.modeles.toArray())[0].items[0].exerciceId;
    const id = await demarrerSeance({}, base);
    const { serie } = await validerSerie(id, bench, tr(80, 8), base);
    const s = (await supprimerSerie(serie.id!, base))!;
    await supprimerSeance(id, base);
    expect(await restaurerSerie(s, base)).toBe(false);
    expect(await base.series.count()).toBe(0);
  });

  it('remplacer : seules les séries de travail passent au remplaçant', async () => {
    const push = (await base.modeles.toArray())[0];
    const bench = push.items[0].exerciceId;
    const autre = (await base.exercices.toArray()).find((x) => !push.items.some((i) => i.exerciceId === x.id))!.id!;
    const s1 = await demarrerSeance({ modeleId: push.id, date: '2025-01-06' }, base);
    await validerSerie(s1, bench, ech(40, 10), base);
    await validerSerie(s1, bench, ech(60, 5), base);
    await validerSerie(s1, bench, tr(80, 8), base);
    const id = await demarrerSeance({ modeleId: push.id }, base);
    expect((await lireBrouillon(id, base)).nb[bench]).toBe(6);
    const a = await remplacerExercice(id, bench, autre, base);
    expect((await lireBrouillon(id, base)).nb[autre]).toBe(4);
    // Une série faite sur le remplaçant : annuler ne la rend pas invisible.
    await validerSerie(id, autre, tr(50, 10), base);
    await annulerRemplacement(a, base);
    expect((await base.seances.get(id))!.exercices).toContain(autre);
  });

  it('annuler une suppression après une autre série : chacune garde son rang', async () => {
    const bench = (await base.modeles.toArray())[0].items[0].exerciceId;
    const id = await demarrerSeance({}, base);
    await validerSerie(id, bench, tr(80, 8), base);
    const { serie } = await validerSerie(id, bench, tr(80, 7), base);
    const s = (await supprimerSerie(serie.id!, base))!;
    await validerSerie(id, bench, tr(85, 5), base);
    await restaurerSerie(s, base);
    const l = (await base.series.where('seanceId').equals(id).toArray()).sort((a, b) => a.ordre - b.ordre);
    expect(l.map((x) => `${x.ordre}:${x.charge}x${x.reps}`)).toEqual(['0:80x8', '1:80x7', '2:85x5']);
  });

  it('séance passée ouverte puis abandonnée : nettoyée au lancement ; une vraie reste', async () => {
    const bench = (await base.modeles.toArray())[0].items[0].exerciceId;
    const vide = await demarrerSeance({ date: '2025-01-06' }, base);
    const pleine = await demarrerSeance({ date: '2025-01-07' }, base);
    await validerSerie(pleine, bench, tr(80, 8), base);
    await nettoyerVides(base);
    expect(await base.seances.get(vide)).toBeUndefined();
    const s = (await base.seances.get(pleine))!;
    // Saisie aujourd'hui, même datée d'avant : elle compte comme pas encore copiée.
    expect(enregistreeLe(s)).toBeGreaterThan(Date.now() - 60_000);
  });

  it('annuler la suppression d’une séance quand une autre a commencé : jamais deux en cours', async () => {
    const bench = (await base.modeles.toArray())[0].items[0].exerciceId;
    const id = await demarrerSeance({}, base);
    await validerSerie(id, bench, tr(80, 8), base);
    const i = (await supprimerSeance(id, base))!;
    const autre = await demarrerSeance({}, base);
    await restaurerSeance(i, base);
    expect((await base.seances.get(id))!.statut).toBe('terminee');
    expect((await base.seances.where('statut').equals('en_cours').toArray()).map((s) => s.id)).toEqual([autre]);
  });

  it('remplacer : une dégressive ne compte pas comme une série à reporter', async () => {
    const push = (await base.modeles.toArray())[0];
    const bench = push.items[0].exerciceId;
    const autre = (await base.exercices.toArray()).find((x) => !push.items.some((i) => i.exerciceId === x.id))!.id!;
    const id = await demarrerSeance({ modeleId: push.id }, base);
    const b = await lireBrouillon(id, base);
    b.nb[bench] = 5;
    b.val[bench] = { 1: { charge: 60, reps: 8, echauffement: false, degressive: true } };
    await ecrireBrouillon(id, b, base);
    await remplacerExercice(id, bench, autre, base);
    expect((await lireBrouillon(id, base)).nb[autre]).toBe(4);
  });
});
