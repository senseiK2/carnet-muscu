<script lang="ts">
  import { db, enSecondes, estIsolation } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { resumeSeance } from '../lib/stats';
  import { dureeSeance, formatDateCourte, formatDateLongue, formatDuree } from '../lib/dates';
  import { kg, nombre, serieTexte } from '../lib/format';
  import { aller, retour } from '../lib/router.svelte';
  import { corpsPour, niveau, seriesPleines, seriesTexte, type Changement } from '../lib/calculs';
  import { changementsSeance, enregistreeLe, mettreAJourModele } from '../lib/seance';
  import { copierAilleurs } from '../lib/copies';
  import { signalerEchec } from '../lib/secours';
  import { toasts } from '../lib/toast.svelte';
  import { ui } from '../lib/ui.svelte';
  import type { Exercice, Serie } from '../lib/types';
  import { poidsBarre } from '../lib/disques';
  import Charge from '../components/Charge.svelte';
  import Icone from '../components/Icone.svelte';

  let { id }: { id: number } = $props();

  const resume = live(() => () => resumeSeance(id), undefined as Awaited<ReturnType<typeof resumeSeance>>);
  const seance = live(() => () => db.seances.get(id), undefined);
  const exos = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  const modele = live(
    () => {
      const m = seance.valeur?.modeleId;
      return () => (m !== undefined ? db.modeles.get(m) : undefined);
    },
    undefined,
  );
  /** Max estimé arrondi au dixième ; charges réelles exactes (31,25 kg). */
  const valeurKg = (type: string, v: number) => (type === 'unrm' ? nombre(v, 1) : kg(v));
  const exo = (i: number) => exos.valeur.find((e) => e.id === i);
  const enTemps = (i: number) => enSecondes(exo(i));
  type Rec = NonNullable<typeof resume.valeur>['records'][number];
  function texteRecord(r: Rec, exId: number, meilleure: Serie): string {
    const u = enTemps(exId) ? 's' : 'reps';
    if (r.type === 'reps') return `Record : ${r.valeur} ${u} (avant ${r.ancien})`;
    if (r.type === 'endurance') return `Record : jamais autant de reps à cette charge (avant ${r.ancien})`;
    // En isolation, un « max estimé » n'a pas de sens : on dit seulement que c'est la meilleure série.
    if (r.type === 'unrm' && estIsolation(exo(exId))) return `Record : ta meilleure série, ${serieTexte(meilleure.charge, meilleure.reps)}`;
    return `Record, ${r.libelle.toLowerCase()} : ${valeurKg(r.type, r.valeur)} kg (avant ${valeurKg(r.type, r.ancien)})`;
  }
  const nomExo = (i: number) => exos.valeur.find((e) => e.id === i)?.nom ?? '—';

  /** Record le plus marquant de chaque exercice. */
  const recordDe = $derived.by(() => {
    // Une charge ou des reps vraiment faites parlent plus qu'un max estimé.
    const rang = (t: string) => (t === 'charge' ? 0 : t === 'reps' || t === 'endurance' ? 1 : t === 'unrm' ? 2 : 3);
    const m = new Map<number, NonNullable<typeof resume.valeur>['records'][number]>();
    for (const r of resume.valeur?.records ?? []) {
      // Un max estimé sur le seul lest n'a pas de sens.
      if (r.type === 'unrm' && /corps|Élastique/.test(exo(r.exerciceId)?.materiel ?? '')) continue;
      const deja = m.get(r.exerciceId);
      if (!deja || rang(r.type) < rang(deja.type)) m.set(r.exerciceId, r);
    }
    return m;
  });

  const series = live(() => () => db.series.where('seanceId').equals(id).toArray(), [] as Serie[]);
  const corpsDe = (exId: number) => corpsPour(exo(exId), resume.valeur?.poids ?? 0);
  /** Toutes les séries de travail : « 72,5 kg × 8, 8, 7 ». */
  const texteSeries = (exId: number) => {
    const l = series.valeur.filter((y) => y.exerciceId === exId && !y.echauffement).sort((a, b) => a.ordre - b.ordre);
    return l.length > 1 ? `${seriesTexte(l, kg, enTemps(exId))}. ` : '';
  };
  /** Meilleure série de travail de chaque exercice, dans l'ordre de la séance. */
  const meilleures = $derived.by(() => {
    const m = new Map<number, Serie>();
    const pleines = new Set(seriesPleines(series.valeur).map((y) => y.id));
    for (const x of seance.valeur?.exercices ?? []) {
      for (const y of series.valeur) {
        if (y.exerciceId !== x || !pleines.has(y.id)) continue;
        const b = m.get(x);
        const corps = corpsDe(x);
        if (!b || niveau(y, corps) > niveau(b, corps)) m.set(x, y);
      }
    }
    return m;
  });
  /** Série dessinée : un record d'abord, à la barre si possible, puis la plus lourde. */
  const vedette = $derived.by(() => {
    const materiel = (x: Serie) => exos.valeur.find((e) => e.id === x.exerciceId)?.materiel;
    const note = (x: Serie) => (recordDe.has(x.exerciceId) ? 1e6 : 0) + (poidsBarre(materiel(x)) !== undefined ? 1e4 : 0) + x.charge;
    const l = [...meilleures.values()].sort((a, b) => note(b) - note(a))[0];
    return l && { ...l, materiel: materiel(l) };
  });
  const duree = $derived(seance.valeur && dureeSeance(seance.valeur));

  // « Séance enregistrée ! » seulement juste après « Terminer » ; depuis
  // l'historique, le résumé est une simple fiche de la séance.
  const justeTerminee = $derived(ui.termineeId === id);
  const comparaison = $derived.by(() => {
    const l = (resume.valeur?.ecarts ?? []).map((e) => {
      const score = (s: { charge: number; reps: number }) => niveau(s, corpsDe(e.exerciceId));
      const etat: 'progres' | 'egal' | 'moins' | 'saute' | 'nouveau' = !e.maintenant
        ? 'saute'
        : !e.avant
          ? 'nouveau'
          : score(e.maintenant) > Math.max(score(e.avant), e.repere ? score(e.repere) : 0) + 1e-9
            ? 'progres'
            : score(e.maintenant) >= score(e.avant) - 1e-9
              ? 'egal'
              : 'moins';
      // Écarts de reps et de volume totaux (séries de travail).
      const a = e.totalAvant;
      const m = e.totalMaintenant;
      const totaux: string[] = [];
      if (a && m && etat !== 'saute' && etat !== 'nouveau') {
        const dr = m.reps - a.reps;
        if (dr !== 0) totaux.push(`${dr > 0 ? '+' : '−'}${Math.abs(dr)} rep${Math.abs(dr) > 1 ? 's' : ''}`);
        const dv = Math.round(m.volume - a.volume);
        if (dv !== 0 && (m.volume > 0 || a.volume > 0)) totaux.push(`${dv > 0 ? '+' : '−'}${nombre(Math.abs(dv), 0)} kg soulevés`);
      }
      return { ...e, etat, totaux: totaux.join(', '), hausse: !!a && !!m && m.volume + m.reps > a.volume + a.reps };
    });
    return new Map(l.map((x) => [x.exerciceId, x]));
  });
  const sautes = $derived([...comparaison.values()].filter((x) => x.etat === 'saute').map((x) => nomExo(x.exerciceId)));
  const nbProgres = $derived([...comparaison.values()].filter((x) => x.etat === 'progres').length);
  const nbSeancesFinies = live(() => () => db.seances.where('statut').equals('terminee').count(), 0);

  // Proposer de mettre à jour le modèle avec les seuls vrais changements
  // (remplacement, ajout, séries en plus, ordre), une case par changement.
  const changements = live(
    () => {
      void resume.valeur;
      void modele.valeur;
      // Seulement pour la dernière séance de ce modèle : une vieille séance ne doit pas le ramener en arrière.
      const s = seance.valeur;
      return async () => {
        if (!s || (await db.seances.where('date').aboveOrEqual(s.date).toArray()).some((x) => x.modeleId === s.modeleId && x.debut > s.debut)) return [];
        return changementsSeance(id);
      };
    },
    [] as Changement[],
  );
  let decoches = $state<number[]>([]);
  const retenus = $derived(changements.valeur.filter((_, i) => !decoches.includes(i)));

  function texteChangement(c: Changement): string {
    if (c.type === 'remplacement') return `${nomExo(c.ancien)} → ${nomExo(c.nouveau)}`;
    if (c.type === 'ajout') return `Ajouter ${nomExo(c.exerciceId)} (${c.series} série${c.series > 1 ? 's' : ''})`;
    if (c.type === 'series') return `${nomExo(c.exerciceId)} : ${c.avant} → ${c.apres} séries`;
    if (c.type === 'supersets') return c.supersets.length ? `Supersets : ${c.supersets.map((g) => g.map(nomExo).join(' + ')).join(', ')}` : 'Plus de superset';
    return `Nouvel ordre : ${c.ordre.map(nomExo).join(', ')}`;
  }

  async function majModele() {
    const avant = await mettreAJourModele(id, $state.snapshot(retenus) as Changement[]);
    decoches = [];
    if (!avant) return;
    toasts.afficher(`Modèle « ${modele.valeur?.nom ?? ''} » mis à jour`, {
      annuler: () => db.modeles.update(avant.modeleId, { items: avant.items, supersets: avant.supersets }),
    });
  }

  /** Séances faites depuis la dernière copie sortie du téléphone. */
  const nonCopiees = live(
    () => async () => {
      const depuis = ((await db.reglages.get('derniereSauvegarde'))?.valeur as number | undefined) ?? 0;
      return db.seances.where('statut').equals('terminee').filter((s) => enregistreeLe(s) > depuis).count();
    },
    0,
  );
  async function copier() {
    try {
      const message = await copierAilleurs();
      if (message) toasts.afficher(message);
    } catch (e) {
      signalerEchec(e, 'La copie n’a pas pu être faite. Essaie dans Plus, Sauvegarde.');
    }
  }

  function fermer() {
    if (justeTerminee) {
      ui.termineeId = null;
      aller('/');
    } else retour('/historique');
  }
</script>

<div class="page fiche">
  <header>
    <div class="haut">
      <button class="btn icone discret" aria-label="Retour" onclick={fermer}><Icone nom="retour" /></button>
      <span>{seance.valeur ? formatDateLongue(seance.valeur.date) : ''}</span>
    </div>
    <h1>{modele.valeur?.nom ?? 'Séance libre'}</h1>
    {#if justeTerminee || nbProgres > 0 || recordDe.size > 0}
      <p class="phrase">
        {justeTerminee ? (nbSeancesFinies.valeur === 1 ? 'Première séance enregistrée. ' : 'Séance enregistrée. ') : ''}{#if recordDe.size}<strong class="or">{recordDe.size} record{recordDe.size > 1 ? 's' : ''}</strong>{nbProgres ? ', ' : '.'}{/if}{#if nbProgres}<strong class="vert">{nbProgres} exercice{nbProgres > 1 ? 's' : ''} en progrès</strong>.{/if}
      </p>
    {/if}
  </header>

  {#if resume.valeur && seance.valeur}
    {const r = $derived(resume.valeur)}
    {#if vedette}
      <Charge charge={vedette.charge} reps={vedette.reps} materiel={vedette.materiel} entiere />
      <div class="legende">
        <strong>{recordDe.has(vedette.exerciceId) ? 'Record, ' : ''}{serieTexte(vedette.charge, vedette.reps, enTemps(vedette.exerciceId))}</strong>
        <span>{nomExo(vedette.exerciceId)}</span>
      </div>
    {/if}

    <div class="chiffres-cles">
      {#if duree !== undefined}<div><strong>{formatDuree(duree)}</strong><span>durée</span></div>{/if}
      <div><strong>{r.nbSeries}</strong><span>série{r.nbSeries > 1 ? 's' : ''}{r.nbDegressives ? `, ${r.nbDegressives} dégr.` : r.nbEchauffements ? `, ${r.nbEchauffements} échauff.` : ''}</span></div>
      {#if r.volume > 0}<div><strong>{nombre(r.volume, 0)}</strong><span>kg soulevés</span></div>{/if}
    </div>
    {#if r.precedente && r.volume > 0}<p class="gris total">La dernière fois : {nombre(r.precedente.volume, 0)} kg soulevés.</p>{/if}

    {#if meilleures.size}
      <section>
        <h2>{r.precedente ? `Par rapport au ${formatDateCourte(r.precedente.date)}` : 'Meilleures séries'}</h2>
        <ul class="exos">
          {#each meilleures as [exId, s] (exId)}
            {const c = $derived(comparaison.get(exId))}
            {const rec = $derived(recordDe.get(exId))}
            <li>
              <div class="rang">
                <span>{nomExo(exId)}</span>
                <strong class={{ vert: c?.etat === 'progres' }}>{serieTexte(s.charge, s.reps, enTemps(exId))}{#if c?.etat === 'progres'}<span aria-label="En progrès">&nbsp;↑</span>{/if}</strong>
              </div>
              {#if r.precedente}
                <div class="detail">{texteSeries(exId)}{c?.avant ? `Avant${c.avantLe ? ` (${formatDateCourte(c.avantLe)})` : ''} ${serieTexte(c.avant.charge, c.avant.reps, enTemps(exId))}` : 'Nouveau dans cette séance'}{c?.totaux ? `. ${c.totaux}` : ''}</div>
              {:else if texteSeries(exId)}
                <div class="detail">{texteSeries(exId)}</div>
              {/if}
              {#if rec}
                <div class="or">{texteRecord(rec, exId, s)}</div>
              {/if}
            </li>
          {/each}
        </ul>
        {#if sautes.length}<p class="gris">Pas fait cette fois : {sautes.join(', ')}.</p>{/if}
      </section>
    {/if}

    {#if changements.valeur.length > 0 && modele.valeur}
      <section class="maj">
        <h2>Mettre à jour « {modele.valeur.nom} » ?</h2>
        <ul class="liste">
          {#each changements.valeur as c, i (i)}
            <li>
              <label class="case">
                <input
                  type="checkbox"
                  checked={!decoches.includes(i)}
                  onchange={(ev) => (decoches = ev.currentTarget.checked ? decoches.filter((x) => x !== i) : [...decoches, i])}
                />
                <span>{texteChangement(c)}</span>
              </label>
            </li>
          {/each}
        </ul>
        <button class="btn bloc" disabled={retenus.length === 0} onclick={majModele}>Mettre à jour le modèle</button>
      </section>
    {/if}

    <div class="pile">
      {#if justeTerminee}
        <button class="btn bloc grand primaire" onclick={fermer}>Retour à l’accueil</button>
      {/if}
      {#if justeTerminee && nonCopiees.valeur >= 3}
        <button class="btn bloc" onclick={copier}>Copier mes données</button>
        <p class="gris">{nonCopiees.valeur} séances ne sont encore que sur ce téléphone.</p>
      {/if}
      <button class="btn bloc" onclick={() => aller(`/seance/${id}`)}>Corriger la séance</button>
    </div>
  {:else if resume.pret}
    <p class="vide">Séance introuvable.</p>
  {/if}
</div>

<style>
  .fiche {
    font-family: var(--police-titre);
    font-size: 1.35rem;
    line-height: 1.25;
  }
  .haut {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: -12px;
  }
  h1 {
    font-size: 4.4rem;
    font-weight: 800;
    line-height: 1;
    overflow-wrap: anywhere;
  }
  h2 {
    margin-bottom: 6px;
  }
  header {
    margin-bottom: 12px;
  }
  .phrase {
    margin: 4px 0 0;
  }
  .grand {
    font-size: 1.7rem;
  }
  .legende {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    padding-top: 8px;
  }
  .legende strong {
    flex: none;
  }
  .legende span {
    text-align: right;
    color: var(--gris);
  }
  .chiffres-cles {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 16px;
  }
  .chiffres-cles strong,
  .chiffres-cles span {
    display: block;
    white-space: nowrap;
  }
  .chiffres-cles strong {
    font-size: 3rem;
    font-weight: 800;
    line-height: 1;
  }
  .chiffres-cles span {
    color: var(--gris);
  }
  .total {
    margin: 6px 0 0;
  }
  section {
    margin: 24px 0;
  }
  .exos {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .exos li {
    padding: 8px 0;
    border-top: 1px solid var(--bord);
  }
  .rang {
    display: flex;
    justify-content: space-between;
    gap: 16px;
  }
  .rang strong {
    flex: none;
  }
  .detail {
    color: var(--gris);
  }
  .or {
    color: var(--or);
  }
  .vert {
    color: var(--hausse);
  }
  .case {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    cursor: pointer;
  }
  .case input {
    width: 24px;
    height: 24px;
    flex: none;
    accent-color: var(--accent);
  }
  .maj .liste {
    margin: 4px 0 8px;
  }
</style>
