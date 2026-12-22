import { describe, expect, it } from 'vitest';
import { conseilSeance, conseilSuite, cran, montee, repsPourMonter, type Passage } from '../src/lib/coach';
import { ajouterJours } from '../src/lib/dates';

const auj = '2026-12-22';
/** Séance d'il y a `jours` jours : [charge, reps…]. */
const le = (jours: number, charge: number, ...reps: number[]): Passage => ({
  date: ajouterJours(auj, -jours),
  modeleId: 1,
  series: reps.map((r) => ({ charge, reps: r, echauffement: false })),
});
const conseil = (l: Passage[], o: object = {}) => {
  const c = conseilSeance(l, { aujourdhui: auj, pas: 2.5, modeleId: 1, ...o });
  return c && [c.genre, c.charge, c.reps];
};

describe('conseilSeance', () => {
  it('monte quand toutes les séries atteignent les reps visées', () => {
    expect(conseil([le(7, 80, 8, 8, 8)], { repsVisees: 8 })).toEqual(['monter', 82.5, 8]);
    expect(conseil([le(7, 80, 8, 8, 7)], { repsVisees: 8 })).toBeNull();
    expect(conseil([le(7, 80, 8, 8)], { repsVisees: 8, series: 3 })).toBeNull();
  });
  it('gros saut : deux reps de plus avant de monter ; grosse charge : cran plus grand', () => {
    expect(conseil([le(7, 22.5, 12, 12, 12)], { repsVisees: 12 })).toBeNull();
    expect(conseil([le(7, 22.5, 14, 14, 14)], { repsVisees: 12 })).toEqual(['monter', 25, 12]);
    expect(cran(180, 2.5)).toBe(5);
    expect(cran(60, 2.5)).toBe(2.5);
  });
  it('sans reps visées : la fourchette part de la première séance à cette charge', () => {
    // 100 kg × 5 : une rep de plus suffit ; 8 kg avec un pas de 1 : quatre.
    expect(repsPourMonter(100, 2.5, { depart: 5 })).toEqual({ bas: 5, haut: 6 });
    expect(repsPourMonter(8, 1, { depart: 10 })).toEqual({ bas: 10, haut: 14 });
    expect(conseil([le(14, 100, 5, 5, 5), le(7, 100, 6, 6, 6)])).toEqual(['monter', 102.5, 5]);
    expect(conseil([le(7, 100, 5, 5, 5)])).toBeNull();
  });
  it('conseil ignoré et rien de mieux depuis : on n’insiste pas', () => {
    expect(conseil([le(14, 80, 8, 8, 8), le(7, 80, 8, 8, 8)], { repsVisees: 8 })).toBeNull();
    expect(conseil([le(14, 80, 8, 8, 8), le(7, 80, 9, 8, 8)], { repsVisees: 8 })?.[0]).toBe('monter');
  });
  it('après une pause, on reprend plus léger au lieu de monter', () => {
    expect(conseil([le(35, 80, 8, 8, 8)], { repsVisees: 8 })).toEqual(['reprise', 70, undefined]);
    expect(conseil([le(200, 80, 8, 8, 8)], { repsVisees: 8 })).toEqual(['reprise', 62.5, undefined]);
    expect(conseil([le(35, 20, 8, 8)], { chargeMin: 20 })).toBeNull();
  });
  it('après une semaine légère, on revient à la vraie charge', () => {
    expect(conseil([le(14, 65, 9, 8, 8), le(7, 55, 9, 9, 9)])).toEqual(['retour', 65, undefined]);
    // Séries nettement plus longues : c'est un choix.
    expect(conseil([le(14, 100, 5, 5), le(7, 80, 10, 10)])).toBeNull();
    // Un mois et demi plus tard, l'ancienne charge ne vaut plus référence.
    expect(conseil([le(60, 65, 9, 8), le(7, 55, 9, 9)])).toBeNull();
  });
  it('quatre séances sans une rep de plus : le dit', () => {
    const l = [28, 21, 14, 7].map((j) => le(j - 7 + 1, 65, 9, 8, 7));
    expect(conseil(l)).toEqual(['stagne', 57.5, undefined]);
    expect(conseil([...l.slice(0, 3), le(1, 65, 9, 8, 8)])).toBeNull();
  });
  it('jour lourd et jour léger ne se mélangent pas ; pyramide et poids du corps : rien', () => {
    const leger = { ...le(3, 60, 12, 12, 12), modeleId: 2 };
    expect(conseil([le(7, 80, 8, 8, 8), leger], { repsVisees: 8 })).toEqual(['monter', 82.5, 8]);
    expect(conseil([{ ...le(7, 80, 8), series: [80, 85, 90].map((charge) => ({ charge, reps: 5, echauffement: false })) }])).toBeNull();
    expect(conseil([le(7, 0, 12, 12)])).toBeNull();
    expect(conseil([])).toBeNull();
  });
});

describe('conseilSuite', () => {
  it('trois reps de moins que prévu : une charge qui remet dans la fourchette', () => {
    expect(conseilSuite({ charge: 80, reps: 5 }, { visees: 8, prochaine: 80, pas: 2.5 })?.charge).toBe(70);
    expect(conseilSuite({ charge: 80, reps: 6 }, { visees: 8, prochaine: 80, pas: 2.5 })).toBeNull();
    expect(conseilSuite({ charge: 80, reps: 5 }, { visees: 8, prochaine: 70, pas: 2.5 })).toBeNull();
    expect(conseilSuite({ charge: 20, reps: 3 }, { visees: 8, prochaine: 20, pas: 2.5, chargeMin: 20 })).toBeNull();
  });
});

describe('montee', () => {
  const m = (charge: number, reps: number, o: object = {}) => montee(charge, reps, { pas: 2.5, barre: 20, ...o }).map((p) => `${p.charge}x${p.reps}`);
  it('plus c’est lourd, plus il y a de paliers', () => {
    expect(m(80, 8)).toEqual(['40x8', '60x4']);
    expect(m(120, 5)).toEqual(['47.5x6', '72.5x4', '95x2']);
    expect(m(60, 12)).toEqual(['35x8']);
    expect(m(80, 8, { dejaChaud: true })).toEqual(['55x5']);
  });
  it('jamais sous la barre, jamais deux fois le même palier', () => {
    expect(m(30, 8)).toEqual(['20x8', '22.5x4']);
    expect(m(20, 8)).toEqual([]);
    expect(m(0, 8)).toEqual([]);
  });
});
