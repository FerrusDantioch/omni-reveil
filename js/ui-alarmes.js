/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — ui-alarmes.js
   Interface des alarmes classiques : liste, bascule rapide,
   création/édition en modale, raccourcis jours et suppression
   sécurisée en deux appuis. Zéro innerHTML.
   ============================================================ */
(function (root) {
  'use strict';

  const Moteur = root.MoteurHoraire;
  const O = root.OutilsOmni;

  let callbacks = {
    obtenirAlarmes: () => [],
    obtenirReglages: () => ({}),
    surEnregistrer: () => {},
    surBasculer: () => {},
    surSupprimer: () => {},
    surSauter: () => {},
    surAnnulerSaut: () => {},
    surSieste: () => {},
    surTesterSon: () => {}
  };

  let editionId = null;
  let joursSelectionnes = [];

  function rendreListe() {
    const ul = O.$('#liste-alarmes');
    const vide = O.$('#alarmes-vide');
    if (!ul || !vide) return;

    const alarmes = callbacks.obtenirAlarmes().slice().sort((a, b) => {
      if (a.heure !== b.heure) return a.heure - b.heure;
      if (a.minute !== b.minute) return a.minute - b.minute;
      return a.libelle.localeCompare(b.libelle, 'fr');
    });

    ul.textContent = '';
    vide.hidden = alarmes.length > 0;
    const maintenant = new Date();
    const aujIso = Moteur.cleDateLocale(maintenant);

    for (let i = 0; i < alarmes.length; i++) {
      const a = alarmes[i];
      const prochaine = Moteur.calculerProchaineAlarmeClassique(a, maintenant);
      const prochaineSansSaut = a.jours.length > 0
        ? Moteur.calculerProchaineAlarmeClassique(a, maintenant, { ignorerSaut: true })
        : null;
      const sautActif = Boolean(a.active && a.sauterDate && a.sauterDate >= aujIso);
      const resumeJours = Moteur.formaterResumeJours(a.jours);
      const infoSon = Moteur.SONNERIES_INFOS[a.sonnerie] || Moteur.SONNERIES_INFOS.aube;
      const infoDefi = (a.defi && a.defi !== 'aucun') ? Moteur.DEFIS_INFOS[a.defi] : null;

      const switchBtn = O.creerEl('button', {
        type: 'button',
        className: 'switch',
        role: 'switch',
        'aria-checked': a.active ? 'true' : 'false',
        'aria-label': (a.active ? 'Désactiver ' : 'Activer ') + a.libelle
      });
      switchBtn.addEventListener('click', () => callbacks.surBasculer(a.id));

      const detailProchaine = a.active && prochaine
        ? O.formaterJourCourt(prochaine.date, maintenant) + ' · ' + Moteur.formaterCompteARebours(prochaine.ts - maintenant.getTime())
        : 'Désactivée';

      const tete = O.creerEl('div', { className: 'carte-tete' }, [
        O.creerEl('div', null, [
          O.creerEl('p', { className: 'heure-element', textContent: Moteur.formaterHeure(a.heure, a.minute) }),
          O.creerEl('p', { className: 'titre-element', textContent: a.libelle }),
          O.creerEl('p', { className: 'aide', textContent: detailProchaine })
        ]),
        switchBtn
      ]);

      const badges = O.creerEl('ul', { className: 'badges-liste' }, [
        O.creerEl('li', { className: 'badge badge-or', textContent: resumeJours }),
        sautActif ? O.creerEl('li', { className: 'badge badge-bleu', textContent: 'Passée le ' + Moteur.formaterDateCourteFr(a.sauterDate) }) : null,
        O.creerEl('li', { className: 'badge', textContent: infoSon.nom }),
        a.fadeIn ? O.creerEl('li', { className: 'badge', textContent: 'Fade-in' }) : null,
        O.creerEl('li', { className: 'badge', textContent: 'Snooze ' + a.snoozeMin + ' min' }),
        infoDefi ? O.creerEl('li', { className: 'badge badge-or', textContent: infoDefi.nom }) : null
      ]);

      let btnSaut = null;
      if (sautActif) {
        btnSaut = O.creerEl('button', {
          type: 'button',
          className: 'bouton bouton-petit',
          textContent: 'Annuler le saut'
        });
        btnSaut.addEventListener('click', () => callbacks.surAnnulerSaut(a.id));
      } else if (a.active && a.jours.length > 0 && prochaineSansSaut) {
        const dateCible = Moteur.cleDateLocale(prochaineSansSaut.date);
        btnSaut = O.creerEl('button', {
          type: 'button',
          className: 'bouton bouton-petit',
          textContent: 'Passer la prochaine'
        });
        btnSaut.addEventListener('click', () => callbacks.surSauter(a.id, dateCible));
      }

      const btnModifier = O.creerEl('button', {
        type: 'button',
        className: 'bouton bouton-petit',
        textContent: 'Modifier'
      });
      btnModifier.addEventListener('click', () => ouvrirModale(a.id, btnModifier));

      const btnSupprimer = O.creerEl('button', {
        type: 'button',
        className: 'bouton bouton-petit bouton-danger',
        textContent: 'Supprimer',
        'aria-label': 'Supprimer l’alarme ' + a.libelle
      });
      btnSupprimer.addEventListener('click', () => {
        O.armerBouton(btnSupprimer, 'Confirmer ?', () => callbacks.surSupprimer(a.id));
      });

      const pied = O.creerEl('div', { className: 'carte-pied' }, [
        O.creerEl('span', { className: 'aide', textContent: a.vibrer ? 'Son + vibration' : 'Son seul' }),
        O.creerEl('div', { className: 'rangee-actions' }, [btnSaut, btnModifier, btnSupprimer])
      ]);

      const li = O.creerEl('li', {
        className: 'carte carte-or carte-element',
        dataset: { actif: a.active ? 'true' : 'false' }
      }, [tete, badges, pied]);

      ul.appendChild(li);
    }
  }

  function rendreBoutonsJours() {
    const conteneur = O.$('#alarme-jours');
    if (!conteneur) return;
    conteneur.textContent = '';

    for (let i = 0; i < Moteur.JOURS.length; i++) {
      const j = Moteur.JOURS[i];
      const actif = joursSelectionnes.includes(j.id);
      const btn = O.creerEl('button', {
        type: 'button',
        className: 'jour-btn',
        'aria-pressed': actif ? 'true' : 'false',
        'aria-label': j.nom,
        textContent: j.court
      });
      btn.addEventListener('click', () => {
        if (joursSelectionnes.includes(j.id)) {
          joursSelectionnes = joursSelectionnes.filter((x) => x !== j.id);
        } else {
          joursSelectionnes = Moteur.normaliserJours(joursSelectionnes.concat([j.id]));
        }
        rendreBoutonsJours();
      });
      conteneur.appendChild(btn);
    }
  }

  function lireSwitch(el) {
    return Boolean(el && el.getAttribute('aria-checked') === 'true');
  }

  function poserSwitch(el, val) {
    if (el) el.setAttribute('aria-checked', val ? 'true' : 'false');
  }

  function ouvrirModale(id, declencheur) {
    const reglages = callbacks.obtenirReglages();
    const existante = id ? callbacks.obtenirAlarmes().find((a) => a.id === id) : null;
    editionId = existante ? existante.id : null;

    O.ecrireTexte(O.$('#modale-alarme-titre'), existante ? 'Modifier l’alarme' : 'Nouvelle alarme');

    const h = existante ? existante.heure : 7;
    const m = existante ? existante.minute : 0;
    O.$('#alarme-heure-input').value = Moteur.formaterHeure(h, m);
    O.$('#alarme-libelle-input').value = existante ? existante.libelle : '';
    O.$('#alarme-sonnerie-select').value = existante ? existante.sonnerie : (reglages.sonnerieDefaut || 'aube');
    O.$('#alarme-snooze-select').value = String(existante ? existante.snoozeMin : (reglages.snoozeDefaut || 5));
    O.$('#alarme-defi-select').value = existante ? (existante.defi || 'aucun') : (reglages.defiDefaut || 'aucun');
    poserSwitch(O.$('#alarme-fadein-input'), existante ? existante.fadeIn : reglages.fadeInDefaut !== false);
    poserSwitch(O.$('#alarme-vibrer-input'), existante ? existante.vibrer : reglages.vibrerDefaut !== false);

    joursSelectionnes = existante ? existante.jours.slice() : [1, 2, 3, 4, 5];
    rendreBoutonsJours();

    const err = O.$('#alarme-erreur');
    err.hidden = true;
    err.textContent = '';

    O.Modales.ouvrir(O.$('#modale-alarme'), declencheur, {
      focusInitial: O.$('#alarme-heure-input')
    });
  }

  function initialiser(opts) {
    callbacks = Object.assign(callbacks, opts || {});

    const btnNouvelle = O.$('#btn-nouvelle-alarme');
    if (btnNouvelle) {
      btnNouvelle.addEventListener('click', () => ouvrirModale(null, btnNouvelle));
    }

    const siesteBloc = O.$('#sieste-raccourcis');
    if (siesteBloc) {
      siesteBloc.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-sieste]');
        if (!btn) return;
        const minutes = parseInt(btn.dataset.sieste, 10) || 20;
        callbacks.surSieste(minutes);
      });
    }

    const fermer = () => O.Modales.fermer(O.$('#modale-alarme'));
    O.$('#btn-alarme-fermer').addEventListener('click', fermer);
    O.$('#btn-alarme-annuler').addEventListener('click', fermer);

    [O.$('#alarme-fadein-input'), O.$('#alarme-vibrer-input')].forEach((sw) => {
      sw.addEventListener('click', () => poserSwitch(sw, !lireSwitch(sw)));
    });

    O.$('#alarme-jours-raccourcis').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-jours-preset]');
      if (!btn) return;
      switch (btn.dataset.joursPreset) {
        case 'aucun':   joursSelectionnes = []; break;
        case 'semaine': joursSelectionnes = [1, 2, 3, 4, 5]; break;
        case 'weekend': joursSelectionnes = [6, 7]; break;
        case 'tous':    joursSelectionnes = [1, 2, 3, 4, 5, 6, 7]; break;
      }
      rendreBoutonsJours();
    });

    O.$('#btn-alarme-tester-son').addEventListener('click', () => {
      callbacks.surTesterSon(O.$('#alarme-sonnerie-select').value);
    });

    O.$('#form-alarme').addEventListener('submit', (e) => {
      e.preventDefault();
      const err = O.$('#alarme-erreur');
      const heureTxt = O.$('#alarme-heure-input').value;
      const morceaux = /^(\d{2}):(\d{2})$/.exec(heureTxt || '');
      if (!morceaux) {
        err.textContent = 'Choisis une heure valide (HH:MM).';
        err.hidden = false;
        return;
      }
      const heure = parseInt(morceaux[1], 10);
      const minute = parseInt(morceaux[2], 10);
      if (heure < 0 || heure > 23 || minute < 0 || minute > 59) {
        err.textContent = 'Heure hors limites.';
        err.hidden = false;
        return;
      }

      const libelle = (O.$('#alarme-libelle-input').value || '').trim().slice(0, 48) || 'Alarme';
      const existante = editionId ? callbacks.obtenirAlarmes().find((a) => a.id === editionId) : null;
      callbacks.surEnregistrer({
        id: editionId,
        libelle: libelle,
        heure: heure,
        minute: minute,
        jours: joursSelectionnes.slice(),
        active: true,
        sonnerie: O.$('#alarme-sonnerie-select').value,
        snoozeMin: parseInt(O.$('#alarme-snooze-select').value, 10) || 5,
        defi: O.$('#alarme-defi-select').value,
        fadeIn: lireSwitch(O.$('#alarme-fadein-input')),
        vibrer: lireSwitch(O.$('#alarme-vibrer-input')),
        sauterDate: existante ? existante.sauterDate : null
      });
      fermer();
    });
  }

  root.UiAlarmes = {
    initialiser: initialiser,
    rendreListe: rendreListe,
    ouvrirModale: ouvrirModale
  };
}(typeof window !== 'undefined' ? window : globalThis));
