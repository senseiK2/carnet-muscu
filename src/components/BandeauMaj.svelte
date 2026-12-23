<script lang="ts">
  import { pwa } from '../lib/pwa.svelte';
  import { live } from '../lib/live.svelte';
  import { db } from '../lib/db';

  const enCours = live(() => () => db.seances.where('statut').equals('en_cours').count(), 0);
  let masque = $state(false);
</script>

{#if pwa.nouvelleVersion && !masque}
  <div class="maj">
    <div class="flex1">
      <strong>Nouvelle version</strong>
      <div class="petit">Elle s’installera quand tu quitteras l’appli{enCours.valeur ? ', après ta séance' : ''}.</div>
    </div>
    {#if !enCours.valeur}
      <button class="btn primaire" onclick={() => pwa.appliquer()}>Mettre à jour</button>
    {/if}
    <button class="btn discret icone" aria-label="Masquer" onclick={() => (masque = true)}>✕</button>
  </div>
{/if}

<style>
  .maj {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 8px 12px 0;
    padding: 8px 8px 8px 14px;
    border-radius: var(--rayon);
    border: 1px solid var(--bord-champ);
    background: var(--fond-2);
    max-width: 696px;
  }
  @media (min-width: 720px) {
    .maj {
      margin: 8px auto 0;
    }
  }
</style>
