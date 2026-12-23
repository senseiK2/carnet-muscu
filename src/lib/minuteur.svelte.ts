// Minuteur de repos. On stocke l'ÉCHÉANCE (finRepos = Date.now() + durée) et on
// calcule le temps restant à l'affichage : il survit à l'arrière-plan et au
// rechargement de la page (l'échéance est persistée en base).

import { db } from './db';
import { bip, vibrer } from './son';
import { lireReglages } from './reglages';

interface EtatRepos {
  fin: number;
  duree: number;
  exerciceId?: number;
}

const CLE = 'repos';

class Minuteur {
  etat = $state<EtatRepos | null>(null);
  maintenant = $state(Date.now());
  /** Vrai quelques secondes après la fin du repos (écran qui clignote). */
  termine = $state(false);
  /** Fin du dernier repos, tant que la série suivante n'est pas validée (« Repos fini depuis 1:12 »). */
  finiA = $state<number | null>(null);
  private intervalle: ReturnType<typeof setInterval> | undefined;

  get restantSec(): number {
    return this.etat ? Math.max(0, (this.etat.fin - this.maintenant) / 1000) : 0;
  }

  get progression(): number {
    if (!this.etat) return 0;
    return Math.min(1, Math.max(0, 1 - this.restantSec / (this.etat.duree / 1000)));
  }

  /** Recharge un repos en cours après fermeture de l'appli. */
  async restaurer() {
    const r = await db.reglages.get(CLE);
    const e = r?.valeur as EtatRepos | undefined;
    if (!e) return;
    if (e.fin > Date.now()) {
      this.etat = e;
      this.demarrerTic();
    } else {
      if (Date.now() - e.fin < 30 * 60_000) this.finiA = e.fin;
      await db.reglages.delete(CLE);
    }
  }

  async lancer(dureeSec: number, exerciceId?: number) {
    if (dureeSec <= 0) return this.passer();
    this.termine = false;
    this.finiA = null;
    this.etat = { fin: Date.now() + dureeSec * 1000, duree: dureeSec * 1000, exerciceId };
    this.maintenant = Date.now();
    this.demarrerTic();
    await this.garder();
  }

  /** Ajoute (ou retire, si négatif) du temps au repos en cours. */
  async ajouter(sec: number) {
    if (!this.etat) return;
    const fin = this.etat.fin + sec * 1000;
    if (fin <= Date.now() + 1000) return this.passer();
    this.etat = { ...this.etat, fin, duree: Math.max(1000, this.etat.duree + sec * 1000) };
    await this.garder();
  }

  /** L'échéance est gardée en base, pour survivre à une fermeture. Sans gravité si ça échoue. */
  private async garder() {
    try {
      if (this.etat) await db.reglages.put({ cle: CLE, valeur: { ...this.etat } });
      else await db.reglages.delete(CLE);
    } catch (e) {
      console.error('Repos non gardé', e);
    }
  }

  async passer() {
    this.etat = null;
    this.finiA = null;
    this.termine = false;
    this.arreterTic();
    await this.garder();
  }

  private demarrerTic() {
    this.arreterTic();
    this.intervalle = setInterval(() => this.tic(), 250);
  }

  private arreterTic() {
    if (this.intervalle) clearInterval(this.intervalle);
    this.intervalle = undefined;
  }

  private tic() {
    this.maintenant = Date.now();
    if (this.etat && this.maintenant >= this.etat.fin) {
      const enRetard = this.maintenant - this.etat.fin;
      this.finiA = this.etat.fin;
      this.etat = null;
      this.arreterTic();
      void this.garder();
      // Pas d'alerte si la fin remonte à longtemps (appli restée en arrière-plan).
      if (enRetard < 60_000) void this.alerter();
    }
  }

  private async alerter() {
    const r = await lireReglages();
    this.termine = true;
    if (r.son) bip(r.volumeBip);
    if (r.vibration) vibrer();
    setTimeout(() => (this.termine = false), 2500);
  }
}

export const minuteur = new Minuteur();
