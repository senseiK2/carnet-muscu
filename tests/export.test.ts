import { describe, expect, it } from 'vitest';
import { BaseMuscu, initialiserBase } from '../src/lib/db';
import {
  blobVersDataUrl,
  dataUrlVersBlob,
  exporterCsv,
  exporterDonnees,
  importerFusionner,
  importerRemplacer,
  validerImport,
} from '../src/lib/export';
import { changerDateSeance, demarrerSeance, terminerSeance, validerSerie } from '../src/lib/seance';

async function baseRemplie(nom: string) {
  const base = new BaseMuscu(nom);
  await initialiserBase(base);
  const push = (await base.modeles.toArray())[0];
  const bench = push.items[0].exerciceId;
  const s = await demarrerSeance({ modeleId: push.id, date: '2025-01-06' }, base);
  await validerSerie(s, bench, { charge: 40, reps: 10, echauffement: true }, base);
  await validerSerie(s, bench, { charge: 82.5, reps: 8, echauffement: false }, base);
  await terminerSeance(s, base);
  await base.poids.bulkAdd([
    { date: '2025-01-06', kg: 80.2 },
    { date: '2025-01-07', kg: 79.8 },
  ]);
  await base.cardio.add({ date: '2025-01-06', seanceId: s, type: 'Vélo', dureeSec: 900, distanceM: 6000, fcMoy: 130 });
  await base.exercices.add({
    nom: 'Mon exo « spécial »; test',
    musclesPrincipaux: ['Biceps'],
    musclesSecondaires: [],
    materiel: 'Autre',
    reposSec: 90,
    perso: true,
    masque: false,
  });
  return base;
}

describe('Export / import', () => {
  it('aller-retour export → import → export identique', async () => {
    const a = await baseRemplie('export-a');
    const f1 = await exporterDonnees(a);
    const v = validerImport(JSON.stringify(f1));
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.apercu.seances).toBe(1);
    expect(v.apercu.series).toBe(2);

    const b = new BaseMuscu('export-b');
    await initialiserBase(b);
    await importerRemplacer(v.fichier, b);
    const f2 = await exporterDonnees(b);
    expect(f2.donnees).toEqual(f1.donnees);
  });

  it('l’import complet garde la date de dernière sauvegarde de l’appareil', async () => {
    const a = await baseRemplie('sauvegarde-a');
    await a.reglages.put({ cle: 'derniereSauvegarde', valeur: 1000 });
    const f = await exporterDonnees(a);
    const b = new BaseMuscu('sauvegarde-b');
    await initialiserBase(b);
    await b.reglages.put({ cle: 'derniereSauvegarde', valeur: 5000 });
    await importerRemplacer(f, b);
    expect((await b.reglages.get('derniereSauvegarde'))?.valeur).toBe(5000);
  });

  it('fusion : pas de doublon en réimportant le même fichier', async () => {
    const a = await baseRemplie('fusion-a');
    const f = await exporterDonnees(a);
    const bilan = await importerFusionner(f, a);
    expect(bilan).toEqual({ exercices: 0, modeles: 0, seances: 0, series: 0, poids: 0, cardio: 0 });
    expect(await a.series.count()).toBe(2);
  });

  it('fusion dans une base vierge : tout est ajouté et les références remappées', async () => {
    const a = await baseRemplie('fusion-src');
    const src = (await a.seances.toArray())[0];
    const deux = (await a.exercices.toArray()).slice(-2).map((e) => e.id!);
    await a.seances.update(src.id!, { exercices: [...new Set([...src.exercices, ...deux])], supersets: [deux] });
    const f = await exporterDonnees(a);
    const b = new BaseMuscu('fusion-dst');
    await initialiserBase(b);
    // Décale les identifiants de la base cible.
    await b.seances.add({ date: '2024-12-01', debut: 1, statut: 'terminee', exercices: [] });
    const bilan = await importerFusionner(f, b);
    expect(bilan.seances).toBe(1);
    expect(bilan.series).toBe(2);
    expect(bilan.exercices).toBe(1); // l'exercice perso
    expect(bilan.poids).toBe(2);
    expect(bilan.cardio).toBe(1);
    const seance = (await b.seances.where('date').equals('2025-01-06').toArray())[0];
    const series = await b.series.where('seanceId').equals(seance.id!).toArray();
    expect(series).toHaveLength(2);
    expect(seance.exercices).toContain(series[0].exerciceId);
    const nomsDe = async (base: BaseMuscu, ids: number[]) => (await base.exercices.bulkGet(ids)).map((e) => e!.nom);
    expect(await nomsDe(b, seance.supersets![0])).toEqual(await nomsDe(a, deux));
    expect((await b.cardio.toArray())[0].seanceId).toBe(seance.id);
  });

  it('refuse un fichier invalide avec des erreurs lisibles', () => {
    expect(validerImport('pas du json').ok).toBe(false);
    expect(validerImport('{"application":"autre"}').ok).toBe(false);
    const r = validerImport(
      JSON.stringify({
        application: 'carnet-muscu',
        version: 1,
        donnees: { series: [{ id: 1, seanceId: 9, exerciceId: 1, ordre: 0, charge: 'lourd', reps: 5, echauffement: false, faiteA: 1 }] },
      }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs[0]).toContain('charge');
  });

  it('refuse une version de fichier plus récente', () => {
    const r = validerImport(JSON.stringify({ application: 'carnet-muscu', version: 99, donnees: {} }));
    expect(r.ok).toBe(false);
  });

  it('photos : Blob ⇄ data URL sans perte', async () => {
    const b = new Blob([new Uint8Array([0, 1, 2, 250, 255])], { type: 'image/jpeg' });
    const url = await blobVersDataUrl(b);
    expect(url.startsWith('data:image/jpeg;base64,')).toBe(true);
    const b2 = dataUrlVersBlob(url);
    expect([...new Uint8Array(await b2.arrayBuffer())]).toEqual([0, 1, 2, 250, 255]);
    expect(b2.type).toBe('image/jpeg');
  });

  it('CSV : une ligne par série, virgule décimale, échappement', async () => {
    const a = await baseRemplie('csv');
    const csv = await exporterCsv(a);
    expect(csv.startsWith('\uFEFFdate;heure')).toBe(true);
    const lignes = csv.trim().split('\r\n');
    expect(lignes).toHaveLength(3);
    expect(lignes[2]).toContain('82,5;8;non');
    expect(lignes[1]).toContain(';oui;');
  });

  it('une pesée ou un cardio sans date n’empêche pas de récupérer le reste', async () => {
    const a = await baseRemplie('export-sans-date');
    await a.poids.add({ date: '', kg: 80 });
    await a.cardio.add({ date: '', type: 'Vélo', dureeSec: 600 });
    const v = validerImport(JSON.stringify(await exporterDonnees(a)));
    expect(v.ok && [v.apercu.poids, v.apercu.cardio, v.apercu.seances]).toEqual([2, 1, 1]);
  });

  it('toute copie se récupère : série sans séance écartée, exercice disparu recréé', async () => {
    const a = await baseRemplie('export-orphelins');
    const serie = (await a.series.toArray())[1];
    await a.series.bulkAdd([{ ...serie, id: undefined, seanceId: 999 }, { ...serie, id: undefined, exerciceId: 888 }]);
    const v = validerImport(JSON.stringify(await exporterDonnees(a)));
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect([v.apercu.orphelines, v.apercu.series]).toEqual([1, 3]);
    const b = new BaseMuscu('import-orphelins');
    await importerRemplacer(v.fichier, b);
    expect((await b.exercices.get(888))?.masque).toBe(true);
    expect(await b.series.count()).toBe(3);
  });

  it('fusion : deux séances du même jour gardées, séance redatée pas doublée', async () => {
    const a = await baseRemplie('fusion-jour');
    const bench = (await a.modeles.toArray())[0].items[0].exerciceId;
    const s2 = await demarrerSeance({ date: '2025-01-06' }, a);
    await validerSerie(s2, bench, { charge: 50, reps: 5, echauffement: false }, a);
    const copie = await exporterDonnees(a);
    const b = new BaseMuscu('fusion-jour-b');
    await initialiserBase(b);
    expect((await importerFusionner(copie, b)).seances).toBe(2);
    expect((await importerFusionner(copie, b)).seances).toBe(0);
    await changerDateSeance((await b.seances.toArray())[0].id!, '2025-02-01', b);
    expect((await importerFusionner(copie, b)).seances).toBe(0);
  });

  it('fusion : une série effacée revient, une série corrigée reste corrigée', async () => {
    const a = await baseRemplie('fusion-serie');
    const copie = await exporterDonnees(a);
    const avant = (await a.series.toArray()).sort((x, y) => x.faiteA - y.faiteA);
    await a.series.delete(avant[0].id!);
    await a.series.update(avant[1].id!, { charge: 99 });
    expect((await importerFusionner(copie, a)).series).toBe(1);
    const apres = (await a.series.toArray()).filter((x) => x.exerciceId === avant[0].exerciceId).sort((x, y) => x.ordre - y.ordre);
    expect(apres.map((x) => x.faiteA)).toEqual(avant.filter((x) => x.exerciceId === avant[0].exerciceId).map((x) => x.faiteA));
    expect(apres.map((x) => x.ordre)).toEqual(apres.map((_, i) => i));
    expect((await a.series.get(avant[1].id!))?.charge).toBe(99);
    expect((await importerFusionner(copie, a)).series).toBe(0);
  });
});
