// Export / import : c'est la seule sauvegarde, il doit être fiable.
// - JSON complet et versionné (photos incluses en base64) ;
// - CSV : une ligne par série (pour un tableur) ;
// - import avec validation, aperçu, puis « remplacer » ou « fusionner ».

import { db, TABLES, type BaseMuscu, type NomTable } from './db';
import { unRM } from './calculs';
import { cleSeance } from './seance';
import { normaliser } from './recherche';
import { nombre } from './format';
import type { Cardio, Exercice, Modele, Poids, Reglage, Seance, Serie } from './types';

export const FORMAT_APPLICATION = 'carnet-muscu';
/** Version du format de fichier d'export. */
export const VERSION_FORMAT = 1;

type ExerciceExporte = Omit<Exercice, 'photo'> & { photo?: string };

export interface DonneesExport {
  exercices: ExerciceExporte[];
  modeles: Modele[];
  seances: Seance[];
  series: Serie[];
  poids: Poids[];
  cardio: Cardio[];
  reglages: Reglage[];
}

export interface FichierExport {
  application: typeof FORMAT_APPLICATION;
  version: number;
  schemaBase: number;
  exporteLe: string;
  donnees: DonneesExport;
}

// ——— Conversions Blob ⇄ data URL (photos) ———

export async function blobVersDataUrl(b: Blob): Promise<string> {
  const octets = new Uint8Array(await b.arrayBuffer());
  let bin = '';
  for (let i = 0; i < octets.length; i += 0x8000) bin += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return `data:${b.type || 'application/octet-stream'};base64,${btoa(bin)}`;
}

export function dataUrlVersBlob(url: string): Blob {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
  if (!m) throw new Error('Photo illisible');
  const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  const octets = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
  return new Blob([octets], { type: m[1] || 'application/octet-stream' });
}

// ——— Export ———

export async function exporterDonnees(base: BaseMuscu = db): Promise<FichierExport> {
  // Lecture des tables dans une seule transaction ; les photos sont converties APRÈS :
  // attendre autre chose que la base (ici un Blob) referme la transaction dans un vrai navigateur.
  const [exercices, modeles, seances, series, poids, cardio, reglages] = await base.transaction('r', TABLES.map((t) => base.table(t)), () =>
    Promise.all([
      base.exercices.toArray(),
      base.modeles.toArray(),
      base.seances.toArray(),
      base.series.toArray(),
      base.poids.toArray(),
      base.cardio.toArray(),
      base.reglages.toArray(),
    ]),
  );
  return {
    application: FORMAT_APPLICATION,
    version: VERSION_FORMAT,
    schemaBase: base.verno,
    exporteLe: new Date().toISOString(),
    donnees: { exercices: await Promise.all(exercices.map(exerciceExporte)), modeles, seances, series, poids, cardio, reglages },
  };
}

/** Une photo illisible ne doit pas empêcher la sauvegarde du reste. */
async function exerciceExporte({ photo, ...reste }: Exercice): Promise<ExerciceExporte> {
  if (!(photo instanceof Blob)) return reste;
  try {
    return { ...reste, photo: await blobVersDataUrl(photo) };
  } catch (e) {
    console.error('Photo illisible', reste.nom, e);
    return reste;
  }
}

const csvCellule = (v: string) => {
  // Un nom qui commence par « = » serait lu comme une formule par le tableur.
  const t = /^[=+@]/.test(v) ? `'${v}` : v;
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** CSV « à la française » : séparateur « ; », virgule décimale, UTF-8 avec BOM (Excel). */
export async function exporterCsv(base: BaseMuscu = db): Promise<string> {
  const [seances, series, exercices, modeles] = await Promise.all([
    base.seances.toArray(),
    base.series.toArray(),
    base.exercices.toArray(),
    base.modeles.toArray(),
  ]);
  const s = new Map(seances.map((x) => [x.id!, x]));
  const e = new Map(exercices.map((x) => [x.id!, x]));
  const m = new Map(modeles.map((x) => [x.id!, x]));
  const lignes = [['date', 'heure', 'seance_id', 'modele', 'exercice', 'serie', 'charge_kg', 'reps', 'echauffement', 'degressive', 'echec', 'un_rm_estime_kg']];
  const tri = [...series].sort((a, b) => {
    const da = s.get(a.seanceId)?.date ?? '';
    const dbb = s.get(b.seanceId)?.date ?? '';
    return da < dbb ? -1 : da > dbb ? 1 : a.faiteA - b.faiteA;
  });
  for (const x of tri) {
    const seance = s.get(x.seanceId);
    const h = new Date(x.faiteA);
    const r = x.echauffement || x.degressive ? null : unRM(x.charge, x.reps);
    lignes.push([
      seance?.date ?? '',
      `${String(h.getHours()).padStart(2, '0')}:${String(h.getMinutes()).padStart(2, '0')}`,
      String(x.seanceId),
      seance?.modeleId !== undefined ? (m.get(seance.modeleId)?.nom ?? '') : '',
      e.get(x.exerciceId)?.nom ?? `#${x.exerciceId}`,
      String(x.ordre + 1),
      nombre(x.charge, 2).replace(/\s/g, ''),
      String(x.reps),
      x.echauffement ? 'oui' : 'non',
      x.degressive ? 'oui' : 'non',
      x.echec ? 'oui' : 'non',
      r === null ? '' : nombre(r, 1).replace(/\s/g, ''),
    ]);
  }
  return '\uFEFF' + lignes.map((l) => l.map(csvCellule).join(';')).join('\r\n') + '\r\n';
}

// ——— Validation ———

export interface Apercu {
  exercices: number;
  exercicesPerso: number;
  modeles: number;
  seances: number;
  series: number;
  poids: number;
  cardio: number;
  /** Séries sans séance, laissées de côté. */
  orphelines: number;
  exporteLe?: string;
}

export type ResultatValidation = { ok: true; fichier: FichierExport; apercu: Apercu } | { ok: false; erreurs: string[] };

const estNombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const estTexte = (v: unknown): v is string => typeof v === 'string';
const estDate = (v: unknown) => estTexte(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
const estId = (v: unknown) => v === undefined || (estNombre(v) && Number.isInteger(v) && v > 0);
const opt = (v: unknown, f: (x: unknown) => boolean) => v === undefined || v === null || f(v);

const estSupersets = (v: unknown) => Array.isArray(v) && v.every((g) => Array.isArray(g) && g.every(estNombre));

type Verif = (x: Record<string, unknown>) => string | null;

const VERIFS: Record<NomTable, Verif> = {
  exercices: (x) =>
    !estId(x.id) ? 'id' :
    !estTexte(x.nom) || !x.nom.trim() ? 'nom' :
    !Array.isArray(x.musclesPrincipaux) || !x.musclesPrincipaux.every(estTexte) ? 'musclesPrincipaux' :
    !Array.isArray(x.musclesSecondaires) || !x.musclesSecondaires.every(estTexte) ? 'musclesSecondaires' :
    !estTexte(x.materiel) ? 'materiel' :
    !estNombre(x.reposSec) ? 'reposSec' :
    typeof x.perso !== 'boolean' ? 'perso' :
    typeof x.masque !== 'boolean' ? 'masque' :
    !opt(x.photo, (p) => estTexte(p) && p.startsWith('data:')) ? 'photo' :
    !opt(x.image, estTexte) ? 'image' : null,
  modeles: (x) =>
    !estId(x.id) ? 'id' :
    !estTexte(x.nom) ? 'nom' :
    !Array.isArray(x.items) ||
    !x.items.every((i: Record<string, unknown>) => i && estNombre(i.exerciceId) && estNombre(i.series) && opt(i.reposSec, estNombre) && opt(i.reps, estNombre))
      ? 'items' :
    !opt(x.supersets, estSupersets) ? 'supersets' : null,
  seances: (x) =>
    !estId(x.id) ? 'id' :
    !estDate(x.date) ? 'date' :
    !opt(x.modeleId, estNombre) ? 'modeleId' :
    !estNombre(x.debut) ? 'debut' :
    !opt(x.fin, estNombre) ? 'fin' :
    x.statut !== 'en_cours' && x.statut !== 'terminee' ? 'statut' :
    !Array.isArray(x.exercices) || !x.exercices.every(estNombre) ? 'exercices' :
    !opt(x.supersets, estSupersets) ? 'supersets' : null,
  series: (x) =>
    !estId(x.id) ? 'id' :
    !estNombre(x.seanceId) ? 'seanceId' :
    !estNombre(x.exerciceId) ? 'exerciceId' :
    !estNombre(x.ordre) ? 'ordre' :
    !estNombre(x.charge) || x.charge < 0 ? 'charge' :
    !estNombre(x.reps) || x.reps < 0 ? 'reps' :
    typeof x.echauffement !== 'boolean' ? 'echauffement' :
    !opt(x.degressive, (b) => typeof b === 'boolean') ? 'degressive' :
    !opt(x.echec, (b) => typeof b === 'boolean') ? 'echec' :
    !estNombre(x.faiteA) ? 'faiteA' : null,
  poids: (x) => (!estId(x.id) ? 'id' : !estDate(x.date) ? 'date' : !estNombre(x.kg) ? 'kg' : null),
  cardio: (x) =>
    !estId(x.id) ? 'id' :
    !estDate(x.date) ? 'date' :
    !opt(x.seanceId, estNombre) ? 'seanceId' :
    !estTexte(x.type) ? 'type' :
    !estNombre(x.dureeSec) ? 'dureeSec' :
    !opt(x.distanceM, estNombre) ? 'distanceM' :
    !opt(x.niveau, estTexte) ? 'niveau' :
    !opt(x.fcMoy, estNombre) ? 'fcMoy' :
    !opt(x.calories, estNombre) ? 'calories' : null,
  reglages: (x) => (!estTexte(x.cle) ? 'cle' : null),
};

/** Valide un fichier d'export (texte JSON) et en donne un aperçu. */
export function validerImport(texte: string): ResultatValidation {
  let brut: unknown;
  try {
    brut = JSON.parse(texte.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, erreurs: ['Le fichier n’est pas un JSON valide.'] };
  }
  const f = brut as Partial<FichierExport>;
  if (!f || typeof f !== 'object' || f.application !== FORMAT_APPLICATION) {
    return { ok: false, erreurs: ['Ce fichier ne provient pas de Carnet Muscu.'] };
  }
  if (!estNombre(f.version) || f.version > VERSION_FORMAT) {
    return { ok: false, erreurs: [`Version de fichier non prise en charge (${String(f.version)}). Mettez l’appli à jour.`] };
  }
  const d = f.donnees as unknown as Record<string, unknown> | undefined;
  if (!d || typeof d !== 'object') return { ok: false, erreurs: ['Section « donnees » absente.'] };
  const erreurs: string[] = [];
  let orphelines = 0;
  for (const t of TABLES) {
    const l = d[t] ?? [];
    if (!Array.isArray(l)) {
      erreurs.push(`« ${t} » devrait être une liste.`);
      continue;
    }
    // D'anciennes versions acceptaient une pesée ou un cardio sans date : on les laisse de côté.
    const lignes = t === 'poids' || t === 'cardio' ? l.filter((x) => x?.date !== '') : l;
    d[t] = lignes;
    const ids = new Set<unknown>();
    lignes.forEach((x, i) => {
      if (!x || typeof x !== 'object') {
        erreurs.push(`${t}[${i}] : enregistrement invalide.`);
        return;
      }
      const champ = VERIFS[t](x as Record<string, unknown>);
      if (champ) erreurs.push(`${t}[${i}] : champ « ${champ} » invalide.`);
      const cle = t === 'reglages' ? (x as Reglage).cle : (x as { id?: number }).id;
      if (cle !== undefined) {
        if (ids.has(cle)) erreurs.push(`${t}[${i}] : identifiant en double (${String(cle)}).`);
        ids.add(cle);
      }
    });
  }
  if (erreurs.length === 0) {
    // Cohérence des références.
    const donnees = d as unknown as DonneesExport;
    const seances = new Set(donnees.seances.map((s) => s.id));
    const exos = new Set(donnees.exercices.map((e) => e.id));
    // Une copie doit toujours pouvoir être récupérée. Série sans séance : laissée de côté.
    const avant = donnees.series.length;
    donnees.series = donnees.series.filter((s) => seances.has(s.seanceId));
    orphelines = avant - donnees.series.length;
    // Série d'un exercice disparu : l'exercice est recréé (masqué), l'historique est gardé.
    for (const id of new Set(donnees.series.map((s) => s.exerciceId))) {
      if (exos.has(id)) continue;
      donnees.exercices.push({ id, nom: `Exercice supprimé (${id})`, musclesPrincipaux: [], musclesSecondaires: [], materiel: 'Autre', reposSec: 90, perso: true, masque: true });
    }
  }
  if (erreurs.length) return { ok: false, erreurs: erreurs.slice(0, 20).concat(erreurs.length > 20 ? [`… et ${erreurs.length - 20} autres erreurs.`] : []) };
  const fichier = f as FichierExport;
  const x = fichier.donnees;
  return {
    ok: true,
    fichier,
    apercu: {
      exercices: x.exercices.length,
      exercicesPerso: x.exercices.filter((e) => e.perso).length,
      modeles: x.modeles.length,
      seances: x.seances.length,
      series: x.series.length,
      poids: x.poids.length,
      cardio: x.cardio.length,
      orphelines,
      exporteLe: fichier.exporteLe,
    },
  };
}

function versExercice(e: ExerciceExporte): Exercice {
  const { photo, ...reste } = e;
  return photo ? { ...reste, photo: dataUrlVersBlob(photo) } : (reste as Exercice);
}

/** Remplace TOUTES les données locales par celles du fichier (identifiants conservés). */
export async function importerRemplacer(f: FichierExport, base: BaseMuscu = db): Promise<void> {
  const d = f.donnees;
  const exercices = d.exercices.map(versExercice);
  await base.transaction('rw', TABLES.map((t) => base.table(t)), async () => {
    // La date de dernière sauvegarde est propre à cet appareil : on la garde
    // (sinon importer un vieux fichier relancerait le rappel de sauvegarde).
    const sauvegarde = await base.reglages.get('derniereSauvegarde');
    for (const t of TABLES) await base.table(t).clear();
    await base.exercices.bulkPut(exercices);
    await base.modeles.bulkPut(d.modeles);
    await base.seances.bulkPut(d.seances);
    await base.series.bulkPut(d.series);
    await base.poids.bulkPut(d.poids);
    await base.cardio.bulkPut(d.cardio);
    await base.reglages.bulkPut(d.reglages.filter((r) => r.cle !== 'derniereSauvegarde'));
    if (sauvegarde) await base.reglages.put(sauvegarde);
  });
}

export interface BilanFusion {
  exercices: number;
  modeles: number;
  seances: number;
  series: number;
  poids: number;
  cardio: number;
}

/**
 * Fusionne le fichier avec les données locales, sans doublon :
 * - exercices : rapprochés par identifiant de bibliothèque, sinon par nom ;
 * - modèles : rapprochés par nom ;
 * - séances : une séance déjà présente (même identité, voir cleSeance) est complétée : les séries qui
 *   n'y sont plus reviennent, celles qui ont été corrigées ici restent comme elles sont ;
 * - poids : une mesure à la même date est ignorée ; cardio : doublons exacts ignorés ;
 * - réglages : on garde ceux de l'appareil.
 * Les identifiants importés sont renumérotés.
 */
export async function importerFusionner(f: FichierExport, base: BaseMuscu = db): Promise<BilanFusion> {
  const d = f.donnees;
  const bilan: BilanFusion = { exercices: 0, modeles: 0, seances: 0, series: 0, poids: 0, cardio: 0 };
  await base.transaction('rw', TABLES.map((t) => base.table(t)), async () => {
    // Exercices
    const locaux = await base.exercices.toArray();
    const parSource = new Map(locaux.filter((e) => e.source).map((e) => [e.source!, e.id!]));
    const parNom = new Map(locaux.map((e) => [normaliser(e.nom), e.id!]));
    const mapExo = new Map<number, number>();
    for (const e of d.exercices) {
      const existant = (e.source && parSource.get(e.source)) || parNom.get(normaliser(e.nom));
      if (existant) {
        mapExo.set(e.id!, existant);
        continue;
      }
      const { id: _id, ...sansId } = versExercice(e);
      const nouvel = (await base.exercices.add(sansId)) as number;
      mapExo.set(e.id!, nouvel);
      parNom.set(normaliser(e.nom), nouvel);
      bilan.exercices++;
    }
    const traduire = (l: number[][]) => l.map((g) => g.filter((e) => mapExo.has(e)).map((e) => mapExo.get(e)!)).filter((g) => g.length > 1);
    // Modèles
    const modelesLocaux = await base.modeles.toArray();
    const modeleParNom = new Map(modelesLocaux.map((m) => [normaliser(m.nom), m.id!]));
    const mapModele = new Map<number, number>();
    for (const m of d.modeles) {
      const existant = modeleParNom.get(normaliser(m.nom));
      if (existant) {
        mapModele.set(m.id!, existant);
        continue;
      }
      const nouvel = (await base.modeles.add({
        nom: m.nom,
        items: m.items.filter((i) => mapExo.has(i.exerciceId)).map((i) => ({ ...i, exerciceId: mapExo.get(i.exerciceId)! })),
        ...(m.supersets ? { supersets: traduire(m.supersets) } : {}),
      })) as number;
      mapModele.set(m.id!, nouvel);
      bilan.modeles++;
    }
    // Séances et séries
    // Deux séances saisies après coup le même jour peuvent partager la même clé : on les compte.
    const locales = new Map<string, Seance[]>();
    for (const s of await base.seances.toArray()) locales.set(cleSeance(s), [...(locales.get(cleSeance(s)) ?? []), s]);
    /** Séances présentes des deux côtés : [dans le fichier, ici]. */
    const communes: [Seance, Seance][] = [];
    const enCoursLocale = await base.seances.where('statut').equals('en_cours').count();
    const mapSeance = new Map<number, number>();
    for (const s of d.seances) {
      const ici = locales.get(cleSeance(s))?.shift();
      if (ici) {
        if (ici.statut === 'terminee') communes.push([s, ici]);
        continue;
      }
      const { id: _id, ...sansId } = s;
      const nouvel = (await base.seances.add({
        ...sansId,
        // Jamais deux séances en cours : une séance importée en cours est close.
        statut: s.statut === 'en_cours' && enCoursLocale > 0 ? 'terminee' : s.statut,
        modeleId: s.modeleId !== undefined ? mapModele.get(s.modeleId) : undefined,
        exercices: [...new Set(s.exercices.filter((e) => mapExo.has(e)).map((e) => mapExo.get(e)!))],
        ...(s.supersets ? { supersets: traduire(s.supersets) } : {}),
        remplacements: s.remplacements
          ? Object.fromEntries(
              Object.entries(s.remplacements)
                .filter(([a, n]) => mapExo.has(Number(a)) && mapExo.has(n))
                .map(([a, n]) => [mapExo.get(Number(a))!, mapExo.get(n)!]),
            )
          : undefined,
      })) as number;
      mapSeance.set(s.id!, nouvel);
      bilan.seances++;
    }
    const nouvellesSeries = d.series
      .filter((x) => mapSeance.has(x.seanceId) && mapExo.has(x.exerciceId))
      .map(({ id: _id, ...x }) => ({ ...x, seanceId: mapSeance.get(x.seanceId)!, exerciceId: mapExo.get(x.exerciceId)! }));
    await base.series.bulkAdd(nouvellesSeries);
    bilan.series = nouvellesSeries.length;
    // Séries effacées ici mais présentes dans le fichier : elles reviennent à leur place.
    for (const [f0, ici] of communes) {
      const decalage = ici.debut - f0.debut;
      const l = await base.series.where('seanceId').equals(ici.id!).toArray();
      const connues = new Set(l.map((x) => `${x.exerciceId}:${x.faiteA}`));
      const manquantes = d.series
        .filter((x) => x.seanceId === f0.id && mapExo.has(x.exerciceId))
        .map(({ id: _id, ...x }) => ({ ...x, seanceId: ici.id!, exerciceId: mapExo.get(x.exerciceId)!, faiteA: x.faiteA + decalage }))
        .filter((x) => !connues.has(`${x.exerciceId}:${x.faiteA}`));
      if (manquantes.length === 0) continue;
      await base.series.bulkAdd(manquantes);
      const toutes = (await base.series.where('seanceId').equals(ici.id!).toArray()).sort((a, b) => a.faiteA - b.faiteA);
      const rang = new Map<number, number>();
      await base.series.bulkPut(
        toutes.map((x) => {
          const ordre = rang.get(x.exerciceId) ?? 0;
          rang.set(x.exerciceId, ordre + 1);
          return { ...x, ordre };
        }),
      );
      await base.seances.update(ici.id!, { exercices: [...new Set([...ici.exercices, ...toutes.map((x) => x.exerciceId)])] });
      bilan.series += manquantes.length;
    }
    // Poids
    const datesPoids = new Set((await base.poids.toArray()).map((p) => p.date));
    for (const p of d.poids) {
      if (datesPoids.has(p.date)) continue;
      await base.poids.add({ date: p.date, kg: p.kg });
      datesPoids.add(p.date);
      bilan.poids++;
    }
    // Cardio
    const cleCardio = (c: Cardio) => [c.date, c.type, c.dureeSec, c.distanceM ?? '', c.seanceId ?? ''].join('|');
    const cardiosLocaux = new Set((await base.cardio.toArray()).map(cleCardio));
    for (const c of d.cardio) {
      if (c.seanceId !== undefined && !mapSeance.has(c.seanceId)) continue; // séance déjà présente localement
      const { id: _id, ...sansId } = c;
      const nouveau: Cardio = { ...sansId, seanceId: c.seanceId !== undefined ? mapSeance.get(c.seanceId) : undefined };
      if (cardiosLocaux.has(cleCardio(nouveau))) continue;
      await base.cardio.add(nouveau);
      cardiosLocaux.add(cleCardio(nouveau));
      bilan.cardio++;
    }
  });
  return bilan;
}

// ——— Partage / téléchargement ———

/** Partage via la Web Share API (Fichiers, iCloud, Drive, mail…), avec repli sur le téléchargement. */
export async function partagerFichier(nom: string, contenu: string, type: string): Promise<'partage' | 'telechargement' | 'annule'> {
  const fichier = new File([contenu], nom, { type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [fichier] })) {
    try {
      await nav.share({ files: [fichier], title: nom });
      return 'partage';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'annule';
      // Autre erreur : on se rabat sur le téléchargement.
    }
  }
  const url = URL.createObjectURL(fichier);
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'telechargement';
}
