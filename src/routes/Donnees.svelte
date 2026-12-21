<script lang="ts">
  import { db } from '../lib/db';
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
  import { ecrireReglage } from '../lib/reglages';
  import { dateLocale, formatDateLongue } from '../lib/dates';
  import { nombre } from '../lib/format';
  import { aller } from '../lib/router.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { minuteur } from '../lib/minuteur.svelte';
  import Icone from '../components/Icone.svelte';

  const sauvegarde = live(() => () => db.reglages.get('derniereSauvegarde').then((r) => r?.valeur as number | undefined), undefined as number | undefined);
  const compte = live(
    () => async () => ({ seances: await db.seances.count(), series: await db.series.count() }),
    { seances: 0, series: 0 },
  );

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
      const f = await exporterDonnees();
      const r = await partagerFichier(`carnet-muscu-${dateLocale()}.json`, JSON.stringify(f), 'application/json');
      if (r !== 'annule') {
        await ecrireReglage('derniereSauvegarde', Date.now());
        toasts.afficher(r === 'partage' ? 'Sauvegarde partagée' : 'Sauvegarde téléchargée');
      }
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

  async function lireFichier(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    erreurs = [];
    apercu = null;
    fichier = null;
    const r = validerImport(await f.text());
    if (r.ok) {
      apercu = r.apercu;
      fichier = r.fichier;
    } else erreurs = r.erreurs;
  }

  async function fusionner() {
    if (!fichier) return;
    occupe = true;
    try {
      const b = await importerFusionner(fichier);
      toasts.afficher(`Fusion terminée : ${fmt(b.seances)} séances et ${fmt(b.series)} séries ajoutées`, { duree: 6000 });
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
      const avant = await exporterDonnees();
      await importerRemplacer(fichier);
      await minuteur.passer();
      apercu = null;
      fichier = null;
      toasts.afficher('Données remplacées', { annuler: () => importerRemplacer(avant), duree: 10000 });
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
    <h1>Export / import</h1>
  </header>

  <div class="bandeau">
    <strong>L’export est votre seule sauvegarde.</strong>
    <p class="petit gris">
      Vos données ne quittent jamais ce téléphone. Exportez chaque semaine et rangez le fichier dans Fichiers, iCloud Drive, Google
      Drive ou envoyez-le par mail.
    </p>
    <p class="petit">
      Dernière sauvegarde : <strong>{sauvegarde.valeur ? formatDateLongue(dateLocale(sauvegarde.valeur)) : 'jamais'}</strong> ·
      {fmt(compte.valeur.seances)} séances, {fmt(compte.valeur.series)} séries
    </p>
  </div>

  <section class="carte pile">
    <h2>Exporter</h2>
    <button class="btn bloc grand primaire" disabled={occupe} onclick={exporterJson}><Icone nom="partager" /> Sauvegarde complète (JSON)</button>
    <button class="btn bloc" disabled={occupe} onclick={exporterEnCsv}><Icone nom="telecharger" taille={20} /> Tableur (CSV, une ligne par série)</button>
    <p class="petit gris">Le JSON contient tout (photos comprises) et peut être réimporté. Le CSV s’ouvre dans Excel, Numbers ou Google Sheets.</p>
  </section>

  <section class="carte pile">
    <h2>Importer une sauvegarde</h2>
    <label class="btn bloc">
      <Icone nom="telecharger" taille={20} /> Choisir un fichier .json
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
        <p class="petit gris">
          {fmt(apercu.exercicesPerso)} exercice{apercu.exercicesPerso > 1 ? 's' : ''} perso · {fmt(apercu.modeles)} modèle{apercu.modeles > 1 ? 's' : ''}
          · {fmt(apercu.poids)} pesée{apercu.poids > 1 ? 's' : ''} · {fmt(apercu.cardio)} cardio
          {#if apercu.exporteLe}<br />Exporté le {new Date(apercu.exporteLe).toLocaleString('fr-FR')}{/if}
        </p>
      </div>
      <button class="btn bloc grand primaire" disabled={occupe} onclick={fusionner}>Fusionner avec mes données</button>
      <p class="petit gris">Ajoute ce qui manque, sans doublon (une séance déjà présente est ignorée).</p>
      <button class="btn bloc danger" disabled={occupe} onclick={remplacer}>Remplacer toutes mes données</button>
      <p class="petit gris">Efface les données de ce téléphone et les remplace par le fichier (« Annuler » possible juste après).</p>
    {/if}
  </section>

  <p class="petit gris">
    Stockage : {stockage.persistant ? 'persistant (protégé contre le nettoyage automatique)' : 'standard'}{stockage.utilise
      ? ` · ${nombre(stockage.utilise / 1024 / 1024, 1)} Mo utilisés`
      : ''}.
  </p>
</div>

<style>
  .gros {
    font-size: 1.25rem;
    font-weight: 800;
  }
  h2 {
    margin-bottom: 4px;
  }
  ul {
    margin: 6px 0 0;
    padding-left: 18px;
  }
</style>
