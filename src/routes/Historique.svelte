<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { volume, seriesTravail } from '../lib/calculs';
  import { formatDateLongue, formatDuree } from '../lib/dates';
  import { nombre } from '../lib/format';
  import { aller } from '../lib/router.svelte';
  import { supprimerSeance, restaurerSeance } from '../lib/seance';
  import { toasts } from '../lib/toast.svelte';
  import { normaliser } from '../lib/recherche';
  import Icone from '../components/Icone.svelte';
  import LigneBalayable from '../components/LigneBalayable.svelte';

  const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

  const donnees = live(
    () => async () => {
      const [seances, series, modeles, cardio, exos] = await Promise.all([
        db.seances.orderBy('date').reverse().toArray(),
        db.series.toArray(),
        db.modeles.toArray(),
        db.cardio.toArray(),
        db.exercices.toArray(),
      ]);
      const nomsExos = new Map(exos.map((e) => [e.id!, e.nom]));
      const parSeance = new Map<number, typeof series>();
      for (const s of series) {
        const l = parSeance.get(s.seanceId) ?? [];
        l.push(s);
        parSeance.set(s.seanceId, l);
      }
      const noms = new Map(modeles.map((m) => [m.id!, m.nom]));
      const cardioParSeance = new Map<number, number>();
      for (const c of cardio) if (c.seanceId !== undefined) cardioParSeance.set(c.seanceId, (cardioParSeance.get(c.seanceId) ?? 0) + 1);
      return seances
        .sort((a, b) => (a.date === b.date ? b.debut - a.debut : a.date < b.date ? 1 : -1))
        .map((s) => {
          const ss = parSeance.get(s.id!) ?? [];
          return {
            seance: s,
            nom: s.modeleId !== undefined ? (noms.get(s.modeleId) ?? 'Modèle supprimé') : 'Séance libre',
            nbSeries: seriesTravail(ss).length,
            nbExos: new Set(ss.map((x) => x.exerciceId)).size,
            volume: volume(ss),
            cardio: cardioParSeance.get(s.id!) ?? 0,
            // Texte de recherche : nom du modèle et des exercices faits.
            texte: normaliser(
              [s.modeleId !== undefined ? (noms.get(s.modeleId) ?? '') : 'Séance libre', ...new Set(ss.map((x) => nomsExos.get(x.exerciceId) ?? ''))].join(' '),
            ),
          };
        });
    },
    [] as {
      seance: import('../lib/types').Seance;
      nom: string;
      nbSeries: number;
      nbExos: number;
      volume: number;
      cardio: number;
      texte: string;
    }[],
  );

  let requete = $state('');
  let filtre = $state('');
  const noms = $derived([...new Set(donnees.valeur.map((d) => d.nom))]);
  const filtrees = $derived.by(() => {
    const mots = normaliser(requete).split(/\s+/).filter(Boolean);
    return donnees.valeur.filter((d) => (!filtre || d.nom === filtre) && mots.every((m) => d.texte.includes(m)));
  });

  const groupes = $derived.by(() => {
    const g: { titre: string; elements: typeof donnees.valeur }[] = [];
    for (const d of filtrees) {
      const titre = `${MOIS[Number(d.seance.date.slice(5, 7)) - 1]} ${d.seance.date.slice(0, 4)}`;
      if (g.at(-1)?.titre !== titre) g.push({ titre, elements: [] });
      g.at(-1)!.elements.push(d);
    }
    return g;
  });

  async function supprimer(id: number) {
    const inst = await supprimerSeance(id);
    if (inst) toasts.afficher('Séance supprimée', { annuler: () => restaurerSeance(inst) });
  }
</script>

<div class="page">
  <header class="entete">
    <h1>Historique</h1>
    <button class="btn" onclick={() => aller('/')}><Icone nom="plus" taille={20} /> Séance</button>
  </header>

  {#if donnees.valeur.length > 3}
    <input type="search" placeholder="Rechercher (modèle ou exercice)" bind:value={requete} enterkeyhint="search" />
    {#if noms.length > 1}
      <div class="puces filtres">
        <button class={['puce', { actif: filtre === '' }]} onclick={() => (filtre = '')}>Toutes</button>
        {#each noms as n (n)}
          <button class={['puce', { actif: filtre === n }]} onclick={() => (filtre = filtre === n ? '' : n)}>{n}</button>
        {/each}
      </div>
    {/if}
  {/if}

  {#each groupes as g (g.titre)}
    <h2 class="mois">{g.titre} <span class="nb">· {g.elements.length} séance{g.elements.length > 1 ? 's' : ''}</span></h2>
    <ul class="liste carte">
      {#each g.elements as d (d.seance.id)}
        <li>
          <LigneBalayable onsupprimer={() => supprimer(d.seance.id!)}>
            <a class="element" href={`#/seance/${d.seance.id}`}>
              <span class="flex1">
                <span class="gras">{d.nom}</span>
                {#if d.seance.statut === 'en_cours'}<span class="encours">en cours</span>{/if}
                <span class="petit gris" style="display:block">
                  {formatDateLongue(d.seance.date)}{d.seance.fin ? ` · ${formatDuree(d.seance.fin - d.seance.debut)}` : ''}
                </span>
                <span class="petit gris" style="display:block">
                  {d.nbExos} exo{d.nbExos > 1 ? 's' : ''} · {d.nbSeries} série{d.nbSeries > 1 ? 's' : ''} · {nombre(d.volume, 0)} kg soulevés{d.cardio ? ' · cardio' : ''}
                </span>
              </span>
              <span class="chevron" aria-hidden="true">›</span>
            </a>
          </LigneBalayable>
        </li>
      {/each}
    </ul>
  {:else}
    {#if donnees.valeur.length}
      <p class="vide">Aucune séance ne correspond.</p>
    {:else}
      <p class="vide">Aucune séance pour l’instant. Lancez « Push A » depuis l’accueil !</p>
    {/if}
  {/each}
  {#if filtrees.length}
    <p class="petit gris astuce">Astuce : balayez une séance vers la gauche pour la supprimer (« Annuler » possible).</p>
  {/if}
</div>

<style>
  .filtres {
    margin-top: 8px;
  }
  .mois {
    position: sticky;
    top: var(--haut);
    z-index: 5;
    margin: 10px 0 0;
    padding: 8px 0 6px;
    background: var(--fond);
    font-size: 0.95rem;
    color: var(--texte-2);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .nb {
    text-transform: none;
    letter-spacing: 0;
    font-weight: 500;
    color: var(--gris);
  }
  .liste.carte {
    padding: 0;
    overflow: hidden;
  }
  .liste.carte .element {
    padding-left: 12px;
    padding-right: 12px;
  }
  .chevron {
    font-size: 1.6rem;
    color: var(--gris);
  }
  .astuce {
    margin-top: 12px;
  }
  .encours {
    margin-left: 6px;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--accent-texte);
    background: var(--accent);
    border-radius: 6px;
    padding: 1px 6px;
  }
</style>
