<script lang="ts">
  import { tick } from 'svelte';
  import { db, initialiserBase } from '../lib/db';
  import { live } from '../lib/live.svelte';
  import {
    exporterCsv,
    exporterDonnees,
    importerFusionner,
    importerRemplacer,
    partagerFichier,
    validerImport,
    type Apercu,
    type FichierExport,
  } from '../lib/export';
  import { appliquerTheme } from '../lib/reglages';
  import { dateLocale, formatDateLongue } from '../lib/dates';
  import { nombre } from '../lib/format';
  import { aller } from '../lib/router.svelte';
  import { copierAilleurs, copierIci, copies, type Copie } from '../lib/copies';
  import { toasts } from '../lib/toast.svelte';
  import { minuteur } from '../lib/minuteur.svelte';
  import Icone from '../components/Icone.svelte';

  const sauvegarde = live(() => () => db.reglages.get('derniereSauvegarde').then((r) => r?.valeur as number | undefined), undefined as number | undefined);
  const compte = live(
    () => async () => ({ seances: await db.seances.count(), series: await db.series.count(), poids: await db.poids.count(), cardio: await db.cardio.count() }),
    { seances: 0, series: 0, poids: 0, cardio: 0 },
  );

  /** Rien de noté sur ce téléphone : on propose de tout récupérer, réglages compris. */
  const telephoneVide = $derived(compte.pret && compte.valeur.seances + compte.valeur.poids + compte.valeur.cardio === 0);

  let occupe = $state(false);
  let apercu = $state<Apercu | null>(null);
  let fichier = $state.raw<FichierExport | null>(null);
  let erreurs = $state<string[]>([]);
  let stockage = $state<{ persistant?: boolean; utilise?: number }>({});

  $effect(() => {
    void (async () => {
      try {
        const persistant = await navigator.storage?.persisted?.();
        const est = await navigator.storage?.estimate?.();
        stockage = { persistant, utilise: est?.usage };
      } catch {
        /* non disponible */
      }
    })();
  });

  const fmt = (n: number) => n.toLocaleString('fr-FR');

  async function exporterJson() {
    occupe = true;
    try {
      const message = await copierAilleurs();
      if (message) toasts.afficher(message);
    } catch (e) {
      console.error(e);
      toasts.afficher('Échec de l’export', { type: 'erreur' });
    } finally {
      occupe = false;
    }
  }

  async function exporterEnCsv() {
    occupe = true;
    try {
      const r = await partagerFichier(`carnet-muscu-series-${dateLocale()}.csv`, await exporterCsv(), 'text/csv');
      if (r !== 'annule') toasts.afficher('Export CSV prêt');
    } finally {
      occupe = false;
    }
  }

  /** Copies automatiques gardées sur le téléphone, la plus récente d'abord. */
  const locales = live(() => () => copies.copies.orderBy('date').reverse().toArray(), [] as Copie[]);

  function ouvrirTexte(texte: string) {
    erreurs = [];
    apercu = null;
    fichier = null;
    const r = validerImport(texte);
    if (r.ok) {
      apercu = r.apercu;
      fichier = r.fichier;
      void tick().then(() => document.getElementById('recuperer')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    } else erreurs = r.erreurs;
  }

  async function lireFichier(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    ouvrirTexte(await f.text());
  }

  async function fusionner() {
    if (!fichier) return;
    occupe = true;
    try {
      await copierIci();
      const b = await importerFusionner(fichier);
      toasts.afficher(`Fusion terminée : ${fmt(b.seances)} séances et ${fmt(b.series)} séries${b.poids ? `, ${fmt(b.poids)} pesée${b.poids > 1 ? 's' : ''}` : ''} ajoutées`, { duree: 6000 });
      apercu = null;
      fichier = null;
    } catch (e) {
      console.error(e);
      toasts.afficher('Échec de l’import : aucune donnée modifiée', { type: 'erreur' });
    } finally {
      occupe = false;
    }
  }

  async function remplacer() {
    if (!fichier) return;
    occupe = true;
    try {
      // Copie de sécurité en mémoire pour pouvoir annuler.
      const vide = telephoneVide;
      const avant = await exporterDonnees();
      await copierIci();
      await importerRemplacer(fichier);
      // Copie d'une ancienne version : la bibliothèque est complétée tout de suite.
      await initialiserBase();
      await appliquerTheme();
      await minuteur.passer();
      apercu = null;
      fichier = null;
      toasts.afficher(vide ? 'Tout est récupéré' : 'Données remplacées', { annuler: () => importerRemplacer(avant).then(appliquerTheme), duree: 10000 });
    } catch (e) {
      console.error(e);
      toasts.afficher('Échec de l’import : aucune donnée modifiée', { type: 'erreur' });
    } finally {
      occupe = false;
    }
  }
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => aller('/plus')}><Icone nom="retour" /></button>
    <h1>Sauvegarde</h1>
  </header>

  <div class="bandeau">
    <strong>Tes séances sont seulement sur ce téléphone.</strong>
    <p class="lecture gris">Fais une copie de temps en temps et range-la dans Fichiers, iCloud Drive ou tes mails.</p>
    <p class="petit">
      Dernière sauvegarde : <strong>{sauvegarde.valeur ? formatDateLongue(dateLocale(sauvegarde.valeur)) : 'jamais'}</strong>,
      {fmt(compte.valeur.seances)} séances, {fmt(compte.valeur.series)} séries
    </p>
  </div>

  <section class="carte pile">
    <button class="btn bloc grand primaire" disabled={occupe} onclick={exporterJson}><Icone nom="partager" /> Faire une copie de mes données</button>
    <button class="btn bloc" disabled={occupe} onclick={exporterEnCsv}><Icone nom="telecharger" taille={20} /> Tableur (Excel, Numbers…)</button>
  </section>

  <section class="carte pile" id="recuperer">
    <h2>Récupérer une copie</h2>
    <p class="lecture gris">Nouveau téléphone, ou après une réinstallation. Inutile au quotidien.</p>
    <label class="btn bloc">
      <Icone nom="telecharger" taille={20} /> Choisir le fichier de copie
      <input class="cache" type="file" accept="application/json,.json" onchange={lireFichier} />
    </label>

    {#if erreurs.length}
      <div class="bandeau alerte">
        <strong>Fichier refusé</strong>
        <ul class="petit">
          {#each erreurs as e, i (i)}<li>{e}</li>{/each}
        </ul>
      </div>
    {/if}

    {#if apercu}
      <div class="bandeau">
        <div class="gros">{fmt(apercu.seances)} séances, {fmt(apercu.series)} séries</div>
        <p class="lecture gris">
          {fmt(apercu.exercicesPerso)} exercice{apercu.exercicesPerso > 1 ? 's' : ''} perso, {fmt(apercu.modeles)} modèle{apercu.modeles > 1 ? 's' : ''},
          {fmt(apercu.poids)} pesée{apercu.poids > 1 ? 's' : ''}, {fmt(apercu.cardio)} cardio
          {#if apercu.orphelines}<br />{apercu.orphelines} série{apercu.orphelines > 1 ? 's' : ''} sans séance, laissée{apercu.orphelines > 1 ? 's' : ''} de côté{/if}
          {#if apercu.exporteLe}<br />Exporté le {new Date(apercu.exporteLe).toLocaleString('fr-FR')}{/if}
        </p>
      </div>
      {#if telephoneVide}
        <button class="btn bloc grand primaire" disabled={occupe} onclick={remplacer}>Tout récupérer</button>
        <p class="lecture gris">Séances, pesées, cardio, modèles et réglages reviennent comme sur la copie.</p>
      {:else}
      <button class="btn bloc grand primaire" disabled={occupe} onclick={fusionner}>Fusionner avec mes données</button>
      <p class="lecture gris">Ajoute ce qui manque, sans doublon : séances, et séries effacées depuis. Ce que tu as corrigé ici reste corrigé. Un modèle du même nom et les réglages de ce téléphone ne changent pas.</p>
      <button class="btn bloc danger" disabled={occupe} onclick={remplacer}>Remplacer toutes mes données</button>
      <p class="lecture gris">Efface les données de ce téléphone et les remplace par le fichier (« Annuler » possible juste après).</p>
      {/if}
    {/if}
  </section>

  {#if locales.valeur.length}
    <section class="carte">
      <h2>Copies automatiques</h2>
      <p class="lecture gris">Faites après chaque séance, gardées sur ce téléphone. Elles servent si tu effaces quelque chose par erreur. Supprimer l’appli les efface aussi.</p>
      <ul class="liste copies">
        {#each locales.valeur as c (c.id)}
          <li>
            <button class="element" onclick={() => ouvrirTexte(c.fichier)}>
              <span class="flex1">{formatDateLongue(dateLocale(c.date))}, {new Date(c.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
              <span class="gris">{fmt(c.seances)} séance{c.seances > 1 ? 's' : ''}</span>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <p class="lecture gris">
    Stockage : {stockage.persistant ? 'persistant (protégé contre le nettoyage automatique)' : 'standard'}{stockage.utilise
      ? `, ${nombre(stockage.utilise / 1024 / 1024, 1)} Mo utilisés`
      : ''}.
  </p>
</div>

<style>
  .gros {
    font-size: 1.7rem;
    font-weight: 800;
  }
  h2 {
    margin-bottom: 4px;
  }
  .bandeau ul {
    margin: 6px 0 0;
    padding-left: 18px;
  }
</style>
