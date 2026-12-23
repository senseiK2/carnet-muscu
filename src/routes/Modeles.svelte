<script lang="ts">
  import { db } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { aller } from '../lib/router.svelte';
  import { demarrerSeance, seanceEnCours } from '../lib/seance';
  import { blocs } from '../lib/superset';
  import { toasts } from '../lib/toast.svelte';
  import type { Exercice, Modele } from '../lib/types';
  import Icone from '../components/Icone.svelte';

  const modeles = live(() => () => db.modeles.toArray(), [] as Modele[]);
  const exos = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  const noms = $derived(new Map(exos.valeur.map((e) => [e.id!, e.nom])));

  async function nouveau() {
    // Nom vide : l'écran s'intitule « Nouveau modèle » et propose un exemple.
    const id = (await db.modeles.add({ nom: '', items: [], creeLe: Date.now() })) as number;
    aller(`/modele/${id}`);
  }

  async function lancer(m: Modele) {
    const enCours = await seanceEnCours();
    if (enCours) toasts.afficher('Une séance est déjà en cours : la voici.');
    aller(`/seance/${enCours?.id ?? (await demarrerSeance({ modeleId: m.id }))}`);
  }
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => aller('/plus')}><Icone nom="retour" /></button>
    <h1>Modèles</h1>
    <button class="btn" onclick={nouveau}><Icone nom="plus" taille={20} /> Nouveau</button>
  </header>

  {#each modeles.valeur as m (m.id)}
    <div class="ligne modele">
      <a class="flex1 lien" href={`#/modele/${m.id}`}>
        <div class="nom">{m.nom || 'Sans nom'}</div>
        <div class="gris">{blocs(m.items.map((i) => i.exerciceId), m.supersets).map((b) => b.map((id) => noms.get(id) ?? '?').join(' + ')).join(', ') || 'Aucun exercice'}</div>
      </a>
      <button class="btn icone" aria-label={`Lancer ${m.nom}`} onclick={() => lancer(m)}><Icone nom="jouer" taille={20} /></button>
    </div>
  {:else}
    <p class="vide">Aucun modèle. Crée-en un pour lancer tes séances en 1 tap.</p>
  {/each}
</div>

<style>
  .modele {
    padding: 12px 0;
    border-top: 1px solid var(--bord);
  }
  .nom {
    font-size: 1.9rem;
    font-weight: 700;
    line-height: 1.1;
  }
  .lien {
    color: inherit;
    text-decoration: none;
    min-height: 52px;
  }
</style>
