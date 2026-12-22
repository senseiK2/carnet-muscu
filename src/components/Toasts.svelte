<script lang="ts">
  import { toasts } from '../lib/toast.svelte';
  import { minuteur } from '../lib/minuteur.svelte';
  import { ui } from '../lib/ui.svelte';

  // Messages en bas d'écran (zone du pouce), au-dessus de la barre d'onglets
  // et du minuteur de repos quand ils sont affichés.
  // En séance : un seul message à la fois, sur l'en-tête, pour ne jamais cacher
  // l'exercice, le chrono, « Valider » ni « Passer ».
  const enHaut = $derived(ui.pleinEcran);
  const bas = $derived(
    `calc(${ui.pleinEcran ? '0px' : 'var(--nav)'} + var(--bas) + ${minuteur.etat ? (ui.ensuite ? 120 : 86) : minuteur.termine ? 86 : 8}px)`,
  );
</script>

<div class="zone" aria-live="polite" style:bottom={enHaut ? undefined : bas} style:top={enHaut ? 'calc(var(--haut) + 5px)' : undefined}>
  {#each enHaut ? toasts.liste.slice(-1) : toasts.liste as t (t.id)}
    <div class={['toast', { ligne: enHaut && t.type !== 'erreur', record: t.type === 'record', erreur: t.type === 'erreur' }]}>
      <span class="flex1">{t.texte}</span>
      {#if t.annuler}
        <button class="btn discret annuler" onclick={() => toasts.annuler(t)}>Annuler</button>
      {:else if t.action}
        <button class="btn discret annuler" onclick={() => (toasts.fermer(t.id), t.action?.faire())}>{t.action.libelle}</button>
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
    z-index: 60;
    display: flex;
    flex-direction: column-reverse;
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
    border-radius: var(--rayon);
    background: var(--carte-2);
    border: 1px solid var(--bord);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.35);
    font-weight: 600;
    animation: entree 0.18s ease-out;
  }
  .toast.ligne span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .toast.record {
    background: var(--fond-record);
    border-color: var(--or);
    color: var(--texte-record);
  }
  .toast.erreur {
    border-color: var(--rouge);
  }
  .annuler {
    color: var(--accent);
  }
  @keyframes entree {
    from {
      transform: translateY(12px);
      opacity: 0;
    }
  }
</style>
