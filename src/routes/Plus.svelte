<script lang="ts">
  const LIENS = [
    { href: '#/corps', titre: 'Corps', sous: 'Poids et cardio' },
    { href: '#/modeles', titre: 'Modèles de séance', sous: 'Push A, Pull A, Legs A…' },
    { href: '#/exercices', titre: 'Exercices', sous: 'Bibliothèque et exercices perso' },
    { href: '#/donnees', titre: 'Sauvegarde', sous: 'Copie de tes données, nouveau téléphone' },
    { href: '#/reglages', titre: 'Réglages', sous: 'Boutons ±, son, thème' },
    { href: '#/aide', titre: 'Installer l’appli & aide', sous: 'iPhone, Android' },
  ];
</script>

<div class="page">
  <header class="entete"><h1>Plus</h1></header>
  <ul class="liste">
    {#each LIENS as l (l.href)}
      <li>
        <a class="element" href={l.href}>
          <span class="flex1">
            <span class="titre">{l.titre}</span>
            <span class="gris">{l.sous}</span>
          </span>
        </a>
      </li>
    {/each}
  </ul>
  <p class="petit gris">Tes données restent sur ce téléphone. Illustrations : free-exercise-db (domaine public).</p>
</div>

<style>
  .titre {
    display: block;
    font-size: 1.6rem;
    font-weight: 700;
    line-height: 1.15;
  }
  p {
    margin-top: 20px;
  }
</style>
