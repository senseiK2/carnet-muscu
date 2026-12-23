<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { stabiliserEcran } from './lib/ecran';
  import { routeur } from './lib/router.svelte';
  import { toasts } from './lib/toast.svelte';
  import Nav from './components/Nav.svelte';
  import Toasts from './components/Toasts.svelte';
  import BarreRepos from './components/BarreRepos.svelte';
  import BandeauMaj from './components/BandeauMaj.svelte';
  import Accueil from './routes/Accueil.svelte';
  import Seance from './routes/Seance.svelte';
  import Resume from './routes/Resume.svelte';
  import Historique from './routes/Historique.svelte';
  import Modeles from './routes/Modeles.svelte';
  import ModeleEdit from './routes/ModeleEdit.svelte';
  import Exercices from './routes/Exercices.svelte';
  import ExerciceEdit from './routes/ExerciceEdit.svelte';
  import Progression from './routes/Progression.svelte';
  import ProgressionExercice from './routes/ProgressionExercice.svelte';
  import Corps from './routes/Corps.svelte';
  import Donnees from './routes/Donnees.svelte';
  import Reglages from './routes/Reglages.svelte';
  import Aide from './routes/Aide.svelte';
  import Plus from './routes/Plus.svelte';

  // Changement d'écran : les vieux messages disparaissent (sauf « Annuler »).
  $effect(() => {
    void routeur.segments.join('/');
    untrack(() => toasts.nettoyer());
    void tick().then(stabiliserEcran);
  });

  const id = $derived(routeur.param !== undefined && /^\d+$/.test(routeur.param) ? Number(routeur.param) : undefined);
</script>

<BandeauMaj />

{#key routeur.segments.join('/')}
  {#if routeur.page === 'seance' && id !== undefined}
    <Seance {id} />
  {:else if routeur.page === 'resume' && id !== undefined}
    <Resume {id} />
  {:else if routeur.page === 'historique'}
    <Historique />
  {:else if routeur.page === 'modeles'}
    <Modeles />
  {:else if routeur.page === 'modele' && id !== undefined}
    <ModeleEdit {id} />
  {:else if routeur.page === 'exercices'}
    <Exercices />
  {:else if routeur.page === 'exercice'}
    <ExerciceEdit {id} />
  {:else if routeur.page === 'progression' && id !== undefined}
    <ProgressionExercice {id} />
  {:else if routeur.page === 'progression'}
    <Progression />
  {:else if routeur.page === 'corps'}
    <Corps />
  {:else if routeur.page === 'donnees'}
    <Donnees />
  {:else if routeur.page === 'reglages'}
    <Reglages />
  {:else if routeur.page === 'aide'}
    <Aide />
  {:else if routeur.page === 'plus'}
    <Plus />
  {:else}
    <Accueil />
  {/if}
{/key}

<BarreRepos />
<Toasts />
<Nav />
