<script lang="ts">
  import { db, enSecondes } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import { aller } from '../lib/router.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { demarrerSeance, seanceEnCours } from '../lib/seance';
  import { couper, deplacer as deplacerDans, lier, normaliser, regrouper } from '../lib/superset';
  import { erreurSaisie } from '../lib/calculs';
  import { formatChrono } from '../lib/dates';
  import type { Exercice, ItemModele, Modele } from '../lib/types';
  import Icone from '../components/Icone.svelte';
  import Vignette from '../components/Vignette.svelte';
  import ChoixExercice from '../components/ChoixExercice.svelte';

  let { id }: { id: number } = $props();

  const modele = live(() => () => db.modeles.get(id), undefined as Modele | undefined);
  const exos = live(() => () => db.exercices.toArray(), [] as Exercice[]);
  const parId = $derived(new Map(exos.valeur.map((e) => [e.id!, e])));
  let selecteur = $state(false);
  /** Exercices dont les réglages sont dépliés. */
  let ouverts = $state<number[]>([]);
  const basculer = (exId: number) => (ouverts = ouverts.includes(exId) ? ouverts.filter((x) => x !== exId) : [...ouverts, exId]);

  async function majItems(f: (items: ItemModele[]) => ItemModele[]) {
    const m = modele.valeur;
    if (m) await db.modeles.update(id, { items: f([...m.items]) });
  }

  async function renommer(e: Event) {
    const nom = (e.currentTarget as HTMLInputElement).value.trim();
    if (nom) await db.modeles.update(id, { nom });
  }

  /** Modèle créé à l'instant : son nom était vide à l'ouverture, et il le reste jusqu'à « Enregistrer ». */
  let nouveau = $state(false);
  $effect(() => {
    if (modele.valeur?.nom === '') nouveau = true;
  });

  /** Retour : un nouveau modèle sans nom reçoit un nom par défaut ; un modèle vide est jeté. */
  async function fermer() {
    const m = modele.valeur;
    if (m && m.nom === '') {
      if (m.items.length === 0) await db.modeles.delete(id);
      else await db.modeles.update(id, { nom: 'Mon modèle' });
    }
    aller('/modeles');
  }

  async function enregistrer() {
    const m = modele.valeur;
    if (!m) return;
    if (m.nom === '') await db.modeles.update(id, { nom: 'Mon modèle' });
    toasts.afficher('Modèle enregistré', {
      action: {
        libelle: 'Lancer',
        faire: async () => {
          const enCours = await seanceEnCours();
          aller(`/seance/${enCours?.id ?? (await demarrerSeance({ modeleId: id }))}`);
        },
      },
    });
    aller('/');
  }

  const changerSeries = (i: number, d: number) => majItems((l) => l.map((x, k) => (k === i ? { ...x, series: Math.max(1, x.series + d) } : x)));

  const definirReps = (i: number, reps: number | undefined) => majItems((l) => l.map((x, k) => (k === i ? { ...x, reps } : x)));

  function saisirReps(i: number, el: HTMLInputElement) {
    const it = modele.valeur?.items[i];
    if (!it) return;
    const t = el.value.trim();
    if (t === '') {
      void definirReps(i, undefined);
      return;
    }
    const n = Number(t.replace(',', '.'));
    const erreur = erreurSaisie('reps', n, parId.get(it.exerciceId)?.materiel, 1, enSecondes(parId.get(it.exerciceId)));
    if (erreur) {
      el.value = it.reps === undefined ? '' : String(it.reps);
      toasts.afficher(erreur, { type: 'erreur' });
      return;
    }
    void definirReps(i, Math.round(n));
  }

  /** ± : part de 10 si rien n'est réglé. */
  function changerReps(i: number, d: number) {
    const it = modele.valeur?.items[i];
    if (!it) return;
    const n = it.reps === undefined ? 10 : it.reps + d;
    if (!erreurSaisie('reps', n, parId.get(it.exerciceId)?.materiel, 1, enSecondes(parId.get(it.exerciceId)))) void definirReps(i, n);
  }

  const changerRepos = (i: number, d: number) =>
    majItems((l) =>
      l.map((x, k) => {
        if (k !== i) return x;
        const base = x.reposSec ?? parId.get(x.exerciceId)?.reposSec ?? 90;
        return { ...x, reposSec: Math.max(0, base + d) };
      }),
    );

  const reposParDefaut = (i: number) => majItems((l) => l.map((x, k) => (k === i ? { ...x, reposSec: undefined } : x)));

  const ids = (m: Modele) => m.items.map((x) => x.exerciceId);
  const groupes = $derived(modele.valeur ? normaliser(modele.valeur.supersets, ids(modele.valeur)) : []);
  /** Vrai si l'exercice est enchaîné avec le suivant. */
  const lieAuSuivant = (i: number) => {
    const l = modele.valeur ? ids(modele.valeur) : [];
    return groupes.some((g) => g.includes(l[i]) && g.includes(l[i + 1]));
  };

  const deplacer = (i: number, d: -1 | 1) =>
    majItems((l) => {
      const ordre = deplacerDans(l.map((x) => x.exerciceId), groupes, l[i].exerciceId, d);
      return ordre.map((e) => l.find((x) => x.exerciceId === e)!);
    });

  /** Lie l'exercice au suivant, ou coupe le superset à cet endroit. */
  async function basculerLien(i: number) {
    const m = modele.valeur;
    if (!m) return;
    const l = ids(m);
    const supersets = lieAuSuivant(i) ? couper(groupes, l[i]) : lier(groupes, l[i], l[i + 1]);
    const ordre = regrouper(l, supersets);
    await db.modeles.update(id, { supersets, items: ordre.map((e) => m.items.find((x) => x.exerciceId === e)!) });
  }

  async function retirer(i: number) {
    const m = modele.valeur;
    if (!m) return;
    const items = m.items.filter((_, k) => k !== i);
    await db.modeles.update(id, { items, supersets: normaliser(m.supersets, items.map((x) => x.exerciceId)) });
    toasts.afficher('Exercice retiré du modèle', { annuler: () => db.modeles.update(id, { items: m.items, supersets: m.supersets }) });
  }

  async function ajouter(ids: number[]) {
    selecteur = false;
    await majItems((l) => [...l, ...ids.filter((x) => !l.some((i) => i.exerciceId === x)).map((exerciceId) => ({ exerciceId, series: 3 }))]);
  }

  async function supprimer() {
    const m = modele.valeur;
    if (!m) return;
    await db.modeles.delete(id);
    aller('/modeles', true);
    toasts.afficher(`Modèle « ${m.nom} » supprimé`, { annuler: () => db.modeles.put(m) });
  }
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={fermer}><Icone nom="retour" /></button>
    <h1>{modele.valeur?.nom || (nouveau ? 'Nouveau modèle' : 'Modèle')}</h1>
  </header>

  {#if modele.valeur}
    {const m = $derived(modele.valeur)}
    <label class="champ"><span>Nom</span><input type="text" value={m.nom} placeholder="ex. Push A, Haut du corps…" onchange={renommer} /></label>

    {#each m.items as it, i (it.exerciceId)}
      {const e = $derived(parId.get(it.exerciceId))}
      {const ouvert = $derived(ouverts.includes(it.exerciceId))}
      <div class="carte">
        <button class="ligne tete" aria-expanded={ouvert} onclick={() => basculer(it.exerciceId)}>
          <Vignette exercice={e} taille={44} />
          <span class="flex1">
            <span class="nom">{e?.nom ?? 'Exercice supprimé'}</span>
            <span class="gris">{it.reps ? `${it.series} × ${it.reps}${enSecondes(e) ? ' s' : ''}` : `${it.series} série${it.series > 1 ? 's' : ''}`}, repos {formatChrono(it.reposSec ?? e?.reposSec ?? 90)}</span>
          </span>
          <Icone nom={ouvert ? 'haut' : 'bas'} taille={18} />
        </button>
        {#if ouvert}
        <div class="ligne">
          <span class="flex1 gris petit">Place dans la séance</span>
          <button class="btn icone" aria-label="Monter" disabled={i === 0} onclick={() => deplacer(i, -1)}><Icone nom="haut" taille={20} /></button>
          <button class="btn icone" aria-label="Descendre" disabled={i === m.items.length - 1} onclick={() => deplacer(i, 1)}><Icone nom="bas" taille={20} /></button>
        </div>
        <div class="reglages">
          <div class="ligne">
            <span class="flex1 gris petit">Séries</span>
            <button class="btn icone" aria-label="Moins de séries" onclick={() => changerSeries(i, -1)}>−</button>
            <span class="val chiffres">{it.series}</span>
            <button class="btn icone" aria-label="Plus de séries" onclick={() => changerSeries(i, 1)}>+</button>
          </div>
          <div class="ligne">
            <span class="flex1 gris petit">Reps {it.reps === undefined ? '(dernière fois)' : ''}</span>
            <button class="btn icone" aria-label="Moins de reps" onclick={() => changerReps(i, -1)}>−</button>
            <input
              class="val chiffres"
              type="text" inputmode="numeric"
              enterkeyhint="done"
              aria-label="Reps par série"
              placeholder="–"
              value={it.reps ?? ''}
              onchange={(ev) => saisirReps(i, ev.currentTarget)}
              onfocus={(ev) => ev.currentTarget.select()}
              onkeydown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
            />
            <button class="btn icone" aria-label="Plus de reps" onclick={() => changerReps(i, 1)}>+</button>
          </div>
          <div class="ligne">
            <span class="flex1 gris petit">Repos {it.reposSec === undefined ? '(exercice)' : ''}</span>
            <button class="btn icone" aria-label="Moins de repos" onclick={() => changerRepos(i, -15)}>−</button>
            <span class="val chiffres">{formatChrono(it.reposSec ?? e?.reposSec ?? 90)}</span>
            <button class="btn icone" aria-label="Plus de repos" onclick={() => changerRepos(i, 15)}>+</button>
          </div>
          <div class="ligne">
            {#if it.reposSec !== undefined}
              <button class="btn discret petit" onclick={() => reposParDefaut(i)}>Repos par défaut</button>
            {/if}
            <span class="flex1"></span>
            <button class="btn danger discret" onclick={() => retirer(i)}>Retirer</button>
          </div>
        </div>
        {/if}
      </div>
      {#if i < m.items.length - 1 && (ouvert || lieAuSuivant(i))}
        <div class={['lien', { lie: lieAuSuivant(i) }]}>
          <button class="btn discret" aria-pressed={lieAuSuivant(i)} onclick={() => basculerLien(i)}>{lieAuSuivant(i) ? 'Superset, sans repos. Séparer' : 'Lier en superset'}</button>
        </div>
      {/if}
    {:else}
      <p class="vide">Aucun exercice dans ce modèle.</p>
    {/each}

    <div class="pile">
      <button class={['btn bloc grand', { primaire: m.items.length === 0 }]} onclick={() => (selecteur = true)}><Icone nom="plus" /> Ajouter des exercices</button>
      {#if nouveau && m.items.length > 0}
        <button class="btn bloc grand primaire" onclick={enregistrer}>Enregistrer le modèle</button>
      {/if}
      <button class="btn bloc danger discret" onclick={supprimer}>Supprimer le modèle</button>
    </div>

    {#if selecteur}
      <ChoixExercice
        titre="Ajouter des exercices"
        multiple
        exclus={m.items.map((x) => x.exerciceId)}
        onchoisir={(x) => ajouter([x])}
        onvalider={ajouter}
        onfermer={() => (selecteur = false)}
      />
    {/if}
  {:else if modele.pret}
    <p class="vide">Modèle introuvable.</p>
  {/if}
</div>

<style>
  .carte {
    margin: 0;
    padding: 4px 0;
    border-top: 1px solid var(--bord);
  }
  .tete {
    width: 100%;
    min-height: 60px;
    padding: 4px 0;
    border: 0;
    background: none;
    text-align: left;
  }
  .tete .nom,
  .tete .gris {
    display: block;
  }
  .lien {
    display: flex;
    justify-content: center;
    margin: 0 0 8px;
  }
  .lien .btn {
    color: var(--texte-2);
  }
  /* Exercices liés : un trait épais les relie. */
  .lien.lie {
    margin: 0;
    border-left: 4px solid var(--texte);
  }
  .lien.lie .btn {
    color: var(--texte);
    font-weight: 700;
  }
  .reglages {
    margin-top: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .nom {
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.1;
  }
  .pile {
    margin-top: 20px;
  }
  input.val {
    width: 56px;
    padding: 0;
    min-height: 44px;
  }
  .val {
    min-width: 56px;
    text-align: center;
    font-weight: 800;
    font-size: 1.6rem;
  }
</style>
