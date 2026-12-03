/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — audio.js
   Moteur audio 100 % hors ligne via Web Audio API + vibrations.
   - Synthèse pure sans aucun fichier audio externe.
   - 4 sonneries distinctes ('aube', 'carillon', 'impulsion', 'cristal').
   - Montée progressive du volume (fade-in sur 30 s) en option.
   - Rappel doux et non strident pour l'heure du coucher.
   ============================================================ */
(function (root) {
  'use strict';

  const DUREE_FADE_IN_SEC = 30;
  const SECURITE_ARRET_MS = 15 * 60 * 1000;

  const AudioOmni = {
    contexte: null,
    enCours: false,
    gainPrincipal: null,
    bufferPerso: null,
    sourcePerso: null,
    sourceApercuPerso: null,
    gainApercu: null,
    minuteurBoucle: null,
    minuteurVibration: null,
    minuteurSecurite: null,
    minuteurApercu: null,
    oscillateursActifs: new Set(),
    ecouteursEtat: [],

    surEtat(fn) {
      if (typeof fn === 'function') this.ecouteursEtat.push(fn);
    },

    _notifierEtat() {
      const etat = this.etat();
      for (let i = 0; i < this.ecouteursEtat.length; i++) {
        try { this.ecouteursEtat[i](etat); } catch (e) { /* isoler les écouteurs */ }
      }
    },

    supporte() {
      return typeof (root.AudioContext || root.webkitAudioContext) === 'function';
    },

    pret() {
      return Boolean(this.contexte && this.contexte.state === 'running');
    },

    etat() {
      if (!this.supporte()) return 'indisponible';
      if (!this.contexte) return 'verrouille';
      return this.contexte.state;
    },

    deverrouiller() {
      try {
        if (!this.supporte()) return Promise.resolve(false);
        if (!this.contexte || this.contexte.state === 'closed') {
          const Ctx = root.AudioContext || root.webkitAudioContext;
          this.contexte = new Ctx();
          if (typeof this.contexte.addEventListener === 'function') {
            this.contexte.addEventListener('statechange', () => this._notifierEtat());
          }
        }
        if (this.contexte.state === 'running') {
          this._notifierEtat();
          return Promise.resolve(true);
        }
        if (this.contexte.state === 'suspended' || this.contexte.state === 'interrupted') {
          return this.contexte.resume()
            .then(() => {
              this._notifierEtat();
              return this.pret();
            })
            .catch(() => {
              this._notifierEtat();
              return false;
            });
        }
      } catch (e) {
        return Promise.resolve(false);
      }
      return Promise.resolve(false);
    },

    _intensite(volumePct) {
      const v = Math.max(0, Math.min(100, Number(volumePct) || 0)) / 100;
      return v * v * 0.85;
    },

    _jouerNote(ctx, destination, freq, debut, duree, typeOnde, niveau) {
      if (!ctx || ctx.state !== 'running') return;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = typeOnde || 'sine';
      osc.frequency.setValueAtTime(freq, debut);

      const pic = Math.max(0.001, niveau || 0.35);
      const attaque = Math.min(0.04, duree * 0.25);
      const relache = Math.min(0.09, duree * 0.35);
      env.gain.setValueAtTime(0.0001, debut);
      env.gain.linearRampToValueAtTime(pic, debut + attaque);
      env.gain.setValueAtTime(pic, Math.max(debut + attaque, debut + duree - relache));
      env.gain.exponentialRampToValueAtTime(0.0001, debut + duree);

      osc.connect(env);
      env.connect(destination);
      this.oscillateursActifs.add(osc);
      osc.onended = () => {
        this.oscillateursActifs.delete(osc);
        try { env.disconnect(); } catch (e) { /* noop */ }
      };
      osc.start(debut);
      osc.stop(debut + duree + 0.03);
    },

    _jouerMotif(sonnerie, destination) {
      const ctx = this.contexte;
      if (!ctx || ctx.state !== 'running') return 2000;
      const t = ctx.currentTime + 0.03;

      switch (sonnerie) {
        case 'carillon':
          this._jouerNote(ctx, destination, 523.25, t, 0.45, 'triangle', 0.42);
          this._jouerNote(ctx, destination, 659.25, t + 0.28, 0.45, 'triangle', 0.42);
          this._jouerNote(ctx, destination, 783.99, t + 0.56, 0.55, 'sine', 0.48);
          this._jouerNote(ctx, destination, 1046.5, t + 0.88, 0.75, 'sine', 0.45);
          return 2400;

        case 'impulsion':
          this._jouerNote(ctx, destination, 880, t, 0.16, 'square', 0.26);
          this._jouerNote(ctx, destination, 880, t + 0.24, 0.16, 'square', 0.26);
          this._jouerNote(ctx, destination, 1174.66, t + 0.48, 0.24, 'square', 0.30);
          return 1600;

        case 'cristal':
          this._jouerNote(ctx, destination, 587.33, t, 0.36, 'sine', 0.38);
          this._jouerNote(ctx, destination, 739.99, t + 0.18, 0.36, 'sine', 0.38);
          this._jouerNote(ctx, destination, 880, t + 0.36, 0.42, 'sine', 0.42);
          this._jouerNote(ctx, destination, 1174.66, t + 0.54, 0.60, 'triangle', 0.40);
          this._jouerNote(ctx, destination, 880, t + 0.90, 0.45, 'sine', 0.34);
          return 2200;

        case 'aube':
        default:
          this._jouerNote(ctx, destination, 440, t, 0.55, 'sine', 0.42);
          this._jouerNote(ctx, destination, 554.37, t + 0.35, 0.55, 'sine', 0.42);
          this._jouerNote(ctx, destination, 659.25, t + 0.70, 0.85, 'triangle', 0.45);
          this._jouerNote(ctx, destination, 880, t + 1.15, 0.85, 'sine', 0.40);
          return 2600;
      }
    },

    _obtenirContextePourDecodage() {
      if (!this.supporte()) return null;
      if (!this.contexte || this.contexte.state === 'closed') {
        const Ctx = root.AudioContext || root.webkitAudioContext;
        this.contexte = new Ctx();
        if (typeof this.contexte.addEventListener === 'function') {
          this.contexte.addEventListener('statechange', () => this._notifierEtat());
        }
      }
      return this.contexte;
    },

    async validerBufferAudio(arrayBuffer) {
      const ctx = this._obtenirContextePourDecodage();
      if (!ctx) throw new Error('Web Audio API indisponible.');
      try {
        const buf = await ctx.decodeAudioData(arrayBuffer.slice(0));
        if (!buf || !Number.isFinite(buf.duration) || buf.duration <= 0) {
          throw new Error('Fichier audio vide.');
        }
        return buf;
      } catch (e) {
        throw new Error('Format audio non reconnu par ce navigateur.');
      }
    },

    definirBufferPerso(audioBuffer) {
      this.bufferPerso = audioBuffer || null;
    },

    viderBufferPerso() {
      this.bufferPerso = null;
    },

    async chargerBufferPerso() {
      if (!root.SonPersoOmni || !root.SonPersoOmni.disponible()) return null;
      try {
        const entree = await root.SonPersoOmni.chargerComplet();
        if (!entree || !entree.octets) {
          this.bufferPerso = null;
          return null;
        }
        const buf = await this.validerBufferAudio(entree.octets);
        this.bufferPerso = buf;
        return {
          nom: entree.nom,
          taille: entree.taille,
          duree: buf.duration
        };
      } catch (e) {
        this.bufferPerso = null;
        return null;
      }
    },

    _lancerAudioEnBoucle(sonnerie, fadeIn, volume) {
      const ctx = this.contexte;
      if (!ctx || ctx.state !== 'running') return false;

      const gain = ctx.createGain();
      const cible = Math.max(0.05, this._intensite(volume));
      const maintenant = ctx.currentTime;
      if (fadeIn) {
        gain.gain.setValueAtTime(Math.max(0.02, cible * 0.08), maintenant);
        gain.gain.linearRampToValueAtTime(cible, maintenant + DUREE_FADE_IN_SEC);
      } else {
        gain.gain.setValueAtTime(cible, maintenant);
      }
      gain.connect(ctx.destination);
      this.gainPrincipal = gain;

      if (sonnerie === 'perso' && this.bufferPerso) {
        try {
          const src = ctx.createBufferSource();
          src.buffer = this.bufferPerso;
          src.loop = true;
          src.connect(gain);
          src.start(maintenant + 0.02);
          this.sourcePerso = src;
          return true;
        } catch (e) {
          /* Repli sur Aube si la source perso échoue */
        }
      }

      const motifEffectif = sonnerie === 'perso' ? 'aube' : sonnerie;
      const iteration = () => {
        if (!this.enCours || !this.contexte || this.contexte.state !== 'running') return;
        const dureeMs = this._jouerMotif(motifEffectif, gain);
        this.minuteurBoucle = setTimeout(iteration, dureeMs);
      };
      iteration();
      return true;
    },

    demarrerAlarme(options) {
      this.arreter();
      const opts = options || {};
      const sonnerie = opts.sonnerie || 'aube';
      const fadeIn = opts.fadeIn !== false;
      const vibrer = opts.vibrer !== false;
      const volume = opts.volume !== undefined ? opts.volume : 75;

      this.enCours = true;
      this.minuteurSecurite = setTimeout(() => this.arreter(), SECURITE_ARRET_MS);

      if (vibrer) {
        this.vibrer([400, 250, 400, 950], true);
        this.minuteurVibration = setInterval(() => {
          if (this.enCours) this.vibrer([400, 250, 400, 950], true);
        }, 2200);
      }

      if (this.pret()) {
        return this._lancerAudioEnBoucle(sonnerie, fadeIn, volume);
      }

      this.deverrouiller().then((ok) => {
        if (ok && this.enCours && !this.gainPrincipal) {
          this._lancerAudioEnBoucle(sonnerie, fadeIn, volume);
        }
      });
      return false;
    },

    debloquerEtReprendre(options) {
      return this.deverrouiller().then((ok) => {
        if (ok && this.enCours && !this.gainPrincipal) {
          const opts = options || {};
          this._lancerAudioEnBoucle(
            opts.sonnerie || 'aube',
            opts.fadeIn !== false,
            opts.volume !== undefined ? opts.volume : 75
          );
        }
        return ok;
      });
    },

    testerSonnerie(sonnerie, volume) {
      this.arreterApercu();
      return this.deverrouiller().then((ok) => {
        if (!ok || !this.contexte) return false;
        const ctx = this.contexte;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(Math.max(0.05, this._intensite(volume)), ctx.currentTime);
        gain.connect(ctx.destination);
        this.gainApercu = gain;

        if (sonnerie === 'perso' && this.bufferPerso) {
          const src = ctx.createBufferSource();
          src.buffer = this.bufferPerso;
          src.loop = false;
          src.connect(gain);
          const dureeExtrait = Math.min(5, Math.max(0.5, this.bufferPerso.duration));
          src.start(ctx.currentTime + 0.02, 0, dureeExtrait);
          this.sourceApercuPerso = src;
          this.minuteurApercu = setTimeout(() => this.arreterApercu(), dureeExtrait * 1000 + 150);
          return true;
        }

        const motifEffectif = sonnerie === 'perso' ? 'aube' : (sonnerie || 'aube');
        const duree = this._jouerMotif(motifEffectif, gain);
        this.minuteurApercu = setTimeout(() => {
          this.arreterApercu();
        }, duree + 200);
        return true;
      });
    },

    arreterApercu() {
      clearTimeout(this.minuteurApercu);
      this.minuteurApercu = null;
      if (this.sourceApercuPerso) {
        try { this.sourceApercuPerso.stop(); } catch (e) { /* noop */ }
        try { this.sourceApercuPerso.disconnect(); } catch (e) { /* noop */ }
        this.sourceApercuPerso = null;
      }
      if (this.gainApercu) {
        try { this.gainApercu.disconnect(); } catch (e) { /* noop */ }
        this.gainApercu = null;
      }
    },

    /* Pré-rappel très doux avant l'heure du coucher */
    jouerPreRappelCoucher(volume) {
      return this.deverrouiller().then((ok) => {
        if (!ok || !this.contexte || this.contexte.state !== 'running') return false;
        const ctx = this.contexte;
        const gain = ctx.createGain();
        const niveau = Math.max(0.025, this._intensite(volume) * 0.32);
        gain.gain.setValueAtTime(niveau, ctx.currentTime);
        gain.connect(ctx.destination);
        const t = ctx.currentTime + 0.03;
        this._jouerNote(ctx, gain, 440.00, t, 0.45, 'sine', 0.30);
        this._jouerNote(ctx, gain, 392.00, t + 0.38, 0.65, 'sine', 0.25);
        setTimeout(() => {
          try { gain.disconnect(); } catch (e) { /* noop */ }
        }, 1300);
        return true;
      });
    },

    /* Rappel doux pour l'heure du coucher : 3 notes descendantes apaisantes */
    jouerRappelCoucher(volume) {
      return this.deverrouiller().then((ok) => {
        if (!ok || !this.contexte || this.contexte.state !== 'running') return false;
        const ctx = this.contexte;
        const gain = ctx.createGain();
        const niveau = Math.max(0.03, this._intensite(volume) * 0.45);
        gain.gain.setValueAtTime(niveau, ctx.currentTime);
        gain.connect(ctx.destination);
        const t = ctx.currentTime + 0.03;
        this._jouerNote(ctx, gain, 523.25, t, 0.45, 'sine', 0.36);
        this._jouerNote(ctx, gain, 440.00, t + 0.35, 0.45, 'sine', 0.32);
        this._jouerNote(ctx, gain, 349.23, t + 0.70, 0.75, 'sine', 0.28);
        setTimeout(() => {
          try { gain.disconnect(); } catch (e) { /* noop */ }
        }, 1700);
        return true;
      });
    },

    arreter() {
      this.enCours = false;
      clearTimeout(this.minuteurBoucle);
      clearTimeout(this.minuteurSecurite);
      clearInterval(this.minuteurVibration);
      this.minuteurBoucle = null;
      this.minuteurSecurite = null;
      this.minuteurVibration = null;

      this.oscillateursActifs.forEach((osc) => {
        try { osc.stop(); } catch (e) { /* déjà arrêté */ }
      });
      this.oscillateursActifs.clear();

      if (this.sourcePerso) {
        try { this.sourcePerso.stop(); } catch (e) { /* déjà arrêté */ }
        try { this.sourcePerso.disconnect(); } catch (e) { /* noop */ }
        this.sourcePerso = null;
      }

      if (this.gainPrincipal) {
        try { this.gainPrincipal.disconnect(); } catch (e) { /* noop */ }
        this.gainPrincipal = null;
      }

      if (this.vibrationsPossibles()) {
        try { navigator.vibrate(0); } catch (e) { /* noop */ }
      }
    },

    vibrationsPossibles() {
      return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    },

    vibrer(motif, actif) {
      if (!actif || !this.vibrationsPossibles()) return false;
      try {
        return navigator.vibrate(motif);
      } catch (e) {
        return false;
      }
    }
  };

  document.addEventListener('pointerup', () => { AudioOmni.deverrouiller(); }, { passive: true });
  document.addEventListener('keydown', () => { AudioOmni.deverrouiller(); });

  root.AudioOmni = AudioOmni;
}(typeof window !== 'undefined' ? window : globalThis));
