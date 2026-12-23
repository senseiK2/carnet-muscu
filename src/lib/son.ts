// Son de fin de repos (Web Audio). Sur iPhone, le contexte audio doit être
// « déverrouillé » par un geste de l'utilisateur : on le fait au premier tap.

let ctx: AudioContext | undefined;
/** Après un passage en arrière-plan, le contexte audio d'iOS peut rester muet : on le refait au prochain tap. */
let aRefaire = false;

document.addEventListener('visibilitychange', () => {
  if (document.hidden) aRefaire = true;
  // Au retour, un contexte qui se dit actif peut être muet (WebKit 291892) : on l'arrête et on le relance.
  else if (ctx) void ctx.suspend().catch(() => {}).then(() => ctx?.resume()).catch(() => {});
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

export type VolumeBip = 'doux' | 'fort';

/**
 * Programme le bip de fin de repos dans un contexte audio (réel ou d'essai).
 * - doux : trois notes simples ;
 * - fort : deux salves de six notes aiguës et riches en harmoniques, qui percent la musique
 *   dans des écouteurs. iOS mélange ce son à la musique sans la baisser : il doit passer par-dessus.
 */
export function programmerBip(c: BaseAudioContext, volume: VolumeBip, t0 = c.currentTime): void {
  const note = (type: OscillatorType, frequence: number, debut: number, duree: number, niveau: number, sortie: AudioNode) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = frequence;
    g.gain.setValueAtTime(0.0001, debut);
    g.gain.exponentialRampToValueAtTime(niveau, debut + 0.015);
    if (volume === 'fort') g.gain.setValueAtTime(niveau, debut + duree - 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, debut + duree);
    o.connect(g).connect(sortie);
    o.start(debut);
    o.stop(debut + duree + 0.02);
  };
  if (volume === 'doux') {
    for (let i = 0; i < 3; i++) note('sine', i === 2 ? 1320 : 880, t0 + i * 0.22, 0.18, 0.5, c.destination);
    return;
  }
  // Un filtre retire le plus strident des notes carrées.
  const filtre = c.createBiquadFilter();
  filtre.type = 'lowpass';
  filtre.frequency.value = 5200;
  filtre.connect(c.destination);
  for (const salve of [0, 1.5]) for (let i = 0; i < 6; i++) note('square', i % 2 ? 1865 : 1397, t0 + salve + i * 0.17, 0.13, 0.55, filtre);
}

/** Bip de fin de repos. */
export function bip(volume: VolumeBip = 'fort') {
  if (!ctx) return;
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  programmerBip(ctx, volume);
}

export function vibrer(motif: number | number[] = [200, 100, 200]) {
  if (typeof navigator.vibrate === 'function') navigator.vibrate(motif);
}
