/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — son-perso.js
   Stockage local (IndexedDB) d'une sonnerie personnalisée
   importée depuis l'appareil (100 % hors ligne, max 10 Mo).
   ============================================================ */
(function (root) {
  'use strict';

  const DB_NOM = 'omni-reveil-sons';
  const DB_VERSION = 1;
  const STORE = 'fichiers';
  const CLE_PERSO = 'sonnerie-perso';
  const TAILLE_AUDIO_MAX = 10 * 1024 * 1024;

  function ouvrirDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB indisponible'));
        return;
      }
      const req = indexedDB.open(DB_NOM, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'cle' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Ouverture IndexedDB impossible'));
    });
  }

  function formaterTaille(octets) {
    const n = Number(octets) || 0;
    if (n < 1024) return n + ' o';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' Ko';
    return (n / (1024 * 1024)).toFixed(1).replace('.', ',') + ' Mo';
  }

  const SonPersoOmni = {
    TAILLE_AUDIO_MAX: TAILLE_AUDIO_MAX,
    formaterTaille: formaterTaille,

    disponible() {
      return typeof indexedDB !== 'undefined';
    },

    async chargerComplet() {
      if (!this.disponible()) return null;
      const db = await ouvrirDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(CLE_PERSO);
        req.onsuccess = () => {
          db.close();
          resolve(req.result || null);
        };
        req.onerror = () => {
          db.close();
          reject(req.error || new Error('Lecture impossible'));
        };
      });
    },

    async chargerMeta() {
      const complet = await this.chargerComplet();
      if (!complet) return null;
      return {
        nom: complet.nom || 'Sonnerie locale',
        type: complet.type || '',
        taille: Number(complet.taille) || 0,
        ajouteLe: complet.ajouteLe || ''
      };
    },

    async enregistrer(fichier, validerBufferFn) {
      if (!this.disponible()) {
        throw new Error('IndexedDB n’est pas disponible sur ce navigateur.');
      }
      if (!fichier) {
        throw new Error('Aucun fichier sélectionné.');
      }
      if (fichier.size > TAILLE_AUDIO_MAX) {
        throw new Error('Ce fichier dépasse 10 Mo.');
      }
      const octets = await fichier.arrayBuffer();
      if (typeof validerBufferFn === 'function') {
        await validerBufferFn(octets);
      }

      const entree = {
        cle: CLE_PERSO,
        nom: String(fichier.name || 'Sonnerie').slice(0, 80),
        type: String(fichier.type || ''),
        taille: Number(fichier.size) || octets.byteLength,
        octets: octets,
        ajouteLe: new Date().toISOString()
      };

      const db = await ouvrirDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(entree);
        tx.oncomplete = () => {
          db.close();
          resolve({
            nom: entree.nom,
            type: entree.type,
            taille: entree.taille,
            ajouteLe: entree.ajouteLe
          });
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error || new Error('Enregistrement IndexedDB impossible'));
        };
      });
    },

    async supprimer() {
      if (!this.disponible()) return;
      const db = await ouvrirDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(CLE_PERSO);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error || new Error('Suppression impossible'));
        };
      });
    }
  };

  root.SonPersoOmni = SonPersoOmni;
}(typeof window !== 'undefined' ? window : globalThis));
