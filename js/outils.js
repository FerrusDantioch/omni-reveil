/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — outils.js
   Utilitaires DOM sûrs (zéro innerHTML), mise en forme des dates,
   boutons de confirmation en deux appuis et gestionnaire de modales
   accessibles (piège de focus, touche Échap, restauration du focus).
   ============================================================ */
(function (root) {
  'use strict';

  const Moteur = root.MoteurHoraire;

  function $(selecteur, racine) {
    return (racine || document).querySelector(selecteur);
  }

  function $$(selecteur, racine) {
    return Array.from((racine || document).querySelectorAll(selecteur));
  }

  function creerEl(tag, attrs, enfants) {
    const el = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      const cles = Object.keys(attrs);
      for (let i = 0; i < cles.length; i++) {
        const k = cles[i];
        const v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'className') {
          el.className = v;
        } else if (k === 'textContent') {
          el.textContent = v;
        } else if (k === 'dataset' && typeof v === 'object') {
          const dKeys = Object.keys(v);
          for (let j = 0; j < dKeys.length; j++) {
            el.dataset[dKeys[j]] = v[dKeys[j]];
          }
        } else if (v === true) {
          el.setAttribute(k, '');
        } else {
          el.setAttribute(k, String(v));
        }
      }
    }
    if (Array.isArray(enfants)) {
      for (let i = 0; i < enfants.length; i++) {
        const enfant = enfants[i];
        if (enfant === null || enfant === undefined || enfant === false) continue;
        if (typeof enfant === 'string' || typeof enfant === 'number') {
          el.appendChild(document.createTextNode(String(enfant)));
        } else {
          el.appendChild(enfant);
        }
      }
    }
    return el;
  }

  function ecrireTexte(el, texte) {
    if (el && el.textContent !== texte) el.textContent = texte;
  }

  let minuteurAnnonce = null;
  function annoncer(texte) {
    const zone = document.getElementById('annonce');
    if (!zone) return;
    clearTimeout(minuteurAnnonce);
    zone.textContent = '';
    minuteurAnnonce = setTimeout(() => {
      zone.textContent = texte;
    }, 60);
  }

  /* Confirmation en deux appuis pour les actions destructives */
  function armerBouton(bouton, texteArme, action) {
    if (!bouton.classList.contains('arme')) {
      bouton.classList.add('arme');
      bouton.dataset.texteOriginal = bouton.textContent;
      bouton.textContent = texteArme;
      if (bouton.hasAttribute('aria-label')) {
        bouton.dataset.ariaOriginal = bouton.getAttribute('aria-label');
        bouton.setAttribute('aria-label', texteArme);
      }
      clearTimeout(bouton._minuteurArme);
      bouton._minuteurArme = setTimeout(() => desarmerBouton(bouton), 4000);
      return;
    }
    desarmerBouton(bouton);
    action();
  }

  function desarmerBouton(bouton) {
    clearTimeout(bouton._minuteurArme);
    bouton.classList.remove('arme');
    if (bouton.dataset.texteOriginal) {
      bouton.textContent = bouton.dataset.texteOriginal;
      delete bouton.dataset.texteOriginal;
    }
    if (bouton.dataset.ariaOriginal) {
      bouton.setAttribute('aria-label', bouton.dataset.ariaOriginal);
      delete bouton.dataset.ariaOriginal;
    }
  }

  const JOURS_FR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const MOIS_FR = [
    'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
    'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'
  ];

  function formaterDateFr(date) {
    return (
      JOURS_FR[date.getDay()] + ' ' +
      date.getDate() + ' ' +
      MOIS_FR[date.getMonth()] + ' ' +
      date.getFullYear()
    );
  }

  function formaterJourCourt(dateCible, maintenant) {
    const ref = maintenant instanceof Date ? maintenant : new Date(maintenant);
    const auj = Moteur.cleDateLocale(ref);
    const demDate = Moteur.construireDateLocale(ref, 1, 12, 0);
    const dem = Moteur.cleDateLocale(demDate);
    const cible = Moteur.cleDateLocale(dateCible);
    if (cible === auj) return 'Aujourd’hui';
    if (cible === dem) return 'Demain';
    const jourIso = Moteur.jourIsoDepuisDate(dateCible);
    return Moteur.infoJourIso(jourIso).nom;
  }

  /* ---------- Modales accessibles ---------- */

  const pileModales = [];

  function elementsFocusables(conteneur) {
    return $$(
      'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      conteneur
    ).filter((el) => !el.hidden && el.offsetParent !== null);
  }

  const Modales = {
    ouvrir(el, declencheur, options) {
      if (!el) return;
      const opts = options || {};
      const existante = pileModales.find((m) => m.el === el);
      if (!existante) {
        pileModales.push({
          el: el,
          declencheur: declencheur || document.activeElement,
          echapAutorise: opts.echapAutorise !== false,
          surFermeture: opts.surFermeture || null
        });
      }
      el.hidden = false;
      const panneau = $('.modale-panneau, .sonnerie-carte, .chevet-contenu', el) || el;
      const focusables = elementsFocusables(panneau);
      const cibleInitiale = opts.focusInitial || focusables[0] || panneau;
      if (cibleInitiale && typeof cibleInitiale.focus === 'function') {
        requestAnimationFrame(() => cibleInitiale.focus({ preventScroll: true }));
      }
    },

    fermer(el) {
      const idx = pileModales.findIndex((m) => m.el === el);
      const entree = idx >= 0 ? pileModales.splice(idx, 1)[0] : null;
      if (el) el.hidden = true;
      if (entree && typeof entree.surFermeture === 'function') {
        entree.surFermeture();
      }
      if (pileModales.length > 0) {
        const dessus = pileModales[pileModales.length - 1];
        const focusables = elementsFocusables(dessus.el);
        if (focusables[0]) focusables[0].focus({ preventScroll: true });
      } else if (entree && entree.declencheur && typeof entree.declencheur.focus === 'function') {
        entree.declencheur.focus({ preventScroll: true });
      }
    },

    active() {
      return pileModales.length > 0 ? pileModales[pileModales.length - 1] : null;
    }
  };

  document.addEventListener('keydown', (e) => {
    const active = Modales.active();
    if (!active) return;

    if (e.key === 'Escape') {
      if (active.echapAutorise) {
        e.preventDefault();
        Modales.fermer(active.el);
      }
      return;
    }

    if (e.key === 'Tab') {
      const focusables = elementsFocusables(active.el);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const premier = focusables[0];
      const dernier = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === premier) {
        e.preventDefault();
        dernier.focus();
      } else if (!e.shiftKey && document.activeElement === dernier) {
        e.preventDefault();
        premier.focus();
      }
    }
  });

  root.OutilsOmni = {
    $: $,
    $$: $$,
    creerEl: creerEl,
    ecrireTexte: ecrireTexte,
    annoncer: annoncer,
    armerBouton: armerBouton,
    desarmerBouton: desarmerBouton,
    formaterDateFr: formaterDateFr,
    formaterJourCourt: formaterJourCourt,
    Modales: Modales
  };
}(typeof window !== 'undefined' ? window : globalThis));
