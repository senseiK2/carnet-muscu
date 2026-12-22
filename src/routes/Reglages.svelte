<script lang="ts">
  import { ecrireReglage, ecrireReglages, lienMinuteur, lireReglage, lireReglages, REGLAGES_DEFAUT, type Reglages } from '../lib/reglages';
  import { bip, deverrouillerAudio, vibrer } from '../lib/son';
  import { nombre } from '../lib/format';
  import { aller } from '../lib/router.svelte';
  import Icone from '../components/Icone.svelte';

  let r = $state<Reglages>({ ...REGLAGES_DEFAUT });
  let theme = $state('sombre');

  $effect(() => {
    void lireReglages().then((x) => (r = x));
    void lireReglage('theme', 'sombre').then((t) => (theme = t));
  });

  async function maj(m: Partial<Reglages>) {
    r = { ...r, ...m };
    await ecrireReglages(m);
  }

  async function changerTheme(t: string) {
    theme = t;
    document.documentElement.classList.toggle('clair', t === 'clair');
    await ecrireReglage('theme', t);
  }

  function tester() {
    deverrouillerAudio();
    setTimeout(() => {
      if (r.son) bip();
      if (r.vibration) vibrer();
    }, 50);
  }

  const peutVibrer = typeof navigator.vibrate === 'function';
</script>

<div class="page">
  <header class="entete">
    <button class="btn icone discret" aria-label="Retour" onclick={() => aller('/plus')}><Icone nom="retour" /></button>
    <h1>Réglages</h1>
  </header>

  <section class="carte">
    <h2>Boutons ± de la séance</h2>
    <div class="champ">
      <span>Pas de charge : barre, machine, poulie…</span>
      <div class="puces retour">
        {#each [0.5, 1, 1.25, 2, 2.5, 5] as p (p)}
          <button class={['puce', { actif: r.pasCharge === p }]} onclick={() => maj({ pasCharge: p })}>{nombre(p, 2)} kg</button>
        {/each}
      </div>
    </div>
    <div class="champ">
      <span>Pas de charge : haltères et kettlebells</span>
      <div class="puces retour">
        {#each [0.5, 1, 2, 2.5] as p (p)}
          <button class={['puce', { actif: r.pasHalteres === p }]} onclick={() => maj({ pasHalteres: p })}>{nombre(p, 2)} kg</button>
        {/each}
      </div>
    </div>
    <div class="champ">
      <span>Pas de répétitions</span>
      <div class="puces retour">
        {#each [1, 2, 5] as p (p)}
          <button class={['puce', { actif: r.pasReps === p }]} onclick={() => maj({ pasReps: p })}>{p} rep{p > 1 ? 's' : ''}</button>
        {/each}
      </div>
    </div>
  </section>

  <section class="carte">
    <h2>Fin du repos</h2>
    <label class="interrupteur">
      <span class="flex1">Son <small class="gris">(muet si l’iPhone est en silencieux)</small></span>
      <input type="checkbox" checked={r.son} onchange={(e) => maj({ son: e.currentTarget.checked })} />
    </label>
    <label class="interrupteur">
      <span class="flex1">Vibration{peutVibrer ? '' : ' (non disponible ici : l’iPhone ne vibre pas)'}</span>
      <input type="checkbox" checked={r.vibration} disabled={!peutVibrer} onchange={(e) => maj({ vibration: e.currentTarget.checked })} />
    </label>
    <div class="champ">
      <span>Repos après une série d’échauffement</span>
      <div class="puces retour">
        {#each [0, 30, 45, 60] as p (p)}
          <button class={['puce', { actif: r.reposEchauffement === p }]} onclick={() => maj({ reposEchauffement: p })}>{p === 0 ? 'Aucun' : `${p} s`}</button>
        {/each}
      </div>
    </div>
    <p class="petit gris">Le repos des autres séries se règle par exercice (menu ⋯ en séance).</p>
    <button class="btn bloc" onclick={tester}>Tester l’alerte</button>
    <label class="interrupteur">
      <span class="flex1">Bouton « iPhone » pendant le repos</span>
      <input type="checkbox" checked={r.minuteurIphone} onchange={(e) => maj({ minuteurIphone: e.currentTarget.checked })} />
    </label>
    {#if r.minuteurIphone}
      <div class="lecture explication">
        <p>Il lance un vrai minuteur de l’iPhone, qui sonne même écran verrouillé. À préparer une seule fois :</p>
        <ol>
          <li>Ouvre l’app <strong>Raccourcis</strong> et touche <strong>+</strong>.</li>
          <li>Cherche « minuteur » et ajoute l’action qui <strong>démarre un minuteur</strong>.</li>
          <li>Garde le doigt sur la durée, choisis <strong>Entrée du raccourci</strong>, et règle l’unité sur <strong>secondes</strong>.</li>
          <li>Nomme le raccourci exactement <strong>Repos</strong>.</li>
        </ol>
        <p>L’iPhone passe un instant dans Raccourcis : reviens ensuite dans l’appli. Si tu passes le repos avant la fin, arrête aussi le minuteur.</p>
        <a class="btn bloc" href={lienMinuteur(20)}>Essayer avec 20 secondes</a>
      </div>
    {/if}
  </section>

  <section class="carte">
    <h2>Affichage</h2>
    <div class="segment">
      <button class={{ actif: theme === 'sombre' }} onclick={() => changerTheme('sombre')}>Sombre</button>
      <button class={{ actif: theme === 'clair' }} onclick={() => changerTheme('clair')}>Clair</button>
    </div>
  </section>
</div>

<style>
  h2 {
    margin-bottom: 10px;
  }
  .explication ol {
    margin: 0;
    padding-left: 20px;
  }
  .explication li {
    margin: 4px 0;
  }
  .interrupteur {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
  }
  .interrupteur input {
    width: 28px;
    height: 28px;
    accent-color: var(--accent);
  }
</style>
