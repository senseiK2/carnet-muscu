<script lang="ts">
  import Icone from '../components/Icone.svelte';

  const LIENS = [
    { href: '#/modeles', icone: 'historique', titre: 'Modèles de séance', sous: 'Push A, Pull A, Legs A… modifiables' },
    { href: '#/exercices', icone: 'halteres', titre: 'Exercices', sous: 'Bibliothèque illustrée et exercices perso' },
    { href: '#/donnees', icone: 'partager', titre: 'Export / import', sous: 'Sauvegarde JSON, CSV, restauration' },
    { href: '#/reglages', icone: 'reglages', titre: 'Réglages', sous: 'Pas des boutons ±, son, vibration, thème' },
    { href: '#/aide', icone: 'aide', titre: 'Installer l’appli & aide', sous: 'iPhone, Android, fonctionnement hors-ligne' },
  ];
</script>

<div class="page">
  <header class="entete"><h1>Plus</h1></header>
  <ul class="liste carte">
    {#each LIENS as l (l.href)}
      <li>
        <a class="element" href={l.href}>
          <span class="ic"><Icone nom={l.icone} /></span>
          <span class="flex1">
            <span class="gras">{l.titre}</span>
            <span class="petit gris" style="display:block">{l.sous}</span>
          </span>
        </a>
      </li>
    {/each}
  </ul>
  <p class="petit gris">
    Exercices et illustrations : free-exercise-db (domaine public). Vos données restent sur cet appareil : aucun compte, aucun
    serveur.
  </p>
</div>

<style>
  .liste.carte {
    padding: 0 10px;
  }
  .ic {
    width: 44px;
    height: 44px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 12px;
    background: var(--carte-2);
    color: var(--accent);
  }
</style>
