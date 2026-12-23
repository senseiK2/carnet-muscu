<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { tick } from 'svelte';
  import { aller, garder, retrouverPosition } from '../lib/router.svelte';
  import { rechercher } from '../lib/recherche';
  import { MATERIELS, MUSCLES, type Exercice, type Materiel, type Muscle } from '../lib/types';
  import Icone from '../components/Icone.svelte';
  import Vignette from '../components/Vignette.svelte';

  const tous = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  const garde = garder('exercices', { requete: '', muscle: '' as Muscle | '', materiel: '' as Materiel | '' });
  let requete = $state(garde.requete);
  let muscle = $state(garde.muscle);
  let materiel = $state(garde.materiel);
  $effect(() => void Object.assign(garde, { requete, muscle, materiel }));
  $effect(() => {
    if (tous.pret) void tick().then(retrouverPosition);
  });
  let masques = $state(false);

  // Filtre muscle : seulement les exercices où il est PRINCIPAL. Ceux où il n'est
  // que secondaire (ex. développé couché pour les triceps) sont proposés à part.
  function filtrer(principal: boolean) {
    let l = tous.valeur.filter((e) => e.masque === masques);
    if (muscle) {
      const m = muscle as Muscle;
      l = l.filter((e) => (principal ? e.musclesPrincipaux.includes(m) : !e.musclesPrincipaux.includes(m) && e.musclesSecondaires.includes(m)));
    } else if (!principal) return [];
    if (materiel) l = l.filter((e) => e.materiel === materiel);
    l = [...l].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    return rechercher(l, requete, (e) => `${e.nom} ${e.musclesPrincipaux.join(' ')} ${(e.source ?? '').replace(/[_-]+/g, ' ')}`);
  }
  const liste = $derived(filtrer(true));
  const secondaires = $derived(filtrer(false));
  let voirSecondaires = $state(false);
  const nbMasques = $derived(tous.valeur.filter((e) => e.masque).length);
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => aller('/plus')}><Icone nom="retour" /></button>
    <h1>Exercices</h1>
    <a class="btn" href="#/exercice/nouveau"><Icone nom="plus" taille={20} /> Créer</a>
  </header>

  <div class="pile filtres">
    <input type="search" placeholder="Rechercher (ex. « dev couche »)" aria-label="Rechercher un exercice" bind:value={requete} />
    <div class="puces">
      <button class={['puce', { actif: muscle === '' }]} onclick={() => ((muscle = ''), (voirSecondaires = false))}>Tous</button>
      {#each MUSCLES as m (m)}
        <button class={['puce', { actif: muscle === m }]} onclick={() => ((muscle = muscle === m ? '' : m), (voirSecondaires = false))}>{m}</button>
      {/each}
    </div>
    <div class="ligne">
      <select class="flex1" bind:value={materiel} aria-label="Matériel">
        <option value="">Tout le matériel</option>
        {#each MATERIELS as m (m)}<option value={m}>{m}</option>{/each}
      </select>
      {#if nbMasques > 0 || masques}
        <button class={['btn', { actif: masques }]} onclick={() => (masques = !masques)}>Masqués ({nbMasques})</button>
      {/if}
    </div>
  </div>

  <p class="petit gris">{liste.length} exercice{liste.length > 1 ? 's' : ''}</p>
  <ul class="liste">
    {#each liste as e (e.id)}
      <li>
        <a class="element" href={`#/exercice/${e.id}`}>
          <Vignette exercice={e} />
          <span class="flex1">
            <span class="gras">{e.nom}</span>
            <span class="petit gris" style="display:block">{e.musclesPrincipaux.join(', ') || '—'}, {e.materiel}{e.perso ? ', perso' : ''}</span>
          </span>
        </a>
      </li>
    {:else}
      <li class="vide">Aucun exercice.</li>
    {/each}
  </ul>
  {#if muscle && secondaires.length}
    {#if voirSecondaires}
      <p class="petit gris secondaire">Sollicitent aussi les {muscle.toLowerCase()} (muscle secondaire) :</p>
      <ul class="liste">
        {#each secondaires as e (e.id)}
          <li>
            <a class="element" href={`#/exercice/${e.id}`}>
              <Vignette exercice={e} />
              <span class="flex1">
                <span class="gras">{e.nom}</span>
                <span class="petit gris" style="display:block">{e.musclesPrincipaux.join(', ') || '—'}, {e.materiel}</span>
              </span>
            </a>
          </li>
        {/each}
      </ul>
    {:else}
      <button class="btn bloc discret secondaire" onclick={() => (voirSecondaires = true)}>
        + {secondaires.length} exercice{secondaires.length > 1 ? 's' : ''} qui sollicite{secondaires.length > 1 ? 'nt' : ''} aussi les {muscle.toLowerCase()}
      </button>
    {/if}
  {/if}
</div>

<style>
  .filtres {
    margin-bottom: 8px;
  }
  .secondaire {
    margin-top: 12px;
  }
</style>
