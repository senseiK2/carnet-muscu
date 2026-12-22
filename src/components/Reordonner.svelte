<script lang="ts">
  // Réordonner une liste : poignée à glisser (appui puis glisser) ou flèches ↑↓.
  // L'ordre n'est enregistré qu'à la fin (« Terminé »).
  import { untrack } from 'svelte';
  import Icone from './Icone.svelte';

  let {
    elements,
    titre = 'Réordonner',
    onvalider,
    onfermer,
  }: {
    elements: { id: number; nom: string }[];
    titre?: string;
    onvalider: (ordre: number[]) => void;
    onfermer: () => void;
  } = $props();

  let ordre = $state(untrack(() => elements.map((e) => e.id)));
  const noms = $derived(new Map(elements.map((e) => [e.id, e.nom])));
  let glisse = $state<number | null>(null);
  let decalage = $state(0);
  let liste = $state<HTMLUListElement>();
  let depart = 0;

  function deplacer(i: number, sens: -1 | 1) {
    const j = i + sens;
    if (j < 0 || j >= ordre.length) return;
    const l = [...ordre];
    [l[i], l[j]] = [l[j], l[i]];
    ordre = l;
  }

  function debut(e: PointerEvent, id: number) {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    glisse = id;
    depart = e.clientY;
    decalage = 0;
  }

  function bouger(e: PointerEvent) {
    if (glisse === null || !liste) return;
    decalage = e.clientY - depart;
    const items = [...liste.children] as HTMLElement[];
    const i = ordre.indexOf(glisse);
    const h = items[i]?.offsetHeight ?? 60;
    // Dès qu'on dépasse la moitié de la ligne voisine, on échange.
    if (decalage > h / 2 && i < ordre.length - 1) {
      deplacer(i, 1);
      depart += h;
      decalage -= h;
    } else if (decalage < -h / 2 && i > 0) {
      deplacer(i, -1);
      depart -= h;
      decalage += h;
    }
  }

  function fin() {
    glisse = null;
    decalage = 0;
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onfermer()} />

<div class="fond" role="dialog" aria-modal="true" aria-label={titre}>
  <div class="boite">
    <div class="ligne tete">
      <button class="btn discret" onclick={onfermer}>Annuler</button>
      <h2 class="flex1">{titre}</h2>
      <button class="btn primaire" onclick={() => onvalider(ordre)}>Terminé</button>
    </div>
    <ul class="liste" bind:this={liste}>
      {#each ordre as id, i (id)}
        <li class={['item', { glisse: glisse === id }]} style:transform={glisse === id ? `translateY(${decalage}px)` : undefined}>
          <span
            class="poignee"
            role="button"
            tabindex="-1"
            aria-label={`Glisser ${noms.get(id)}`}
            onpointerdown={(e) => debut(e, id)}
            onpointermove={bouger}
            onpointerup={fin}
            onpointercancel={fin}>≡</span
          >
          <span class="flex1 nom">{noms.get(id)}</span>
          <button class="btn icone discret" aria-label="Monter" disabled={i === 0} onclick={() => deplacer(i, -1)}><Icone nom="haut" /></button>
          <button class="btn icone discret" aria-label="Descendre" disabled={i === ordre.length - 1} onclick={() => deplacer(i, 1)}><Icone nom="bas" /></button>
        </li>
      {/each}
    </ul>
  </div>
</div>

<style>
  .fond {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: rgb(0 0 0 / 0.55);
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .boite {
    width: 100%;
    max-width: 720px;
    max-height: 90vh;
    overflow-y: auto;
    background: var(--fond);
    border-radius: var(--rayon) var(--rayon) 0 0;
    padding: 14px 12px calc(var(--bas) + 12px);
  }
  .tete {
    margin-bottom: 4px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 60px;
    background: var(--fond);
    position: relative;
  }
  .item.glisse {
    z-index: 2;
    background: var(--carte-2);
    border-radius: var(--rayon);
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.35);
  }
  .poignee {
    width: 52px;
    height: 52px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.6rem;
    color: var(--gris);
    touch-action: none;
    cursor: grab;
  }
  .nom {
    font-weight: 600;
  }
</style>
