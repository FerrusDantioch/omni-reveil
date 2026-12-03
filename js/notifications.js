/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — notifications.js
   Notifications locales (Notification API / Service Worker).
   Distinction nette entre rappel doux de coucher et alarme de lever.
   ============================================================ */
(function (root) {
  'use strict';

  const Moteur = root.MoteurHoraire;

  const NotificationsOmni = {
    supportees() {
      return typeof root.Notification === 'function';
    },

    statut() {
      if (!this.supportees()) return 'indisponible';
      return root.Notification.permission;
    },

    async demanderPermission() {
      if (!this.supportees()) return 'indisponible';
      try {
        return await root.Notification.requestPermission();
      } catch (e) {
        return this.statut();
      }
    },

    async envoyer(options) {
      if (this.statut() !== 'granted') return false;
      const opts = options || {};
      const titre = opts.titre || 'Omni-Réveil';
      const detail = {
        body: opts.corps || '',
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        tag: opts.tag || 'omni-reveil',
        renotify: Boolean(opts.renotify),
        silent: Boolean(opts.silencieuse),
        requireInteraction: Boolean(opts.requireInteraction)
      };

      if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && typeof reg.showNotification === 'function') {
            await reg.showNotification(titre, detail);
            return true;
          }
        } catch (e) {
          /* Repli ci-dessous */
        }
      }

      try {
        const n = new root.Notification(titre, detail);
        n.onclick = () => {
          try { root.focus(); } catch (e) { /* noop */ }
          n.close();
        };
        return true;
      } catch (e) {
        return false;
      }
    },

    notifierPreCoucher(evt) {
      const coucher = Moteur.formaterHeure(evt.coucherPrevuH, evt.coucherPrevuM);
      return this.envoyer({
        titre: 'Coucher dans ' + evt.avanceMin + ' min — ' + evt.libelle,
        corps: 'Prépare-toi doucement : heure du coucher prévue à ' + coucher + '.',
        tag: 'omni-reveil-precoucher',
        silencieuse: true,
        requireInteraction: false,
        renotify: true
      });
    },

    notifierCoucher(evt) {
      const lever = Moteur.formaterHeure(evt.leverPrevuH, evt.leverPrevuM);
      const duree = Moteur.formaterDureeMinutes(evt.dureeMin);
      return this.envoyer({
        titre: 'Heure du coucher — ' + evt.libelle,
        corps: 'Il est ' + Moteur.formaterHeure(evt.heure, evt.minute) + '. Réveil prévu à ' + lever + ' (' + duree + ').',
        tag: 'omni-reveil-coucher',
        silencieuse: true,
        requireInteraction: false,
        renotify: true
      });
    },

    notifierLever(evt) {
      return this.envoyer({
        titre: 'Réveil — ' + Moteur.formaterHeure(evt.heure, evt.minute),
        corps: evt.libelle || 'Il est l’heure de te lever.',
        tag: 'omni-reveil-lever',
        silencieuse: false,
        requireInteraction: true,
        renotify: true
      });
    },

    envoyerTest() {
      return this.envoyer({
        titre: 'Omni-Réveil — Test de notification',
        corps: 'Les notifications locales fonctionnent sur cet appareil.',
        tag: 'omni-reveil-test',
        silencieuse: false,
        requireInteraction: false,
        renotify: true
      });
    }
  };

  root.NotificationsOmni = NotificationsOmni;
}(typeof window !== 'undefined' ? window : globalThis));
