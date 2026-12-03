/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — ecran.js
   Maintien d'écran actif (Screen Wake Lock API), multi-raisons
   ('chevet', 'sonnerie') avec réacquisition au retour à l'onglet.
   ============================================================ */
(function (root) {
  'use strict';

  const EcranOmni = {
    raisons: new Set(),
    verrou: null,
    demandeEnCours: false,
    ecouteurs: [],

    disponible() {
      return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
    },

    actif() {
      return Boolean(this.verrou && !this.verrou.released);
    },

    surChangement(fn) {
      if (typeof fn === 'function') this.ecouteurs.push(fn);
    },

    _notifier() {
      const etat = this.actif();
      for (let i = 0; i < this.ecouteurs.length; i++) {
        try { this.ecouteurs[i](etat); } catch (e) { /* noop */ }
      }
    },

    garder(raison) {
      this.raisons.add(raison);
      return this.demander();
    },

    liberer(raison) {
      this.raisons.delete(raison);
      if (this.raisons.size === 0) this.rendre();
    },

    async demander() {
      if (!this.disponible() || this.verrou || this.demandeEnCours) return this.actif();
      if (document.visibilityState !== 'visible') return false;
      this.demandeEnCours = true;
      try {
        const verrou = await navigator.wakeLock.request('screen');
        this.verrou = verrou;
        verrou.addEventListener('release', () => {
          if (this.verrou === verrou) {
            this.verrou = null;
            this._notifier();
          }
        });
        if (this.raisons.size === 0) {
          this.rendre();
        } else {
          this._notifier();
        }
        return this.actif();
      } catch (e) {
        this._notifier();
        return false;
      } finally {
        this.demandeEnCours = false;
      }
    },

    rendre() {
      if (this.verrou) {
        const v = this.verrou;
        this.verrou = null;
        v.release().catch(() => {});
        this._notifier();
      }
    }
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && EcranOmni.raisons.size > 0) {
      EcranOmni.demander();
    }
  });

  root.EcranOmni = EcranOmni;
}(typeof window !== 'undefined' ? window : globalThis));
