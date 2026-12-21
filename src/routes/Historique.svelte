<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { volume, seriesTravail } from '../lib/calculs';
  import { formatDateLongue, formatDuree } from '../lib/dates';
  import { nombre } from '../lib/format';
  import { aller } from '../lib/router.svelte';
  import { supprimerSeance, restaurerSeance } from '../lib/seance';
  import { toasts } from '../lib/toast.svelte';
  import Icone from '../components/Icone.svelte';

  const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

  const donnees = live(
    () => async () => {
      const [seances, series, modeles, cardio] = await Promise.all([
        db.seances.orderBy('date').reverse().toArray(),
        db.series.toArray(),
        db.modeles.toArray(),
        db.cardio.toArray(),
      ]);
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
    }[],
  );

  const groupes = $derived.by(() => {
    const g: { titre: string; elements: typeof donnees.valeur }[] = [];
    for (const d of donnees.valeur) {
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

  {#each groupes as g (g.titre)}
    <h2 class="mois">{g.titre}</h2>
    <ul class="liste carte">
      {#each g.elements as d (d.seance.id)}
        <li class="ligne">
          <a class="element flex1" href={`#/seance/${d.seance.id}`}>
            <span class="flex1">
              <span class="gras">{d.nom}</span>
              {#if d.seance.statut === 'en_cours'}<span class="encours">en cours</span>{/if}
              <span class="petit gris" style="display:block">
                {formatDateLongue(d.seance.date)}{d.seance.fin ? ` · ${formatDuree(d.seance.fin - d.seance.debut)}` : ''}
              </span>
              <span class="petit gris" style="display:block">
                {d.nbExos} exo{d.nbExos > 1 ? 's' : ''} · {d.nbSeries} série{d.nbSeries > 1 ? 's' : ''} · {nombre(d.volume, 0)} kg{d.cardio ? ' · cardio' : ''}
              </span>
            </span>
            <Icone nom="crayon" taille={18} />
          </a>
          <button class="btn icone discret danger" aria-label="Supprimer la séance" onclick={() => supprimer(d.seance.id!)}><Icone nom="poubelle" taille={20} /></button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="vide">Aucune séance pour l’instant. Lancez « Push A » depuis l’accueil !</p>
  {/each}
</div>

<style>
  .mois {
    margin: 16px 0 6px;
    font-size: 0.95rem;
    color: var(--texte-2);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .liste.carte {
    padding: 0 6px 0 10px;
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
