<script lang="ts">
  import { db } from '../lib/db';
  import { aller, retour } from '../lib/router.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { formatChrono } from '../lib/dates';
  import { reduirePhoto } from '../lib/photo';
  import { MATERIELS, MUSCLES, type Exercice, type Materiel, type Muscle } from '../lib/types';
  import Icone from '../components/Icone.svelte';
  import Vignette from '../components/Vignette.svelte';

  let { id }: { id?: number } = $props();

  let charge = $state(false);
  let nom = $state('');
  let principaux = $state<Muscle[]>([]);
  let secondaires = $state<Muscle[]>([]);
  let materiel = $state<Materiel>('Haltères');
  let reposSec = $state(90);
  let photo = $state<Blob | undefined>();
  let image = $state<string | undefined>();
  let perso = $state(true);
  let masque = $state(false);
  let nbSeries = $state(0);

  $effect(() => {
    if (id === undefined) {
      charge = true;
      return;
    }
    const exId = id;
    void (async () => {
      const e = await db.exercices.get(exId);
      if (e) {
        nom = e.nom;
        principaux = [...e.musclesPrincipaux];
        secondaires = [...e.musclesSecondaires];
        materiel = e.materiel;
        reposSec = e.reposSec;
        photo = e.photo;
        image = e.image;
        perso = e.perso;
        masque = e.masque;
        nbSeries = await db.series.where('exerciceId').equals(exId).count();
      }
      charge = true;
    })();
  });

  function basculer(liste: Muscle[], m: Muscle): Muscle[] {
    return liste.includes(m) ? liste.filter((x) => x !== m) : [...liste, m];
  }

  async function choisirPhoto(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (f) photo = await reduirePhoto(f);
  }

  async function enregistrer() {
    if (!nom.trim()) {
      toasts.afficher('Donne un nom à l’exercice', { type: 'erreur' });
      return;
    }
    const donnees: Exercice = {
      nom: nom.trim(),
      musclesPrincipaux: $state.snapshot(principaux),
      musclesSecondaires: $state.snapshot(secondaires).filter((m) => !principaux.includes(m)),
      materiel,
      reposSec,
      photo,
      image,
      perso,
      masque,
    };
    if (id === undefined) {
      await db.exercices.add(donnees);
    } else {
      const avant = await db.exercices.get(id);
      await db.exercices.put({ ...avant, ...donnees, id, photo });
    }
    toasts.afficher('Exercice enregistré');
    retour('/exercices');
  }

  async function supprimer() {
    if (id === undefined) return;
    const e = await db.exercices.get(id);
    if (!e) return;
    // Un exercice qui a déjà des séries, qui sert dans un modèle ou une séance (ou de la bibliothèque) est masqué, pas effacé.
    const cite =
      nbSeries > 0 ||
      (await db.modeles.toArray()).some((m) => m.items.some((i) => i.exerciceId === id)) ||
      (await db.seances.toArray()).some((s) => s.exercices.includes(id));
    if (cite || !e.perso) {
      await db.exercices.update(id, { masque: true });
      toasts.afficher(nbSeries > 0 ? 'Exercice masqué (son historique est conservé)' : 'Exercice masqué', {
        annuler: () => db.exercices.update(e.id!, { masque: false }),
      });
    } else {
      await db.exercices.delete(id);
      toasts.afficher('Exercice supprimé', { annuler: () => db.exercices.put(e) });
    }
    aller('/exercices', true);
  }

  async function reafficher() {
    if (id === undefined) return;
    await db.exercices.update(id, { masque: false });
    masque = false;
    toasts.afficher('Exercice réaffiché');
  }
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => retour('/exercices')}><Icone nom="retour" /></button>
    <h1>{id === undefined ? 'Nouvel exercice' : nom || 'Exercice'}</h1>
    {#if id !== undefined && nbSeries > 0}
      <a class="btn" aria-label="Ses progrès" href={`#/progression/${id}`}><Icone nom="progression" taille={20} /></a>
    {/if}
  </header>

  {#if charge}
    {#if masque}
      <div class="bandeau alerte ligne">
        <span class="flex1">Cet exercice est masqué.</span>
        <button class="btn" onclick={reafficher}>Réafficher</button>
      </div>
    {/if}

    {#if photo || image}
      <div class="apercu"><Vignette exercice={{ nom, image, photo }} grand /></div>
    {/if}

    <label class="champ"><span>Nom</span><input type="text" bind:value={nom} placeholder="Ex. Développé couché Smith" /></label>

    <div class="champ">
      <span>Muscles principaux (1 série)</span>
      <div class="muscles">
        {#each MUSCLES as m (m)}
          <button class={['puce', { actif: principaux.includes(m) }]} onclick={() => (principaux = basculer(principaux, m))}>{m}</button>
        {/each}
      </div>
    </div>
    <div class="champ">
      <span>Muscles secondaires (½ série)</span>
      <div class="muscles">
        {#each MUSCLES as m (m)}
          <button class={['puce', { actif: secondaires.includes(m) }]} disabled={principaux.includes(m)} onclick={() => (secondaires = basculer(secondaires, m))}>{m}</button>
        {/each}
      </div>
    </div>

    <label class="champ">
      <span>Matériel</span>
      <select bind:value={materiel}>
        {#each MATERIELS as m (m)}<option value={m}>{m}</option>{/each}
      </select>
    </label>

    <div class="champ">
      <span>Repos après chaque série</span>
      <div class="ligne">
        <button class="btn icone" aria-label="Moins 15 secondes" onclick={() => (reposSec = Math.max(0, reposSec - 15))}>−</button>
        <span class="flex1 centre gras chiffres repos">{formatChrono(reposSec)}</span>
        <button class="btn icone" aria-label="Plus 15 secondes" onclick={() => (reposSec += 15)}>+</button>
      </div>
    </div>

    <div class="champ">
      <span>Photo (facultatif)</span>
      <div class="ligne">
        <label class="btn flex1">
          <Icone nom="photo" taille={20} /> {photo ? 'Changer la photo' : 'Ajouter une photo'}
          <input class="cache" type="file" accept="image/*" onchange={choisirPhoto} />
        </label>
        {#if photo}
          <button class="btn danger" onclick={() => (photo = undefined)}>Retirer</button>
        {/if}
      </div>
    </div>

    <div class="pile">
      <button class="btn bloc grand primaire" onclick={enregistrer}>Enregistrer</button>
      {#if id !== undefined && !masque}
        <button class="btn bloc danger discret" onclick={supprimer}>{nbSeries > 0 || !perso ? 'Masquer l’exercice' : 'Supprimer l’exercice'}</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .muscles {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .muscles .puce:disabled {
    opacity: 0.35;
  }
  .apercu {
    max-width: 320px;
    margin: 0 auto 12px;
  }
  .repos {
    font-size: 1.8rem;
  }
</style>
