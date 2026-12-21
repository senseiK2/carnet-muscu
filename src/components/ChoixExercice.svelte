<script lang="ts">
  import { untrack } from 'svelte';
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { rechercher } from '../lib/recherche';
  import { MATERIELS, MUSCLES, type Exercice, type Materiel, type Muscle } from '../lib/types';
  import Vignette from './Vignette.svelte';
  import Icone from './Icone.svelte';

  let {
    titre = 'Choisir un exercice',
    exclus = [],
    muscleInitial = '',
    sousTitre = '',
    onchoisir,
    onfermer,
  }: {
    titre?: string;
    exclus?: number[];
    /** Filtre muscle pré-sélectionné (ex. remplacer un exercice par un autre du même muscle). */
    muscleInitial?: Muscle | '';
    sousTitre?: string;
    onchoisir: (id: number) => void;
    onfermer: () => void;
  } = $props();

  const tous = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  // Exercices faits récemment (les 10 derniers distincts) : proposés en premier.
  const recents = live(
    () => async () => {
      const ids: number[] = [];
      const l = await db.series.toArray();
      for (const s of l.sort((a, b) => b.faiteA - a.faiteA)) {
        if (!ids.includes(s.exerciceId)) ids.push(s.exerciceId);
        if (ids.length >= 10) break;
      }
      return ids;
    },
    [] as number[],
  );
  let requete = $state('');
  let muscle = $state<Muscle | ''>(untrack(() => muscleInitial));
  let materiel = $state<Materiel | ''>('');

  // Filtre muscle : seulement les exercices où il est PRINCIPAL ; ceux où il n'est
  // que secondaire sont proposés à part, en fin de liste.
  function filtrer(principal: boolean) {
    let l = tous.valeur.filter((e) => !e.masque);
    if (muscle) {
      const m = muscle as Muscle;
      l = l.filter((e) => (principal ? e.musclesPrincipaux.includes(m) : !e.musclesPrincipaux.includes(m) && e.musclesSecondaires.includes(m)));
    } else if (!principal) return [];
    if (materiel) l = l.filter((e) => e.materiel === materiel);
    const rang = new Map(recents.valeur.map((id, i) => [id, i]));
    l = [...l].sort((a, b) => (rang.get(a.id!) ?? 99) - (rang.get(b.id!) ?? 99) || a.nom.localeCompare(b.nom, 'fr'));
    // Les muscles principaux comptent aussi dans la recherche (« pec » trouve les pectoraux).
    return rechercher(l, requete, (e) => `${e.nom} ${e.musclesPrincipaux.join(' ')}`);
  }
  const resultats = $derived(filtrer(true));
  const secondaires = $derived(filtrer(false));
  let voirSecondaires = $state(false);

  async function creer() {
    const nom = requete.trim();
    if (!nom) return;
    const id = (await db.exercices.add({
      nom: nom[0].toUpperCase() + nom.slice(1),
      musclesPrincipaux: muscle ? [muscle] : [],
      musclesSecondaires: [],
      materiel: materiel || 'Autre',
      reposSec: 90,
      perso: true,
      masque: false,
    })) as number;
    onchoisir(id);
  }

  function clavier(e: KeyboardEvent) {
    if (e.key === 'Escape') onfermer();
  }
</script>

<svelte:window onkeydown={clavier} />

<div class="fond" role="dialog" aria-modal="true" aria-label={titre}>
  <div class="tete">
    <div class="ligne">
      <div class="flex1">
        <h2>{titre}</h2>
        {#if sousTitre}<div class="petit gris">{sousTitre}</div>{/if}
      </div>
      <button class="btn icone" aria-label="Fermer" onclick={onfermer}><Icone nom="fermer" /></button>
    </div>
    <div class="recherche">
      <Icone nom="recherche" taille={20} />
      <input type="search" placeholder="Rechercher (ex. « dev couche »)" bind:value={requete} autocomplete="off" enterkeyhint="search" />
    </div>
    <div class="puces">
      <button class={['puce', { actif: muscle === '' }]} onclick={() => ((muscle = ''), (voirSecondaires = false))}>Tous</button>
      {#each MUSCLES as m (m)}
        <button class={['puce', { actif: muscle === m }]} onclick={() => ((muscle = muscle === m ? '' : m), (voirSecondaires = false))}>{m}</button>
      {/each}
    </div>
    <select bind:value={materiel} aria-label="Matériel">
      <option value="">Tout le matériel</option>
      {#each MATERIELS as m (m)}<option value={m}>{m}</option>{/each}
    </select>
  </div>

  <ul class="liste resultats">
    {#each resultats as e (e.id)}
      {const deja = $derived(exclus.includes(e.id!))}
      <li>
        <button class="element" disabled={deja} onclick={() => onchoisir(e.id!)}>
          <Vignette exercice={e} />
          <span class="flex1">
            <span class="gras">{e.nom}</span>
            <span class="petit gris" style="display:block">
              {#if !requete && recents.valeur.includes(e.id!)}<span class="recent">Récent</span> · {/if}{e.musclesPrincipaux.join(', ') || '—'} · {e.materiel}{deja ? ' · déjà dans la liste' : ''}
            </span>
          </span>
        </button>
      </li>
    {/each}
    {#if muscle && secondaires.length}
      {#if voirSecondaires}
        <li class="petit gris intertitre">Sollicitent aussi les {muscle.toLowerCase()} (muscle secondaire) :</li>
        {#each secondaires as e (e.id)}
          {const deja = $derived(exclus.includes(e.id!))}
          <li>
            <button class="element" disabled={deja} onclick={() => onchoisir(e.id!)}>
              <Vignette exercice={e} />
              <span class="flex1">
                <span class="gras">{e.nom}</span>
                <span class="petit gris" style="display:block">{e.musclesPrincipaux.join(', ') || '—'} · {e.materiel}{deja ? ' · déjà dans la liste' : ''}</span>
              </span>
            </button>
          </li>
        {/each}
      {:else}
        <li>
          <button class="btn bloc discret" onclick={() => (voirSecondaires = true)}>
            + {secondaires.length} exercice{secondaires.length > 1 ? 's' : ''} qui sollicite{secondaires.length > 1 ? 'nt' : ''} aussi les {muscle.toLowerCase()}
          </button>
        </li>
      {/if}
    {/if}
    {#if requete.trim() && resultats.length === 0}
      <li class="vide">Aucun exercice trouvé pour « {requete.trim()} ».</li>
    {/if}
    {#if requete.trim()}
      <li>
        <button class="element" onclick={creer}>
          <span class="vignette plus"><Icone nom="plus" /></span>
          <span class="flex1">
            <span class="gras">Créer « {requete.trim()} »</span>
            <span class="petit gris" style="display:block">Exercice perso{muscle ? ` · ${muscle}` : ''}{materiel ? ` · ${materiel}` : ''} — modifiable ensuite</span>
          </span>
        </button>
      </li>
    {/if}
    {#if resultats.length === 0 && !requete.trim()}
      <li class="vide">Aucun exercice pour ces filtres.</li>
    {/if}
  </ul>
</div>

<style>
  .fond {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: var(--fond);
    display: flex;
    flex-direction: column;
    padding: var(--haut) var(--droite) 0 var(--gauche);
  }
  .tete {
    padding: 10px 12px 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-bottom: 1px solid var(--bord);
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
  }
  .recherche {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-left: 12px;
    border-radius: 12px;
    background: var(--fond-2);
    border: 1px solid var(--bord);
    color: var(--gris);
  }
  .recherche input {
    border: 0;
    background: transparent;
    color: var(--texte);
    padding-left: 0;
  }
  .recherche input:focus {
    outline: none;
  }
  .resultats {
    flex: 1;
    overflow-y: auto;
    padding: 0 12px calc(var(--bas) + 24px);
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
    -webkit-overflow-scrolling: touch;
  }
  .element:disabled {
    opacity: 0.45;
  }
  .intertitre {
    padding: 14px 0 4px;
  }
  .recent {
    color: var(--bleu);
    font-weight: 700;
  }
  .plus {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--accent);
  }
</style>
