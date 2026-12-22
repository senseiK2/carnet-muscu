<script lang="ts">
  import type { Exercice } from '../lib/types';

  let { exercice, taille = 52, grand = false }: { exercice?: Pick<Exercice, 'nom' | 'image' | 'photo'>; taille?: number; grand?: boolean } = $props();

  let urlPhoto = $state<string | undefined>();
  $effect(() => {
    const p = exercice?.photo;
    if (!(p instanceof Blob)) {
      urlPhoto = undefined;
      return;
    }
    const u = URL.createObjectURL(p);
    urlPhoto = u;
    return () => URL.revokeObjectURL(u);
  });

  const src = $derived(urlPhoto ?? (exercice?.image ? `${import.meta.env.BASE_URL}exercices/${exercice.image}` : undefined));
  const initiales = $derived(
    (exercice?.nom ?? '?')
      .split(/\s+/)
      .filter((m) => m.length > 2)
      .slice(0, 2)
      .map((m) => m[0]?.toUpperCase())
      .join(''),
  );
</script>

{#if src}
  <img
    class={['vignette', { grand }]}
    {src}
    alt=""
    loading="lazy"
    decoding="async"
    style:width={grand ? '100%' : `${taille}px`}
    style:height={grand ? 'auto' : `${taille}px`}
  />
{:else}
  <div class="vignette substitut" style:width={`${taille}px`} style:height={`${taille}px`} aria-hidden="true">{initiales}</div>
{/if}

<style>
  .substitut {
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 800;
    color: var(--gris);
  }
  .grand {
    aspect-ratio: 4 / 3;
    border-radius: var(--rayon);
    background: #fff;
    object-fit: contain;
  }
</style>
