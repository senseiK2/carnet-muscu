<script lang="ts">
  import { toasts } from '../lib/toast.svelte';
</script>

<div class="zone" aria-live="polite">
  {#each toasts.liste as t (t.id)}
    <div class={['toast', { record: t.type === 'record', erreur: t.type === 'erreur' }]}>
      <span class="flex1">{t.texte}</span>
      {#if t.annuler}
        <button class="btn discret annuler" onclick={() => toasts.annuler(t)}>Annuler</button>
      {:else}
        <button class="btn discret icone" aria-label="Fermer" onclick={() => toasts.fermer(t.id)}>✕</button>
      {/if}
    </div>
  {/each}
</div>

<style>
  .zone {
    position: fixed;
    left: 8px;
    right: 8px;
    top: calc(var(--haut) + 8px);
    z-index: 60;
    display: flex;
    flex-direction: column;
    gap: 8px;
    pointer-events: none;
    max-width: 600px;
    margin: 0 auto;
  }
  .toast {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 6px 6px 16px;
    border-radius: 14px;
    background: var(--carte-2);
    border: 1px solid var(--bord);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.35);
    font-weight: 600;
    animation: entree 0.18s ease-out;
  }
  .toast.record {
    background: #3a3010;
    border-color: var(--or);
    color: var(--or);
    font-size: 1.05rem;
    padding: 12px 8px 12px 16px;
  }
  .toast.erreur {
    border-color: var(--rouge);
  }
  .annuler {
    color: var(--accent);
  }
  @keyframes entree {
    from {
      transform: translateY(-12px);
      opacity: 0;
    }
  }
</style>
