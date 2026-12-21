<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { aller } from '../lib/router.svelte';
  import { rechercher } from '../lib/recherche';
  import { MATERIELS, MUSCLES, type Exercice, type Materiel, type Muscle } from '../lib/types';
  import Icone from '../components/Icone.svelte';
  import Vignette from '../components/Vignette.svelte';

  const tous = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  let requete = $state('');
  let muscle = $state<Muscle | ''>('');
  let materiel = $state<Materiel | ''>('');
  let masques = $state(false);

  const liste = $derived.by(() => {
    let l = tous.valeur.filter((e) => e.masque === masques);
    if (muscle) l = l.filter((e) => e.musclesPrincipaux.includes(muscle as Muscle) || e.musclesSecondaires.includes(muscle as Muscle));
    if (materiel) l = l.filter((e) => e.materiel === materiel);
    l = [...l].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    return rechercher(l, requete, (e) => `${e.nom} ${e.musclesPrincipaux.join(' ')}`);
  });
  const nbMasques = $derived(tous.valeur.filter((e) => e.masque).length);
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => aller('/plus')}><Icone nom="retour" /></button>
    <h1>Exercices</h1>
    <a class="btn primaire" href="#/exercice/nouveau"><Icone nom="plus" taille={20} /> Créer</a>
  </header>

  <div class="pile filtres">
    <input type="search" placeholder="Rechercher (ex. « dev couche »)" bind:value={requete} />
    <div class="puces">
      <button class={['puce', { actif: muscle === '' }]} onclick={() => (muscle = '')}>Tous</button>
      {#each MUSCLES as m (m)}
        <button class={['puce', { actif: muscle === m }]} onclick={() => (muscle = muscle === m ? '' : m)}>{m}</button>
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
  <ul class="liste carte">
    {#each liste as e (e.id)}
      <li>
        <a class="element" href={`#/exercice/${e.id}`}>
          <Vignette exercice={e} />
          <span class="flex1">
            <span class="gras">{e.nom}</span>
            <span class="petit gris" style="display:block">{e.musclesPrincipaux.join(', ') || '—'} · {e.materiel}{e.perso ? ' · perso' : ''}</span>
          </span>
        </a>
      </li>
    {:else}
      <li class="vide">Aucun exercice.</li>
    {/each}
  </ul>
</div>

<style>
  .filtres {
    margin-bottom: 8px;
  }
  .liste.carte {
    padding: 0 10px;
  }
</style>
