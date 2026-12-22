// Son de fin de repos (Web Audio). Sur iPhone, le contexte audio doit être
// « déverrouillé » par un geste de l'utilisateur : on le fait au premier tap.

let ctx: AudioContext | undefined;
/** Après un passage en arrière-plan, le contexte audio d'iOS peut rester muet : on le refait au prochain tap. */
let aRefaire = false;

document.addEventListener('visibilitychange', () => {
  if (document.hidden) aRefaire = true;
  else if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
});

export function deverrouillerAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (aRefaire) {
      void ctx?.close().catch(() => {});
      ctx = undefined;
      aRefaire = false;
    }
    ctx ??= new AC();
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    // Son silencieux pour finir de débloquer sur iOS.
    const g = ctx.createGain();
    g.gain.value = 0;
    const o = ctx.createOscillator();
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.01);
  } catch {
    /* audio indisponible : tant pis */
  }
}

/** Trois bips courts. */
export function bip() {
  if (!ctx) return;
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  const t0 = ctx.currentTime;
  for (let i = 0; i < 3; i++) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = i === 2 ? 1320 : 880;
    const t = t0 + i * 0.22;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.2);
  }
}

export function vibrer(motif: number | number[] = [200, 100, 200]) {
  if (typeof navigator.vibrate === 'function') navigator.vibrate(motif);
}
