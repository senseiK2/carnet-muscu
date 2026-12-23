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
    dejaPris = [],
    muscleInitial = '',
    sousTitre = '',
    multiple = false,
    onchoisir,
    onvalider,
    onfermer,
  }: {
    titre?: string;
    exclus?: number[];
    /** Remplaçants déjà choisis d'autres fois : en tête de liste. */
    dejaPris?: number[];
    /** Filtre muscle pré-sélectionné (ex. remplacer un exercice par un autre du même muscle). */
    muscleInitial?: Muscle | '';
    sousTitre?: string;
    /** Choix de plusieurs exercices d'un coup (création de modèle) : `onvalider` reçoit la liste. */
    multiple?: boolean;
    onvalider?: (ids: number[]) => void;
    onchoisir: (id: number) => void;
    onfermer: () => void;
  } = $props();

  const tous = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  // Exercices faits récemment (les 10 derniers distincts) : proposés en premier.
  const recents = live(
    () => async () => {
      const ids: number[] = [];
      for (const s of await db.seances.orderBy('date').reverse().limit(20).toArray())
        for (const e of s.exercices.toReversed()) if (!ids.includes(e)) ids.push(e);
      return ids.slice(0, 10);
    },
    [] as number[],
  );
  let requete = $state('');
  /** Filtre : un muscle, ou le groupe « Jambes ». */
  let muscle = $state<Muscle | 'Jambes' | ''>(untrack(() => muscleInitial));
  const JAMBES: Muscle[] = ['Quadriceps', 'Ischios', 'Fessiers', 'Mollets', 'Adducteurs', 'Abducteurs'];
  const cible = (m: Muscle | 'Jambes'): Muscle[] => (m === 'Jambes' ? JAMBES : [m]);
  let choisis = $state<number[]>([]);
  // Filtre choisi d'avance (remplacement) : il doit être visible dans la rangée.
  let puces = $state<HTMLElement>();
  $effect(() => {
    puces?.querySelector('.actif')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  });

  function choisir(id: number) {
    if (!multiple) return onchoisir(id);
    choisis = choisis.includes(id) ? choisis.filter((x) => x !== id) : [...choisis, id];
  }
  let materiel = $state<Materiel | ''>('');

  // Filtre muscle : seulement les exercices où il est PRINCIPAL ; ceux où il n'est
  // que secondaire sont proposés à part, en fin de liste.
  function filtrer(principal: boolean) {
    let l = tous.valeur.filter((e) => !e.masque);
    if (muscle) {
      const ms = cible(muscle);
      const a = (l2: Muscle[]) => l2.some((x) => ms.includes(x));
      l = l.filter((e) => (principal ? a(e.musclesPrincipaux) : !a(e.musclesPrincipaux) && a(e.musclesSecondaires)));
    } else if (!principal) return [];
    if (materiel) l = l.filter((e) => e.materiel === materiel);
    const rang = new Map(recents.valeur.map((id, i) => [id, i]));
    // Déjà pris une autre fois, puis récents ; ceux qui sont déjà dans la séance, à la fin.
    const place = (e: Exercice) => (exclus.includes(e.id!) ? 200 : dejaPris.includes(e.id!) ? dejaPris.indexOf(e.id!) - 10 : (rang.get(e.id!) ?? 99));
    l = [...l].sort((a, b) => place(a) - place(b) || a.nom.localeCompare(b.nom, 'fr'));
    // Les muscles principaux comptent aussi dans la recherche (« pec » trouve les pectoraux).
    return rechercher(l, requete, (e) => `${e.nom} ${e.musclesPrincipaux.join(' ')} ${(e.source ?? '').replace(/[_-]+/g, ' ')}`);
  }
  const resultats = $derived(filtrer(true));
  const secondaires = $derived(filtrer(false));
  let voirSecondaires = $state(false);

  async function creer() {
    const nom = requete.trim();
    if (!nom) return;
    const id = (await db.exercices.add({
      nom: nom[0].toUpperCase() + nom.slice(1),
      musclesPrincipaux: muscle && muscle !== 'Jambes' ? [muscle] : [],
      musclesSecondaires: [],
      materiel: materiel || 'Autre',
      reposSec: 90,
      perso: true,
      masque: false,
    })) as number;
    requete = '';
    if (multiple) choisis = [...choisis, id];
    else onchoisir(id);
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
      <input type="search" placeholder="Rechercher (ex. « dev couche »)" aria-label="Rechercher un exercice" bind:value={requete} autocomplete="off" enterkeyhint="search" />
    </div>
    <div class="puces" bind:this={puces}>
      <button class={['puce', { actif: muscle === '' }]} onclick={() => ((muscle = ''), (voirSecondaires = false))}>Tous</button>
      <button class={['puce', { actif: muscle === 'Jambes' }]} onclick={() => ((muscle = muscle === 'Jambes' ? '' : 'Jambes'), (voirSecondaires = false))}>Jambes</button>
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
        <button class={['element', { choisi: choisis.includes(e.id!) }]} disabled={deja} aria-pressed={multiple ? choisis.includes(e.id!) : undefined} onclick={() => choisir(e.id!)}>
          <Vignette exercice={e} />
          <span class="flex1">
            <span class="gras">{e.nom}</span>
            <span class="petit gris" style="display:block">
              {#if !requete && dejaPris.includes(e.id!) && !deja}<span class="recent">Déjà pris à la place.</span>&nbsp;{:else if !requete && !deja && recents.valeur.includes(e.id!)}<span class="recent">Récent.</span>&nbsp;{/if}{e.musclesPrincipaux.join(', ') || '—'}, {e.materiel}{deja ? ', déjà dans la liste' : ''}
            </span>
          </span>
          {#if choisis.includes(e.id!)}<span class="marque"><Icone nom="ok" taille={22} /></span>{/if}
        </button>
      </li>
    {/each}
    {#if muscle && secondaires.length}
      {#if voirSecondaires}
        <li class="petit gris intertitre">Sollicitent aussi les {muscle.toLowerCase()} (muscle secondaire) :</li>
        {#each secondaires as e (e.id)}
          {const deja = $derived(exclus.includes(e.id!))}
          <li>
            <button class={['element', { choisi: choisis.includes(e.id!) }]} disabled={deja} aria-pressed={multiple ? choisis.includes(e.id!) : undefined} onclick={() => choisir(e.id!)}>
              <Vignette exercice={e} />
              <span class="flex1">
                <span class="gras">{e.nom}</span>
                <span class="petit gris" style="display:block">{e.musclesPrincipaux.join(', ') || '—'}, {e.materiel}{deja ? ', déjà dans la liste' : ''}</span>
              </span>
              {#if choisis.includes(e.id!)}<span class="marque"><Icone nom="ok" taille={22} /></span>{/if}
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
            <span class="petit gris" style="display:block">Exercice perso{muscle ? `, ${muscle.toLowerCase()}` : ''}{materiel ? `, ${materiel.toLowerCase()}` : ''}. Modifiable ensuite.</span>
          </span>
        </button>
      </li>
    {/if}
    {#if resultats.length === 0 && !requete.trim()}
      <li class="vide">Aucun exercice pour ces filtres.</li>
    {/if}
  </ul>
  {#if multiple}
    <div class="pied-choix">
      <button class="btn bloc grand primaire" disabled={choisis.length === 0} onclick={() => onvalider?.($state.snapshot(choisis))}>
        {choisis.length === 0 ? 'Touche les exercices à ajouter' : `Ajouter ${choisis.length} exercice${choisis.length > 1 ? 's' : ''}`}
      </button>
    </div>
  {/if}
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
    border-radius: var(--rayon);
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
  .choisi {
    background: color-mix(in srgb, var(--bleu) 14%, transparent);
  }
  .marque {
    color: var(--bleu);
    flex: none;
  }
  .pied-choix {
    padding: 10px 12px calc(var(--bas) + 10px);
    border-top: 1px solid var(--bord);
    max-width: 720px;
    width: 100%;
    margin: 0 auto;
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
