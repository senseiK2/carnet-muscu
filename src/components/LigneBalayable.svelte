<script lang="ts">
  // Ligne de liste qu'on balaie vers la gauche pour la supprimer (comme Mail sur iOS).
  // Au-delà d'un tiers de la largeur, la suppression est faite au relâcher ;
  // le parent affiche « Annuler ». Un petit glissement est ignoré (tap normal).
  import type { Snippet } from 'svelte';

  let { children, onsupprimer, libelle = 'Supprimer' }: { children: Snippet; onsupprimer: () => void; libelle?: string } = $props();

  let dx = $state(0);
  let actif = $state(false);
  let largeur = 0;
  let x0 = 0;
  let y0 = 0;
  let sens: 'h' | 'v' | null = null;
  let aGlisse = false;

  function debut(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    x0 = e.clientX;
    y0 = e.clientY;
    sens = null;
    aGlisse = false;
    largeur = (e.currentTarget as HTMLElement).offsetWidth;
    actif = true;
  }

  function bouger(e: PointerEvent) {
    if (!actif) return;
    const ddx = e.clientX - x0;
    const ddy = e.clientY - y0;
    if (sens === null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) {
      sens = Math.abs(ddx) > Math.abs(ddy) ? 'h' : 'v';
      if (sens === 'h') (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (sens === 'h') {
      aGlisse = true;
      dx = Math.min(0, ddx);
    }
  }

  function fin() {
    if (!actif) return;
    actif = false;
    if (sens === 'h' && dx < -largeur / 3) {
      dx = -largeur;
      setTimeout(() => {
        onsupprimer();
        dx = 0;
      }, 150);
    } else dx = 0;
  }

  // Après un balayage, le clic qui suit ne doit pas ouvrir la ligne.
  function clic(e: MouseEvent) {
    if (aGlisse) {
      e.preventDefault();
      e.stopPropagation();
      aGlisse = false;
    }
  }
</script>

<div class="balayable">
  <div class="fond-suppr" aria-hidden="true" style:opacity={dx < 0 ? 1 : 0}><span>{libelle}</span></div>
  <div
    class={['contenu', { anime: !actif }]}
    style:transform={dx ? `translateX(${dx}px)` : undefined}
    onpointerdown={debut}
    onpointermove={bouger}
    onpointerup={fin}
    onpointercancel={fin}
    onclickcapture={clic}
    role="presentation"
  >
    {@render children()}
  </div>
</div>

<style>
  .balayable {
    position: relative;
    overflow: hidden;
  }
  .fond-suppr {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding-right: 18px;
    background: var(--rouge);
    color: #fff;
    font-weight: 700;
  }
  .contenu {
    position: relative;
    background: var(--carte);
    touch-action: pan-y;
  }
  .contenu.anime {
    transition: transform 0.15s ease-out;
  }
</style>
