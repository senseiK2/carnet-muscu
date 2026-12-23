import { describe, expect, it } from 'vitest';
import {
  courbesExercice,
  maxParPeriode,
  moyenneMobile7j,
  pentePoids,
  recordsAffiches,
  tendance,
  modeTendance,
  seriesTexte,
  changementsModele,
  appliquerChangements,
  libelleRecord,
  preRemplir,
  records,
  erreurSaisie,
  modeleSuivant,
  recordsBattus,
  recordsDeSeance,
  seriesParMuscle,
  seriesParMuscleParSemaine,
  unRM,
  volume,
  suiveurs,
  seriesPleines,
  niveau,
} from '../src/lib/calculs';
import type { Exercice, Serie } from '../src/lib/types';

let n = 0;
function serie(charge: number, reps: number, o: Partial<Serie> = {}): Serie {
  n++;
  return { id: n, seanceId: 1, exerciceId: 1, ordre: 0, charge, reps, echauffement: false, faiteA: n * 1000, ...o };
}

describe('Max estimé (Brzycki)', () => {
  it('vaut la charge pour 1 rep', () => expect(unRM(100, 1)).toBe(100));
  it('kg × 36 / (37 − reps), sans saut entre 1 et 2 reps', () => {
    expect(unRM(80, 8)).toBeCloseTo(80 * (36 / 29));
    expect(unRM(95, 2)!).toBeLessThan(unRM(100, 1)!);
    expect(unRM(100, 10)).toBeCloseTo(133.333, 2);
  });
  it('ignore les séries hors 1 à 10 reps', () => {
    expect(unRM(60, 11)).toBeNull();
    expect(unRM(60, 0)).toBeNull();
    expect(unRM(0, 5)).toBeNull();
  });
});

describe('Volume', () => {
  it('somme charge × reps des séries de travail', () => {
    const l = [serie(80, 8), serie(80, 7), serie(40, 10, { echauffement: true })];
    const avec = (nom: string, materiel: string) => volume(l, new Map([[l[0].exerciceId, { nom, materiel } as Exercice]]));
    expect(avec('Développé couché', 'Barre')).toBe(80 * 15);
    // Charge notée par haltère : les deux comptent, sauf haltère unique tenu à deux mains.
    expect(avec('Curl marteau', 'Haltères')).toBe(2 * 80 * 15);
    expect(avec('Extension triceps haltère derrière la tête', 'Haltères')).toBe(80 * 15);
    expect(avec('Goblet squat', 'Kettlebell')).toBe(80 * 15);
  });
});

describe('Records', () => {
  it('détecte charge max, 1RM et charges à 1/3/5/8/10 reps', () => {
    const r = records([serie(100, 3), serie(90, 5), serie(80, 10), serie(105, 1)]);
    expect(r.get('charge')?.valeur).toBe(105);
    expect(r.get('rm1')?.valeur).toBe(105);
    expect(r.get('rm3')?.valeur).toBe(100);
    expect(r.get('rm5')?.valeur).toBe(90);
    expect(r.get('rm8')?.valeur).toBe(80);
    expect(r.get('rm10')?.valeur).toBe(80);
    expect(r.get('unrm')?.valeur).toBeCloseTo(Math.max(100 * (36 / 34), 90 * (36 / 32), 80 * (36 / 27), 105));
  });
  it('exclut les échauffements', () => {
    const r = records([serie(60, 5), serie(200, 5, { echauffement: true })]);
    expect(r.get('charge')?.valeur).toBe(60);
  });
  it('signale un record battu, pas la première série', () => {
    expect(recordsBattus(serie(80, 8), [])).toEqual([]);
    const hist = [serie(80, 8), serie(80, 8)];
    const battus = recordsBattus(serie(82.5, 8), hist);
    expect(battus.map((b) => b.type)).toContain('charge');
    expect(battus.map((b) => b.type)).toContain('unrm');
    expect(battus[0].type).toBe('unrm');
    expect(battus.find((b) => b.type === 'charge')?.ancien).toBe(80);
    // Seul le record de reps pertinent (8) est annoncé, pas ceux à 1, 3 et 5 reps.
    expect(battus.map((b) => b.type).sort()).toEqual(['charge', 'rm8', 'unrm']);
  });
  it('record à 5 reps pour une série de 6', () => {
    const battus = recordsBattus(serie(100, 6), [serie(95, 5)]);
    expect(battus.map((b) => b.type)).toContain('rm5');
  });
  it('un échauffement ne bat jamais de record', () => {
    expect(recordsBattus(serie(300, 5, { echauffement: true }), [serie(80, 5)])).toEqual([]);
  });
  it('égaler un record ne compte pas', () => {
    expect(recordsBattus(serie(80, 8), [serie(80, 8)])).toEqual([]);
  });
  it('reps max au poids du corps', () => {
    const b = recordsBattus(serie(0, 12), [serie(0, 10)]);
    expect(b.map((x) => x.type)).toEqual(['reps']);
  });
  it('la première séance d’un exercice fixe la référence, sans record', () => {
    expect(recordsDeSeance([serie(20, 10, { seanceId: 2 }), serie(22.5, 10, { seanceId: 2 })], [])).toEqual([]);
    expect(recordsBattus(serie(22.5, 10), [serie(20, 10)], [])).toEqual([]);
    // Premier lest après des séances sans lest : rien à battre non plus.
    const sansLest = [serie(0, 10, { seanceId: 1 })];
    expect(recordsDeSeance([serie(5, 8, { seanceId: 2 }), serie(10, 8, { seanceId: 2 })], sansLest)).toEqual([]);
  });
  it('records de séance : meilleure valeur par exercice et type', () => {
    const hist = [serie(80, 8, { seanceId: 0 })];
    const r = recordsDeSeance([serie(82.5, 8, { seanceId: 2 }), serie(85, 8, { seanceId: 2 })], hist);
    const charge = r.find((x) => x.type === 'charge');
    expect(charge?.valeur).toBe(85);
    expect(charge?.ancien).toBe(80);
    expect(r.filter((x) => x.type === 'charge')).toHaveLength(1);
  });
});

describe('Séries par muscle', () => {
  const exos = new Map<number, Pick<Exercice, 'musclesPrincipaux' | 'musclesSecondaires'>>([
    [1, { musclesPrincipaux: ['Pectoraux'], musclesSecondaires: ['Épaules', 'Triceps'] }],
    [2, { musclesPrincipaux: ['Triceps'], musclesSecondaires: [] }],
  ]);
  it('compte 1 pour le principal et 0,5 pour chaque secondaire', () => {
    const m = seriesParMuscle([serie(80, 8), serie(80, 8), serie(30, 12, { exerciceId: 2 })], exos);
    expect(m.get('Pectoraux')).toBe(2);
    expect(m.get('Épaules')).toBe(1);
    expect(m.get('Triceps')).toBe(2);
  });
  it('exclut les échauffements', () => {
    const m = seriesParMuscle([serie(40, 10, { echauffement: true }), serie(80, 8)], exos);
    expect(m.get('Pectoraux')).toBe(1);
  });
  it('regroupe par semaine du lundi au dimanche', () => {
    const dates = new Map([
      [1, '2025-03-02'], // dimanche → semaine du lundi 24 février
      [2, '2025-03-03'], // lundi → nouvelle semaine
      [3, '2025-03-09'], // dimanche → même semaine que le 3
    ]);
    const s = seriesParMuscleParSemaine(
      [serie(80, 8, { seanceId: 1 }), serie(80, 8, { seanceId: 2 }), serie(80, 8, { seanceId: 3 })],
      exos,
      dates,
    );
    expect(s.get('2025-02-24')?.get('Pectoraux')).toBe(1);
    expect(s.get('2025-03-03')?.get('Pectoraux')).toBe(2);
  });
});

describe('Pré-remplissage', () => {
  const derniere = [serie(80, 8, { ordre: 0 }), serie(80, 8, { ordre: 1 }), serie(80, 7, { ordre: 2 })];
  it('série n ← série n de la dernière fois', () => {
    expect(preRemplir(derniere, 0)).toEqual({ charge: 80, reps: 8, echauffement: false });
    expect(preRemplir(derniere, 2)).toEqual({ charge: 80, reps: 7, echauffement: false });
  });
  it('au-delà, reprend la dernière série', () => {
    expect(preRemplir(derniere, 5)).toEqual({ charge: 80, reps: 7, echauffement: false });
  });
  it('respecte l’ordre même si la liste est mélangée', () => {
    expect(preRemplir([derniere[2], derniere[0], derniere[1]], 0).reps).toBe(8);
  });
  it('reprend le statut échauffement de la série correspondante', () => {
    const avecEch = [serie(40, 10, { ordre: 0, echauffement: true }), serie(80, 8, { ordre: 1 })];
    expect(preRemplir(avecEch, 0).echauffement).toBe(true);
    expect(preRemplir(avecEch, 1).echauffement).toBe(false);
  });
  it('valeurs par défaut sans historique', () => {
    expect(preRemplir([], 0, 'Barre')).toEqual({ charge: 20, reps: 10, echauffement: false });
    expect(preRemplir([], 0, 'Poids du corps').charge).toBe(0);
  });
  it('reps visées du modèle : remplacent les reps, jamais la charge ni les échauffements', () => {
    expect(preRemplir([], 0, 'Barre', 6)).toEqual({ charge: 20, reps: 6, echauffement: false });
    expect(preRemplir(derniere, 2, 'Barre', 6)).toEqual({ charge: 80, reps: 6, echauffement: false });
    const chauffe = [{ charge: 40, reps: 12, echauffement: true, ordre: 0 }];
    expect(preRemplir(chauffe, 0, 'Barre', 6).reps).toBe(12);
  });
});

describe('Moyenne mobile 7 jours', () => {
  it('moyenne des mesures du jour et des 6 jours précédents', () => {
    const r = moyenneMobile7j([
      { date: '2025-01-01', valeur: 80 },
      { date: '2025-01-04', valeur: 82 },
      { date: '2025-01-07', valeur: 81 },
      { date: '2025-01-08', valeur: 79 },
    ]);
    expect(r.map((p) => p.date)).toEqual(['2025-01-01', '2025-01-04', '2025-01-07', '2025-01-08']);
    expect(r[0].valeur).toBe(80);
    expect(r[1].valeur).toBe(81);
    expect(r[2].valeur).toBe(81); // 1er au 7 : (80+82+81)/3
    expect(r[3].valeur).toBeCloseTo((82 + 81 + 79) / 3); // le 1er sort de la fenêtre
  });
  it('gère le passage d’un mois et plusieurs mesures le même jour', () => {
    const r = moyenneMobile7j([
      { date: '2025-02-27', valeur: 70 },
      { date: '2025-03-02', valeur: 72 },
      { date: '2025-03-02', valeur: 74 },
    ]);
    expect(r).toHaveLength(2);
    expect(r[1].valeur).toBe(72);
  });
});

describe('Courbes par période', () => {
  it('max par semaine, mois et année', () => {
    const pts = [
      { date: '2025-01-06', valeur: 80 },
      { date: '2025-01-08', valeur: 85 },
      { date: '2025-01-13', valeur: 82 },
      { date: '2025-02-01', valeur: 90 },
    ];
    expect(maxParPeriode(pts, 'semaine')).toEqual([
      { date: '2025-01-06', valeur: 85 },
      { date: '2025-01-13', valeur: 82 },
      { date: '2025-01-27', valeur: 90 },
    ]);
    expect(maxParPeriode(pts, 'mois')).toEqual([
      { date: '2025-01-01', valeur: 85 },
      { date: '2025-02-01', valeur: 90 },
    ]);
    expect(maxParPeriode(pts, 'annee')).toEqual([{ date: '2025-01-01', valeur: 90 }]);
  });
  it('les échauffements ne comptent pas dans les courbes', () => {
    const dates = new Map([[1, '2025-01-06']]);
    const c = courbesExercice([serie(60, 5), serie(150, 5, { echauffement: true })], dates, 'semaine');
    expect(c.chargeMax[0].valeur).toBe(60);
    expect(c.unRM[0].valeur).toBeCloseTo(67.5);
  });
});

describe('Libellés en clair', () => {
  it('accorde « rep » au singulier', () => {
    expect(libelleRecord('rm1')).toBe('Meilleure charge à 1 rep');
    expect(libelleRecord('rm8')).toBe('Meilleure charge à 8 reps');
    expect(libelleRecord('unrm')).toBe('Max estimé (1 rep)');
  });
});

describe('Courbes : poids du corps', () => {
  it('trace les reps max au lieu de 0 kg', () => {
    const dates = new Map([[1, '2026-03-02'], [2, '2026-03-09']]);
    const c = courbesExercice([serie(0, 8, { seanceId: 1 }), serie(0, 11, { seanceId: 2 }), serie(0, 9, { seanceId: 2 })], dates, 'semaine');
    expect(c.chargeMax).toEqual([]);
    expect(c.repsMax.map((p) => p.valeur)).toEqual([8, 11]);
  });
});

describe('Records affichés (dédoublonnés)', () => {
  it('masque les valeurs répétées et donne le record précédent', () => {
    const l = [
      serie(70, 8, { seanceId: 1, faiteA: 1000 }),
      serie(80, 5, { seanceId: 2, faiteA: 2000 }),
      serie(80, 3, { seanceId: 2, faiteA: 2001 }),
    ];
    const r = recordsAffiches(l);
    const types = r.map((x) => x.type);
    // rm1 = charge max, rm3 = rm5 = charge max (série de 5 reps) : masqués.
    expect(types).toEqual(['charge', 'unrm', 'rm8']);
    const charge = r.find((x) => x.type === 'charge')!;
    expect(charge.valeur).toBe(80);
    expect(charge.precedent).toBe(70);
    expect(r.find((x) => x.type === 'rm8')!.precedent).toBeUndefined();
  });
  it('masque le max estimé égal à la charge max (série d’une rep)', () => {
    const r = recordsAffiches([serie(100, 1)]);
    expect(r.map((x) => x.type)).toEqual(['charge']);
  });
});

describe('Tendance', () => {
  const dates = new Map<number, string>();
  function seanceLe(id: number, date: string) {
    dates.set(id, date);
    return id;
  }
  it('compare les 4 dernières semaines aux 4 précédentes', () => {
    const l = [
      serie(80, 5, { seanceId: seanceLe(10, '2026-01-05') }),
      serie(85, 5, { seanceId: seanceLe(11, '2026-03-02') }),
      serie(90, 5, { seanceId: seanceLe(12, '2026-03-30') }),
    ];
    const t = tendance(l, dates)!;
    expect(t.mesure).toBe('unrm');
    expect(t.actuel).toBeCloseTo(90 * (36 / 32));
    expect(t.ecart4).toBeCloseTo(5 * (36 / 32));
    expect(t.ecart12).toBeCloseTo(10 * (36 / 32));
    expect(t.sens).toBe('hausse');
    expect(t.points).toHaveLength(12);
    expect(t.points[11]).toBeCloseTo(101.25);
    expect(t.derniere).toBe('2026-03-30');
  });
  it('est stable sous 1 % et sans comparaison possible', () => {
    const l = [serie(100, 5, { seanceId: seanceLe(20, '2026-02-02') }), serie(100.5, 5, { seanceId: seanceLe(21, '2026-03-02') })];
    expect(tendance(l, dates)!.sens).toBe('stable');
    expect(tendance([serie(60, 5, { seanceId: seanceLe(22, '2026-03-02') })], dates)!.ecart4).toBeUndefined();
  });
  it('mesure les reps pour le poids du corps', () => {
    const l = [serie(0, 8, { seanceId: seanceLe(30, '2026-02-02') }), serie(0, 10, { seanceId: seanceLe(31, '2026-03-02') })];
    const t = tendance(l, dates)!;
    expect(t.mesure).toBe('reps');
    expect(t.ecart4).toBe(2);
    expect(t.sens).toBe('hausse');
  });
  it('renvoie null sans série de travail', () => {
    expect(tendance([serie(80, 5, { echauffement: true, seanceId: seanceLe(40, '2026-03-02') })], dates)).toBeNull();
  });
  it('au-delà de 10 reps : meilleure série (charge puis reps)', () => {
    const l = [
      serie(12, 12, { seanceId: seanceLe(50, '2026-02-02') }),
      serie(12, 14, { seanceId: seanceLe(51, '2026-03-02') }),
      serie(10, 15, { seanceId: seanceLe(51, '2026-03-02') }),
    ];
    expect(modeTendance(l, dates, 'Haltères')).toBe('serie');
    const t = tendance(l, dates, { materiel: 'Haltères' })!;
    expect(t.mesure).toBe('serie');
    expect(t.serie).toEqual({ charge: 12, reps: 14 });
    expect(t.ecart4).toBe(2); // même charge : écart en reps
    expect(t.sens).toBe('hausse');
    // Charge plus lourde : écart en kg, même avec moins de reps.
    const t2 = tendance([...l, serie(14, 11, { seanceId: seanceLe(52, '2026-03-03') })], dates, { materiel: 'Haltères' })!;
    expect(t2.serie).toEqual({ charge: 14, reps: 11 });
    expect(t2.ecart4).toBe(2);
    expect(t2.sens).toBe('hausse');
  });
  it('poids du corps : les reps, ou la meilleure série si c’est surtout lesté', () => {
    const l = [serie(10, 5, { seanceId: seanceLe(61, '2026-02-02') }), serie(10, 9, { seanceId: seanceLe(62, '2026-03-02') }), serie(0, 8, { seanceId: seanceLe(62, '2026-03-02') }), serie(10, 8, { seanceId: seanceLe(62, '2026-03-02') })];
    expect(modeTendance(l, dates, 'Poids du corps')).toBe('serie');
    const t = tendance(l, dates, { materiel: 'Poids du corps' })!;
    expect([t.serie, t.ecart4, t.sens]).toEqual([{ charge: 10, reps: 9 }, 4, 'hausse']);
    const l2 = [...l, ...[12, 11, 10].map((r) => serie(0, r, { seanceId: seanceLe(63, '2026-03-20') }))];
    expect(modeTendance(l2, dates, 'Poids du corps')).toBe('reps');
    expect(modeTendance(l, dates, 'Élastique')).toBe('reps');
  });
  it('isolation : jamais de max estimé', () => {
    expect(modeTendance([serie(10, 8, { seanceId: seanceLe(70, '2026-03-02') })], dates, 'Haltères', true)).toBe('serie');
  });
  it('les séances à plus de 10 reps comptent pour les dates ; écart depuis le début', () => {
    const l = [serie(60, 8, { seanceId: seanceLe(80, '2026-03-02') }), serie(70, 8, { seanceId: seanceLe(81, '2026-03-09') }), serie(65, 12, { seanceId: seanceLe(82, '2026-03-16') })];
    const t = tendance(l, dates, { materiel: 'Barre', mesure: 'unrm' })!;
    expect([t.premiere, t.derniere]).toEqual(['2026-03-02', '2026-03-16']);
    expect(t.ecart4).toBeUndefined();
    expect(t.ecartDebut).toBeCloseTo(10 * (36 / 29));
  });
});

describe('Texte compact des séries', () => {
  it('regroupe par charge', () => {
    expect(seriesTexte([{ charge: 80, reps: 8 }, { charge: 80, reps: 8 }, { charge: 80, reps: 7 }, { charge: 82.5, reps: 6 }])).toBe('80 kg × 8, 8, 7 ; 82.5 kg × 6');
  });
  it('compacte les séries identiques', () => {
    const l = Array.from({ length: 4 }, () => ({ charge: 78.75, reps: 8 }));
    expect(seriesTexte(l, (n) => n.toLocaleString('fr-FR'))).toBe('4 × 8 à 78,75 kg');
    expect(seriesTexte([{ charge: 0, reps: 10 }, { charge: 0, reps: 10 }])).toBe('2 × 10 reps');
    expect(seriesTexte([{ charge: 0, reps: 10 }, { charge: 0, reps: 9 }])).toBe('10, 9 reps');
    expect(seriesTexte([{ charge: 0, reps: 1 }])).toBe('1 rep');
  });
});

describe('Mise à jour du modèle', () => {
  const items = [
    { exerciceId: 1, series: 4 },
    { exerciceId: 2, series: 3 },
    { exerciceId: 3, series: 3 },
  ];
  it('ignore les exercices sautés et les séries en moins', () => {
    expect(changementsModele(items, [1, 2, 3], new Map([[1, 2]]))).toEqual([]);
    expect(changementsModele(items, [1, 2, 3], new Map())).toEqual([]);
  });
  it('propose remplacement, ajout, séries en plus et ordre', () => {
    const ch = changementsModele(items, [3, 9, 1, 7], new Map([[1, 5], [3, 3], [9, 3], [7, 2]]), { 2: 9 });
    expect(ch).toContainEqual({ type: 'remplacement', ancien: 2, nouveau: 9 });
    expect(ch).toContainEqual({ type: 'series', exerciceId: 1, avant: 4, apres: 5 });
    expect(ch).toContainEqual({ type: 'ajout', exerciceId: 7, series: 2, apres: 1 });
    expect(ch.find((c) => c.type === 'ordre')).toBeTruthy();
    const res = appliquerChangements(items, ch);
    expect(res.map((i) => i.exerciceId)).toEqual([3, 9, 1, 7]);
    expect(res.find((i) => i.exerciceId === 1)?.series).toBe(5);
    expect(res.find((i) => i.exerciceId === 9)?.series).toBe(3);
  });
  it('un exercice sauté garde sa place', () => {
    // 2 sauté ; 3 fait avant 1 : l'ordre échange 1 et 3, 2 reste au milieu.
    const ch = changementsModele(items, [3, 1, 2], new Map([[1, 4], [3, 3]]));
    expect(ch).toEqual([{ type: 'ordre', ordre: [3, 2, 1] }]);
    expect(appliquerChangements(items, ch).map((i) => i.exerciceId)).toEqual([3, 2, 1]);
  });
});

describe('Pente du poids', () => {
  it('donne des kg par semaine', () => {
    const p = [
      { date: '2026-03-01', valeur: 80 },
      { date: '2026-03-15', valeur: 79 },
      { date: '2026-03-29', valeur: 78 },
    ];
    expect(pentePoids(p, '2026-03-30')!).toBeCloseTo(-0.5);
  });
  it('null avec trop peu de pesées', () => {
    expect(pentePoids([{ date: '2026-03-29', valeur: 80 }], '2026-03-30')).toBeNull();
  });
});

describe('erreurSaisie', () => {
  it('refuse les valeurs impossibles et accepte les autres', () => {
    expect(erreurSaisie('charge', 8000)).toMatch(/700/);
    expect(erreurSaisie('charge', -1)).not.toBeNull();
    expect(erreurSaisie('charge', NaN)).not.toBeNull();
    expect(erreurSaisie('charge', 0)).toBeNull();
    expect(erreurSaisie('charge', 82.5)).toBeNull();
    expect(erreurSaisie('reps', 0)).not.toBeNull();
    expect(erreurSaisie('reps', 120, 'Barre')).not.toBeNull();
    expect(erreurSaisie('reps', 120, 'Poids du corps')).toBeNull(); // gainage : secondes
  });
});

describe('modeleSuivant', () => {
  const [push, pull, legs] = [1, 2, 3];
  const m = [push, pull, legs];
  it('suit la liste tant que tout n’a pas été fait', () => {
    expect(modeleSuivant(m, [])).toBe(push);
    expect(modeleSuivant(m, [push])).toBe(pull);
    expect(modeleSuivant(m, [push, pull, legs])).toBe(push);
    expect(modeleSuivant(m, [push, 99])).toBe(pull);
    expect(modeleSuivant([], [])).toBeUndefined();
  });
  it('suit l’habitude', () => {
    expect(modeleSuivant(m, [push, legs, pull, push, legs, pull, push])).toBe(legs);
    expect(modeleSuivant(m, [push, push, push])).toBe(push);
  });
  it('un écart ne fait oublier aucun modèle', () => {
    // Un Push à la place de Legs, puis on suit l'appli : Legs revient tout de suite.
    const h = [push, pull, legs, push, pull, legs, push, pull, push];
    for (let i = 0; i < 9; i++) h.push(modeleSuivant(m, h)!);
    expect(h[9]).toBe(legs);
    for (const x of m) expect(h.slice(9).filter((y) => y === x).length).toBeGreaterThanOrEqual(2);
  });
  it('suit un cycle A-B-A-C', () => {
    const h = [1, 2, 1, 3, 1, 2, 1, 3];
    for (let i = 0; i < 8; i++) h.push(modeleSuivant(m, h)!);
    expect(h.slice(8)).toEqual([1, 2, 1, 3, 1, 2, 1, 3]);
  });
});

describe('suiveurs (propagation)', () => {
  const ligne = (index: number, charge: number, reps: number, plus: object = {}) => ({ index, valeurs: { charge, reps, echauffement: false, ...plus } });
  const de = (l: ReturnType<typeof ligne>[], champ: 'charge' | 'reps') => suiveurs(l, 0, l[0].valeurs, champ).map((x) => x.index);
  it('séries à la même charge : toutes suivent ; les reps seulement si elles étaient égales', () => {
    const l = [ligne(0, 72.5, 10), ligne(1, 72.5, 10), ligne(2, 72.5, 8)];
    expect(de(l, 'charge')).toEqual([1, 2]);
    expect(de(l, 'reps')).toEqual([1]);
  });
  it('pyramide, échauffement, série faite ou ligne réglée à la main : rien ne bouge', () => {
    expect(de([ligne(0, 80, 5), ligne(1, 85, 3), ligne(2, 90, 5)], 'charge')).toEqual([]);
    expect(de([ligne(0, 80, 5), ligne(1, 85, 5)], 'reps')).toEqual([]);
    const l = [ligne(0, 80, 5), ligne(1, 80, 5, { echauffement: true }), { ...ligne(2, 80, 5), serie: {} }, ligne(3, 80, 5, { propose: { charge: 75, reps: 5 } })];
    expect(de(l, 'charge')).toEqual([]);
    expect(de(l, 'reps')).toEqual([3]);
  });
});

describe('ajouts au modèle', () => {
  it('gardent leur ordre, même quand le remplacement voisin est refusé', () => {
    const items = [{ exerciceId: 1, series: 3 }, { exerciceId: 9, series: 3 }];
    const nb = new Map([[1, 3], [2, 1], [3, 1], [4, 1], [9, 3]]);
    const c = changementsModele(items, [1, 2, 3, 4, 9], nb);
    expect(appliquerChangements(items, c).map((i) => i.exerciceId)).toEqual([1, 2, 3, 4, 9]);
    const d = changementsModele(items, [5, 2, 9], new Map([[5, 3], [2, 1], [9, 3]]), { 1: 5 });
    expect(appliquerChangements(items, d).map((i) => i.exerciceId)).toEqual([5, 2, 9]);
    expect(appliquerChangements(items, d.filter((x) => x.type !== 'remplacement')).map((i) => i.exerciceId)).toEqual([1, 2, 9]);
  });
});

describe('dégressive et échec', () => {
  const d = serie(60, 8, { degressive: true });
  it('une dégressive ne compte que dans les kg soulevés', () => {
    const l = [serie(80, 8), d];
    expect(seriesPleines(l)).toHaveLength(1);
    expect(volume(l, new Map())).toBe(80 * 8 + 60 * 8);
    expect(records([d]).size).toBe(0);
    expect(recordsBattus(serie(200, 8, { degressive: true }), [serie(80, 8)])).toEqual([]);
    const exos = new Map([[1, { musclesPrincipaux: ['Pectoraux' as const], musclesSecondaires: [] }]]);
    expect(seriesParMuscle(l.map((s) => ({ ...s, exerciceId: 1 })), exos).get('Pectoraux')).toBe(1);
  });
  it('une barre ratée (0 rep) ne compte pas et n’est pas un objectif', () => {
    const rate = serie(100, 0, { echec: true });
    expect(records([rate]).size).toBe(0);
    expect(preRemplir([serie(90, 3), rate], 1).reps).toBe(3);
    expect(erreurSaisie('reps', 0, 'Barre', 0)).toBeNull();
  });
  it('s’écrit en clair', () => {
    expect(seriesTexte([serie(80, 8), serie(80, 6, { echec: true }), d])).toBe('80 kg × 8, 6 (échec) puis 60 kg × 8');
    expect(seriesTexte([{ charge: 0, reps: 45 }, { charge: 0, reps: 40 }], undefined, true)).toBe('45, 40 s');
  });
  it('au-delà de 10 reps, plus de reps que jamais à cette charge est un record', () => {
    const h = [serie(60, 12)];
    expect(recordsBattus(serie(60, 14), h).map((r) => [r.type, r.valeur, r.ancien])).toEqual([['endurance', 14, 12]]);
    // Plus de reps, mais sous une meilleure série passée : pas un record.
    expect(recordsBattus(serie(55, 13), h)).toEqual([]);
    expect(recordsBattus(serie(25, 11), [serie(27.5, 10), serie(25, 9)])).toEqual([]);
    expect(recordsBattus(serie(55, 12), h)).toEqual([]);
  });
});

describe('charge max et lest', () => {
  it('à charge égale, le record est la série qui a le plus de reps', () => {
    const l = [6, 8, 10].map((r, i) => serie(80, r, { seanceId: i + 1, faiteA: i + 1 }));
    const r = recordsAffiches(l).find((x) => x.type === 'charge')!;
    expect(r.serie.reps).toBe(10);
    expect(r.precedent).toBeUndefined();
  });
  it('un exercice en secondes ne fait pas de kilos soulevés', () => {
    const e = new Map([[1, { nom: 'Marche du fermier', materiel: 'Haltères' as const }]]);
    expect(volume([serie(30, 40)].map((s) => ({ ...s, exerciceId: 1 })), e)).toBe(0);
    expect(erreurSaisie('reps', 120, 'Haltères', 0, true)).toBeNull();
  });
  it('lest : le poids du corps compte pour comparer deux séries', () => {
    expect(niveau({ charge: 5, reps: 8 }, 75)).toBeGreaterThan(niveau({ charge: 0, reps: 8 }, 75));
    expect(niveau({ charge: 10, reps: 5 }, 80)).toBeLessThan(niveau({ charge: 5, reps: 10 }, 80));
  });
  it('isolation : plus lourd mais bien moins de reps, c’est stable', () => {
    const dates = new Map([[1, '2026-02-02'], [2, '2026-03-02']]);
    const t = tendance([serie(10, 15, { seanceId: 1 }), serie(12, 8, { seanceId: 2 })], dates, { mesure: 'serie' })!;
    expect(t.sens).toBe('stable');
  });
});

describe('preRemplir et reps visées', () => {
  const d = (l: [number, number][]) => l.map(([charge, reps], ordre) => ({ charge, reps, ordre, echauffement: false }));
  const p = (l: [number, number][], visees: number, haut?: number) => l.map((_, i) => preRemplir(d(l), i, 'Barre', visees, haut).reps);
  it('une série un peu ratée ne baisse pas l’objectif', () => {
    expect(p([[65, 8], [65, 8], [65, 8], [65, 7]], 8)).toEqual([8, 8, 8, 8]);
    expect(p([[65, 8], [65, 5], [65, 4]], 8)).toEqual([8, 5, 4]);
  });
  it('au-delà des reps visées, on garde ce qui a été fait jusqu’à l’objectif', () => {
    expect(p([[10, 13], [10, 12], [10, 16]], 12, 14)).toEqual([13, 12, 14]);
    expect(p([[80, 12]], 8)).toEqual([8]);
  });
  it('série lourde puis plus légères : reps de chacune', () => {
    expect(p([[100, 6], [85, 9], [85, 7]], 8, 8)).toEqual([6, 8, 7]);
  });
});
