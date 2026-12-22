<script lang="ts">
  import { db, CARDIO_BIBLIOTHEQUE } from '../lib/db';
  import { dateLocale } from '../lib/dates';
  import { nombre } from '../lib/format';
  import { toasts } from '../lib/toast.svelte';
  import type { Cardio } from '../lib/types';
  import { untrack } from 'svelte';

  let {
    cardio,
    seanceId,
    date,
    onfini,
  }: { cardio?: Cardio; seanceId?: number; date?: string; onfini: () => void } = $props();

  // Valeurs initiales (copie locale du cardio édité).
  const init = untrack(() => $state.snapshot(cardio));
  const TYPES = CARDIO_BIBLIOTHEQUE.map((c) => c.nom);
  let type = $state(init?.type ?? TYPES[0]);
  let autre = $state(init && !TYPES.includes(init.type) ? init.type : '');
  let dureeMin = $state(init ? Math.round(init.dureeSec / 60) : 20);
  let distanceKm = $state(init?.distanceM ? init.distanceM / 1000 : 0);
  let niveau = $state(init?.niveau ?? '');
  let fc = $state<number | undefined>(init?.fcMoy);
  let calories = $state<number | undefined>(init?.calories);
  let jour = $state(init?.date ?? untrack(() => date) ?? dateLocale());

  const typeFinal = $derived(type === 'Autre' ? autre.trim() || 'Autre' : type);

  function borne(n: number, min = 0) {
    return Math.max(min, Math.round(n * 10) / 10);
  }

  async function enregistrer() {
    if (seanceId === undefined && (!jour || jour > dateLocale())) {
      toasts.afficher(jour ? 'Cette date n’est pas encore passée' : 'Choisis une date', { type: 'erreur' });
      return;
    }
    const c: Cardio = {
      date: seanceId !== undefined ? (date ?? jour) : jour,
      seanceId,
      type: typeFinal,
      dureeSec: Math.round(dureeMin * 60),
      distanceM: distanceKm > 0 ? Math.round(distanceKm * 1000) : undefined,
      niveau: niveau.trim() || undefined,
      fcMoy: fc && fc > 0 ? Math.round(fc) : undefined,
      calories: calories && calories > 0 ? Math.round(calories) : undefined,
    };
    if (init?.id !== undefined) await db.cardio.put({ ...c, id: init.id, seanceId: init.seanceId });
    else await db.cardio.add(c);
    toasts.afficher('Cardio enregistré');
    onfini();
  }

  async function supprimer() {
    if (init?.id === undefined) return;
    const copie = { ...init };
    await db.cardio.delete(init.id);
    toasts.afficher('Cardio supprimé', { annuler: () => db.cardio.put(copie) });
    onfini();
  }
</script>

<div class="form pile">
  <div class="puces types">
    {#each [...TYPES, 'Autre'] as t (t)}
      <button class={['puce', { actif: type === t }]} onclick={() => (type = t)}>{t}</button>
    {/each}
  </div>
  {#if type === 'Autre'}
    <input type="text" placeholder="Type de cardio" bind:value={autre} />
  {/if}

  {#if seanceId === undefined}
    <label class="champ"><span>Date</span><input type="date" bind:value={jour} max={dateLocale()} /></label>
  {/if}

  <div>
    <div class="petit gris">Durée</div>
    <div class="reglage">
      <button class="btn" onclick={() => (dureeMin = borne(dureeMin - 5, 1))}>−5</button>
      <button class="btn" onclick={() => (dureeMin = borne(dureeMin - 1, 1))}>−1</button>
      <div class="valeur chiffres">{dureeMin} min</div>
      <button class="btn" onclick={() => (dureeMin = borne(dureeMin + 1))}>+1</button>
      <button class="btn" onclick={() => (dureeMin = borne(dureeMin + 5))}>+5</button>
    </div>
  </div>

  <div>
    <div class="petit gris">Distance (facultatif)</div>
    <div class="reglage">
      <button class="btn" onclick={() => (distanceKm = borne(distanceKm - 1))}>−1</button>
      <button class="btn" onclick={() => (distanceKm = borne(distanceKm - 0.1))}>−0,1</button>
      <div class="valeur chiffres">{distanceKm > 0 ? `${nombre(distanceKm, 1)} km` : '—'}</div>
      <button class="btn" onclick={() => (distanceKm = borne(distanceKm + 0.1))}>+0,1</button>
      <button class="btn" onclick={() => (distanceKm = borne(distanceKm + 1))}>+1</button>
    </div>
  </div>

  <div class="grille3">
    <label class="champ"><span>Niveau</span><input type="text" inputmode="text" bind:value={niveau} placeholder="—" /></label>
    <label class="champ"><span>FC moy.</span><input type="number" inputmode="numeric" min="0" bind:value={fc} placeholder="—" /></label>
    <label class="champ"><span>Calories</span><input type="number" inputmode="numeric" min="0" bind:value={calories} placeholder="—" /></label>
  </div>

  <div class="ligne">
    {#if init?.id !== undefined}
      <button class="btn danger" onclick={supprimer}>Supprimer</button>
    {/if}
    <button class="btn" onclick={onfini}>Annuler</button>
    <button class="btn primaire flex1" onclick={enregistrer}>Enregistrer</button>
  </div>
</div>

<style>
  .reglage {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .reglage .btn {
    padding: 0 6px;
    min-width: 52px;
  }
  .valeur {
    flex: 1;
    text-align: center;
    font-size: 1.7rem;
    font-weight: 800;
  }
  .grille3 {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 8px;
  }
</style>
