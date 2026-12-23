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
      if (r.son) bip(r.volumeBip);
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
    {#if r.son}
      <div class="champ">
        <span>Force du bip</span>
        <div class="puces retour">
          {#each [['doux', 'Doux'], ['fort', 'Fort']] as const as [v, nom] (v)}
            <button
              class={['puce', { actif: r.volumeBip === v }]}
              aria-pressed={r.volumeBip === v}
              onclick={() => {
                void maj({ volumeBip: v });
                deverrouillerAudio();
                setTimeout(() => bip(v), 50);
              }}>{nom}</button
            >
          {/each}
        </div>
      </div>
    {/if}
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
    <div class="champ iphone">
      <span>Minuteur de l’iPhone, qui sonne même écran verrouillé</span>
      <div class="puces retour">
        {#each [['non', 'Non'], ['bouton', 'Sur un bouton'], ['auto', 'Tout seul']] as const as [v, nom] (v)}
          <button class={['puce', { actif: r.minuteurIphone === v }]} aria-pressed={r.minuteurIphone === v} onclick={() => maj({ minuteurIphone: v })}>{nom}</button>
        {/each}
      </div>
    </div>
    {#if r.minuteurIphone !== 'non'}
      <div class="lecture explication">
        <p>
          {#if r.minuteurIphone === 'auto'}
            Il part à chaque série validée. L’iPhone passe alors dans l’app Raccourcis : rouvre l’appli pour la série suivante, ou touche « ◀ » en haut à gauche si l’iPhone l’affiche.
          {:else}
            Pendant le repos, touche « Minuteur », à côté de +15 s.
          {/if}
        </p>
        <p>À préparer une seule fois, dans l’app <strong>Raccourcis</strong> :</p>
        <ol>
          <li>Touche <strong>+</strong>, cherche « minuteur » et ajoute l’action qui <strong>démarre un minuteur</strong>.</li>
          <li>Garde le doigt sur la durée, choisis <strong>Entrée du raccourci</strong>, et règle l’unité sur <strong>secondes</strong>.</li>
          <li>Nomme le raccourci exactement <strong>Repos</strong>.</li>
        </ol>
        <a class="btn bloc" href={lienMinuteur(20)}>Essayer avec 20 secondes</a>
        <p>
          <strong>Trop faible avec la musique ?</strong> Ce son se règle dans l’iPhone, pas avec les boutons de volume : Réglages, Sons et vibrations, monte « Alarmes et minuteurs »
          (« Sonnerie et alertes » avant iOS 27). Tu peux aussi choisir une sonnerie plus forte dans l’app Horloge, Minuteurs.
        </p>
        <p class="gris">
          « Passer », −15 et +15 ne changent pas le minuteur de l’iPhone. Pour que l’ancien ne sonne pas pendant ta série, tu peux ajouter tout en haut du raccourci
          l’action qui annule un minuteur. Si l’essai ne marche plus ensuite, enlève-la.
        </p>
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
  .explication .btn {
    font-family: var(--police-titre);
    font-size: 1.3rem;
  }
  .iphone {
    margin-top: 20px;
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
