<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { seriesPleines, volume } from '../lib/calculs';
  import { dureeSeance, formatDateLongue, formatDuree } from '../lib/dates';
  import { nombre } from '../lib/format';
  import { tick } from 'svelte';
  import { aller, garder, retrouverPosition } from '../lib/router.svelte';
  import { supprimerSeance, restaurerSeance } from '../lib/seance';
  import { toasts } from '../lib/toast.svelte';
  import { normaliser } from '../lib/recherche';
  import Craie from '../components/Craie.svelte';
  import Icone from '../components/Icone.svelte';
  import LigneBalayable from '../components/LigneBalayable.svelte';
  import Suite from '../components/Suite.svelte';

  const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

  const PAS = 40;

  const donnees = live(
    () => async () => {
      const [seances, series, modeles, cardio, exos] = await Promise.all([
        db.seances.toArray(),
        db.series.toArray(),
        db.modeles.toArray(),
        db.cardio.toArray(),
        db.exercices.toArray(),
      ]);
      const parId = new Map(exos.map((e) => [e.id!, e]));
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
          const n = seriesPleines(ss).length;
          const kilos = volume(ss, parId);
          const duree = dureeSeance(s);
          return {
            seance: s,
            nom: s.modeleId !== undefined ? (noms.get(s.modeleId) ?? 'Modèle supprimé') : 'Séance libre',
            details: [
              duree === undefined ? '' : formatDuree(duree),
              `${n} série${n > 1 ? 's' : ''}`,
              kilos > 0 ? `${nombre(kilos, 0)} kg` : '',
              cardioParSeance.get(s.id!) ? 'cardio' : '',
            ]
              .filter(Boolean)
              .join(', '),
            // Texte de recherche : modèle, exercices faits et date (« 3 septembre 2026 », « septembre »).
            texte: normaliser(
              [
                s.modeleId !== undefined ? (noms.get(s.modeleId) ?? '') : 'Séance libre',
                ...new Set(ss.map((x) => parId.get(x.exerciceId)?.nom ?? '')),
                formatDateLongue(s.date),
                `${Number(s.date.slice(8, 10))} ${MOIS[Number(s.date.slice(5, 7)) - 1]} ${s.date.slice(0, 4)}`,
              ].join(' '),
            ),
          };
        });
    },
    [] as {
      seance: import('../lib/types').Seance;
      nom: string;
      details: string;
      texte: string;
    }[],
  );

  // Revenir d'une séance : la recherche, le filtre et la place dans la liste sont retrouvés.
  const garde = garder('historique', { requete: '', filtre: '', mois: '', limite: PAS });
  let requete = $state(garde.requete);
  let filtre = $state(garde.filtre);
  /** Mois choisi (AAAA-MM) ou '' pour tous. */
  let mois = $state(garde.mois);
  const listeMois = $derived([...new Set(donnees.valeur.map((d) => d.seance.date.slice(0, 7)))]);
  const nomMois = (m: string) => `${MOIS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
  const noms = $derived([...new Set(donnees.valeur.map((d) => d.nom))]);
  const filtrees = $derived.by(() => {
    const mots = normaliser(requete).split(/\s+/).filter(Boolean);
    return donnees.valeur.filter(
      (d) => (!filtre || d.nom === filtre) && (!mois || d.seance.date.startsWith(mois)) && mots.every((m) => d.texte.includes(m)),
    );
  });

  /** Séances affichées : la suite arrive quand on approche du bas. */
  let limite = $state(garde.limite);
  let premier = true;
  $effect(() => {
    void [requete, filtre, mois];
    if (!premier) limite = PAS;
    premier = false;
  });
  $effect(() => void Object.assign(garde, { requete, filtre, mois, limite }));
  $effect(() => {
    if (donnees.pret) void tick().then(retrouverPosition);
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
  const visibles = $derived.by(() => {
    let reste = limite;
    const l: { titre: string; nb: number; elements: typeof donnees.valeur }[] = [];
    for (const g of groupes) {
      if (reste <= 0) break;
      l.push({ titre: g.titre, nb: g.elements.length, elements: g.elements.slice(0, reste) });
      reste -= g.elements.length;
    }
    return l;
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
    <div class="recherche">
      <input type="search" placeholder="Rechercher" aria-label="Rechercher un modèle, un exercice ou une date" bind:value={requete} enterkeyhint="search" />
      {#if listeMois.length > 1}
        <select bind:value={mois} aria-label="Mois">
          <option value="">Tous les mois</option>
          {#each listeMois as m (m)}<option value={m}>{nomMois(m)}</option>{/each}
        </select>
      {/if}
    </div>
    {#if noms.length > 1}
      <div class="puces filtres">
        <button class={['puce', { actif: filtre === '' }]} onclick={() => (filtre = '')}>Toutes</button>
        {#each noms as n (n)}
          <button class={['puce', { actif: filtre === n }]} onclick={() => (filtre = filtre === n ? '' : n)}>{n}</button>
        {/each}
      </div>
    {/if}
  {/if}

  {#each visibles as g (g.titre)}
    <h2 class="mois">{g.titre} <span class="nb"><span class="cache">{g.nb} séance{g.nb > 1 ? 's' : ''}</span><Craie nombre={g.nb} /></span></h2>
    <ul class="liste">
      {#each g.elements as d (d.seance.id)}
        <li>
          <LigneBalayable onsupprimer={() => supprimer(d.seance.id!)}>
            <a class="element" href={d.seance.statut === 'en_cours' ? `#/seance/${d.seance.id}` : `#/resume/${d.seance.id}`}>
              <span class="quand"><strong>{Number(d.seance.date.slice(8, 10))}</strong>{formatDateLongue(d.seance.date).slice(0, 4)}</span>
              <span class="flex1">
                <span class="nom">{d.nom}</span>
                <span class="gris">{#if d.seance.statut === 'en_cours'}<strong class="encours">En cours</strong>{', '}{/if}{d.details}</span>
              </span>
            </a>
          </LigneBalayable>
        </li>
      {/each}
    </ul>
  {:else}
    {#if donnees.valeur.length}
      <p class="vide">Aucune séance ne correspond.</p>
    {:else if donnees.pret}
      <p class="vide">Aucune séance pour l’instant. Lance « Push A » depuis l’accueil !</p>
    {/if}
  {/each}
  {#if limite < filtrees.length}
    {#key limite}<Suite suite={() => (limite += PAS)} />{/key}
  {:else if filtrees.length}
    <p class="petit gris astuce">Balaie une séance vers la gauche pour la supprimer.</p>
  {/if}
</div>

<style>
  .filtres {
    margin-top: 8px;
  }
  .recherche {
    display: flex;
    gap: 8px;
  }
  .recherche input {
    flex: 1.4;
    min-width: 0;
  }
  .recherche select {
    flex: 1;
    min-width: 0;
  }
  .mois {
    position: sticky;
    top: var(--haut);
    z-index: 5;
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-top: 16px;
    padding: 6px 0;
    background: var(--fond);
    border-bottom: 1px solid var(--bord);
  }
  .nb {
    font-size: 1.2rem;
    font-weight: 500;
    color: var(--gris);
  }
  .quand {
    flex: none;
    width: 44px;
    color: var(--gris);
    font-size: 1.1rem;
    line-height: 1;
  }
  .quand strong {
    display: block;
    color: var(--texte);
    font-size: 2.3rem;
    font-weight: 800;
    line-height: 0.95;
  }
  .nom {
    display: block;
    font-size: 1.6rem;
    font-weight: 700;
    line-height: 1.1;
  }
  .astuce {
    margin-top: 12px;
  }
  .encours {
    color: var(--accent);
  }
</style>
