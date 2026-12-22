<script lang="ts">
  // Fin de liste : demande la suite un peu avant d'arriver en bas (rendu progressif).
  let { suite }: { suite: () => void } = $props();
  let el = $state<HTMLDivElement>();
  $effect(() => {
    if (!el) return;
    const o = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && suite(), { rootMargin: '1200px' });
    o.observe(el);
    return () => o.disconnect();
  });
</script>

<div bind:this={el} style="height: 1px"></div>
