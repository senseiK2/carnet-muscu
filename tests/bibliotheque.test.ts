import { describe, expect, it } from 'vitest';
import { BaseMuscu, BIBLIOTHEQUE, CORRECTIONS, enSecondes, estIsolation, initialiserBase } from '../src/lib/db';
import { motsCles, rechercher } from '../src/lib/recherche';
import consignes from '../src/data/consignes.json';

describe('Bibliothèque', () => {
  it('les corrections correspondent à la bibliothèque livrée, et chaque exercice a sa consigne', () => {
    for (const c of CORRECTIONS) {
      // Une correction plus récente du même exercice la remplace.
      if (CORRECTIONS.some((x) => x.source === c.source && x.v > c.v)) continue;
      const e = BIBLIOTHEQUE.find((x) => x.source === c.source)!;
      expect({ p: e.musclesPrincipaux, s: e.musclesSecondaires, r: e.reposSec, ...(c.apres.m ? { m: e.materiel } : {}) }, c.source).toEqual(c.apres);
    }
    for (const e of BIBLIOTHEQUE) expect((consignes as Record<string, string>)[e.source], e.nom).toBeTruthy();
  });

  it('une base déjà installée est corrigée une seule fois, sans toucher aux choix de l’utilisateur', async () => {
    const base = new BaseMuscu('migration');
    await initialiserBase(base);
    const par = async (source: string) => (await base.exercices.toArray()).find((e) => e.source === source)!;
    const remettre = async (source: string, plus: object = {}) => {
      const c = CORRECTIONS.find((x) => x.source === source)!;
      await base.exercices.update((await par(source)).id!, { musclesPrincipaux: c.avant.p, musclesSecondaires: c.avant.s, reposSec: c.avant.r, ...plus });
    };
    await remettre('Barbell_Squat');
    await remettre('Face_Pull', { reposSec: 120 });
    await remettre('Leg_Press', { musclesSecondaires: ['Fessiers'], note: 'Pieds hauts' });
    await base.reglages.delete('versionBibliotheque');
    await initialiserBase(base);
    expect((await par('Barbell_Squat')).musclesPrincipaux).toEqual(['Quadriceps', 'Fessiers']);
    expect((await par('Face_Pull')).reposSec).toBe(120);
    expect(await par('Leg_Press')).toMatchObject({ musclesSecondaires: ['Fessiers'], note: 'Pieds hauts' });
    // Deuxième lancement : plus rien ne bouge, même si on remet l'ancienne valeur.
    await remettre('Barbell_Squat');
    await initialiserBase(base);
    expect((await par('Barbell_Squat')).musclesPrincipaux).toEqual(['Quadriceps']);
  });

  it('les nouveaux exercices arrivent dans une base existante, sans doubler ceux de l’utilisateur', async () => {
    const base = new BaseMuscu('ajouts');
    await initialiserBase(base);
    const total = await base.exercices.count();
    expect(total).toBe(BIBLIOTHEQUE.length);
    // Base d'avant : sans le hip thrust machine ni le spider curl, ce dernier créé à la main.
    const l = await base.exercices.toArray();
    const ids = ['cm-hip-thrust-machine', 'Spider_Curl'].map((s) => l.find((e) => e.source === s)!.id!);
    await base.exercices.bulkDelete(ids);
    await base.exercices.add({ nom: 'spider CURL', musclesPrincipaux: ['Biceps'], musclesSecondaires: [], materiel: 'Barre EZ', reposSec: 60, perso: true, masque: false });
    await base.reglages.put({ cle: 'versionBibliotheque', valeur: 2 });
    await initialiserBase(base);
    const apres = await base.exercices.toArray();
    expect(apres).toHaveLength(total);
    expect(apres.filter((e) => /spider/i.test(e.nom)).map((e) => e.perso)).toEqual([true]);
    expect(apres.some((e) => e.source === 'cm-hip-thrust-machine')).toBe(true);
    await initialiserBase(base);
    expect(await base.exercices.count()).toBe(total);
  });

  it('noms et identifiants uniques', () => {
    expect(new Set(BIBLIOTHEQUE.map((e) => e.nom)).size).toBe(BIBLIOTHEQUE.length);
    expect(new Set(BIBLIOTHEQUE.map((e) => e.source)).size).toBe(BIBLIOTHEQUE.length);
  });

  it('une base de la première version reçoit les corrections l’une après l’autre', async () => {
    const base = new BaseMuscu('migration-longue');
    await initialiserBase(base);
    const e = (await base.exercices.toArray()).find((x) => x.source === 'Dumbbell_Lunges')!;
    const v2 = CORRECTIONS.find((c) => c.source === 'Dumbbell_Lunges' && c.v === 2)!;
    await base.exercices.update(e.id!, { musclesPrincipaux: v2.avant.p, musclesSecondaires: v2.avant.s });
    await base.reglages.delete('versionBibliotheque');
    await initialiserBase(base);
    expect(await base.exercices.get(e.id!)).toMatchObject({ musclesPrincipaux: ['Quadriceps', 'Fessiers'], musclesSecondaires: ['Ischios'] });
  });

  it('recherche : abréviations et mot exact d’abord', () => {
    const premier = (q: string) => rechercher(BIBLIOTHEQUE, q, (e) => `${e.nom} ${motsCles(e.source)}`)[0]?.nom;
    expect(premier('rdl')).toMatch(/^Soulevé de terre roumain/);
    expect(premier('t-bar')).toMatch(/^Rowing T-bar/);
    expect(premier('ab wheel')).toBe('Roulette abdominale');
    expect(premier('ohp')).toMatch(/militaire/);
  });

  it('isolation et exercices tenus dans le temps', () => {
    const e = (source: string) => BIBLIOTHEQUE.find((x) => x.source === source)!;
    expect(estIsolation(e('Side_Lateral_Raise'))).toBe(true);
    expect(estIsolation(e('Face_Pull'))).toBe(true);
    expect(estIsolation(e('Barbell_Bench_Press_-_Medium_Grip'))).toBe(false);
    expect(enSecondes(e('Plank'))).toBe(true);
    expect(enSecondes(e('Crunches'))).toBe(false);
    expect(enSecondes(e('Knee_Hip_Raise_On_Parallel_Bars'))).toBe(false);
    expect(enSecondes(e('Farmers_Walk'))).toBe(true);
  });
});
