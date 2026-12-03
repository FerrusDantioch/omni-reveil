/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — ui-sommeil.js
   Gestion des plages de sommeil multi-profils :
   - Frise hebdomadaire avec détection et explication des chevauchements.
   - Calcul automatique coucher + durée -> lever (passage minuit inclus).
   - Ajustement manuel du lever avec mise à jour de durée ou re-synchro.
   - Distinction comportement coucher (rappel doux) vs lever (alarme).
   ============================================================ */
(function (root) {
  'use strict';

  const Moteur = root.MoteurHoraire;
  const O = root.OutilsOmni;

  let callbacks = {
    obtenirProfils: () => [],
    obtenirReglages: () => ({}),
    surEnregistrer: () => {},
    surBasculerActif: () => {},
    surBasculerPrioritaire: () => {},
    surSauter: () => {},
    surAnnulerSaut: () => {},
    surSupprimer: () => {},
    surTesterSon: () => {}
  };

  let editionId = null;
  let dureeEdit = 450;
  let leverManuelEdit = false;
  let joursSelectionnes = [1, 2, 3, 4, 5];

  function lireSwitch(el) {
    return Boolean(el && el.getAttribute('aria-checked') === 'true');
  }

  function poserSwitch(el, val) {
    if (el) el.setAttribute('aria-checked', val ? 'true' : 'false');
  }

  function rendreFriseSemaine(profils) {
    const grille = O.$('#sommeil-semaine');
    const note = O.$('#sommeil-chevauchement-note');
    if (!grille || !note) return;

    const semaine = Moteur.resoudreSemaineSommeil(profils);
    grille.textContent = '';
    const conflits = [];
    const maintenant = new Date();
    const datesParJour = {};
    for (let d = 0; d < 7; d++) {
      const ref = Moteur.construireDateLocale(maintenant, d, 12, 0);
      datesParJour[Moteur.jourIsoDepuisDate(ref)] = Moteur.cleDateLocale(ref);
    }

    for (let i = 0; i < semaine.length; i++) {
      const item = semaine[i];
      const g = item.gagnant;
      const estSaute = Boolean(g && g.sauterDate && g.sauterDate === datesParJour[item.jourIso]);
      const cell = O.creerEl('div', {
        className: 'frise-jour',
        dataset: {
          actif: g ? 'true' : 'false',
          chevauche: item.chevauchement ? 'true' : 'false',
          saute: estSaute ? 'true' : 'false'
        }
      }, [
        O.creerEl('span', { className: 'frise-jour-nom', textContent: item.jour.court }),
        O.creerEl('span', {
          className: 'frise-jour-heure',
          textContent: g ? (estSaute ? 'Passé' : Moteur.formaterHeure(g.leverH, g.leverM)) : '—'
        }),
        O.creerEl('span', {
          className: 'frise-jour-profil',
          textContent: g ? g.nom : 'Repos libre',
          title: g ? g.nom : 'Aucun profil actif'
        })
      ]);
      grille.appendChild(cell);

      if (item.chevauchement && g) {
        const raisonTxt = item.raisonPriorite === 'prioritaire'
          ? 'marqué prioritaire'
          : 'activé le plus récemment';
        conflits.push(item.jour.court + ' : « ' + g.nom + ' » (' + raisonTxt + ')');
      }
    }

    if (conflits.length > 0) {
      note.textContent = 'Chevauchement détecté — profil retenu : ' + conflits.join(' · ') + '.';
      note.hidden = false;
    } else {
      note.hidden = true;
      note.textContent = '';
    }
  }

  function rendreListe() {
    const profils = callbacks.obtenirProfils();
    rendreFriseSemaine(profils);

    const ul = O.$('#liste-profils');
    const vide = O.$('#profils-vide');
    if (!ul || !vide) return;

    ul.textContent = '';
    vide.hidden = profils.length > 0;
    const maintenant = new Date();
    const aujIso = Moteur.cleDateLocale(maintenant);

    for (let i = 0; i < profils.length; i++) {
      const p = profils[i];
      const dureeEff = Moteur.calculerDureeEffective(p);
      const passeMinuit = Moteur.coucherEstLaVeille(p);
      const infoSon = Moteur.SONNERIES_INFOS[p.sonnerie] || Moteur.SONNERIES_INFOS.aube;
      const infoDefi = (p.defi && p.defi !== 'aucun') ? Moteur.DEFIS_INFOS[p.defi] : null;
      const sautActif = Boolean(p.actif && p.sauterDate && p.sauterDate >= aujIso);
      const prochaineDate = (!sautActif && p.actif)
        ? Moteur.calculerProchaineDateLeverProfil(profils, p.id, maintenant)
        : null;

      const switchActif = O.creerEl('button', {
        type: 'button',
        className: 'switch',
        role: 'switch',
        'aria-checked': p.actif ? 'true' : 'false',
        'aria-label': (p.actif ? 'Désactiver le profil ' : 'Activer le profil ') + p.nom
      });
      switchActif.addEventListener('click', () => callbacks.surBasculerActif(p.id));

      const tete = O.creerEl('div', { className: 'carte-tete' }, [
        O.creerEl('div', null, [
          O.creerEl('p', { className: 'titre-element', textContent: p.nom }),
          O.creerEl('p', { className: 'aide', textContent: Moteur.formaterResumeJours(p.jours) })
        ]),
        switchActif
      ]);

      const plage = O.creerEl('div', { className: 'sommeil-plage' }, [
        O.creerEl('div', { className: 'sommeil-plage-item' }, [
          O.creerEl('span', { className: 'etiquette', textContent: 'Coucher' }),
          O.creerEl('span', {
            className: 'sommeil-plage-val',
            textContent: Moteur.formaterHeure(p.coucherH, p.coucherM)
          })
        ]),
        O.creerEl('div', { className: 'sommeil-plage-item' }, [
          O.creerEl('span', { className: 'etiquette', textContent: 'Sommeil' }),
          O.creerEl('span', {
            className: 'sommeil-plage-val',
            textContent: Moteur.formaterDureeMinutes(dureeEff)
          })
        ]),
        O.creerEl('div', { className: 'sommeil-plage-item' }, [
          O.creerEl('span', { className: 'etiquette', textContent: passeMinuit ? 'Lever (J+1)' : 'Lever' }),
          O.creerEl('span', {
            className: 'sommeil-plage-val',
            textContent: Moteur.formaterHeure(p.leverH, p.leverM)
          })
        ])
      ]);

      const badges = O.creerEl('ul', { className: 'badges-liste' }, [
        p.prioritaire ? O.creerEl('li', { className: 'badge badge-or', textContent: 'Prioritaire' }) : null,
        sautActif ? O.creerEl('li', { className: 'badge badge-bleu', textContent: 'Nuit du ' + Moteur.formaterDateCourteFr(p.sauterDate) + ' passée' }) : null,
        p.rappelCoucher ? O.creerEl('li', { className: 'badge badge-bleu', textContent: 'Rappel coucher' }) : null,
        (p.rappelCoucher && p.preRappelMin > 0) ? O.creerEl('li', { className: 'badge badge-bleu', textContent: 'Pré-rappel −' + p.preRappelMin + ' min' }) : null,
        p.alarmeLever ? O.creerEl('li', { className: 'badge badge-or', textContent: 'Alarme lever (' + infoSon.nom + ')' }) : null,
        infoDefi ? O.creerEl('li', { className: 'badge badge-or', textContent: infoDefi.nom }) : null,
        p.leverManuel ? O.creerEl('li', { className: 'badge', textContent: 'Lever ajusté' }) : null
      ]);

      let btnSaut = null;
      if (sautActif) {
        btnSaut = O.creerEl('button', {
          type: 'button',
          className: 'bouton bouton-petit',
          textContent: 'Annuler le saut'
        });
        btnSaut.addEventListener('click', () => callbacks.surAnnulerSaut(p.id));
      } else if (prochaineDate) {
        btnSaut = O.creerEl('button', {
          type: 'button',
          className: 'bouton bouton-petit',
          textContent: 'Passer le prochain'
        });
        btnSaut.addEventListener('click', () => callbacks.surSauter(p.id, prochaineDate));
      }

      const btnPriorite = O.creerEl('button', {
        type: 'button',
        className: 'bouton bouton-petit',
        'aria-pressed': p.prioritaire ? 'true' : 'false',
        textContent: p.prioritaire ? 'Prioritaire ★' : 'Rendre prioritaire'
      });
      btnPriorite.addEventListener('click', () => callbacks.surBasculerPrioritaire(p.id));

      const btnModifier = O.creerEl('button', {
        type: 'button',
        className: 'bouton bouton-petit',
        textContent: 'Modifier'
      });
      btnModifier.addEventListener('click', () => ouvrirModale(p.id, btnModifier));

      const btnSupprimer = O.creerEl('button', {
        type: 'button',
        className: 'bouton bouton-petit bouton-danger',
        textContent: 'Supprimer',
        'aria-label': 'Supprimer le profil ' + p.nom
      });
      btnSupprimer.addEventListener('click', () => {
        O.armerBouton(btnSupprimer, 'Confirmer ?', () => callbacks.surSupprimer(p.id));
      });

      const pied = O.creerEl('div', { className: 'carte-pied' }, [
        O.creerEl('div', { className: 'rangee-actions' }, [btnPriorite, btnSaut]),
        O.creerEl('div', { className: 'rangee-actions' }, [btnModifier, btnSupprimer])
      ]);

      const li = O.creerEl('li', {
        className: 'carte carte-bleu carte-element',
        dataset: { actif: p.actif ? 'true' : 'false' }
      }, [tete, plage, badges, pied]);

      ul.appendChild(li);
    }
  }

  function rendreBoutonsJours() {
    const conteneur = O.$('#sommeil-jours');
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

  function lireHeureChamp(selecteur) {
    const val = O.$(selecteur).value;
    const m = /^(\d{2}):(\d{2})$/.exec(val || '');
    if (!m) return null;
    const h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return { h: h, m: min };
  }

  function actualiserApercuCalcul() {
    O.ecrireTexte(O.$('#sommeil-duree-texte'), Moteur.formaterDureeMinutes(dureeEdit));
    const coucher = lireHeureChamp('#sommeil-coucher-input');
    const statutEl = O.$('#sommeil-lever-statut');
    const actionsEl = O.$('#sommeil-lever-actions');

    if (!coucher) {
      O.ecrireTexte(statutEl, 'Choisis une heure de coucher valide.');
      actionsEl.hidden = true;
      return;
    }

    if (!leverManuelEdit) {
      const calc = Moteur.calculerHeureLever(coucher.h, coucher.m, dureeEdit);
      O.$('#sommeil-lever-input').value = Moteur.formaterHeure(calc.leverH, calc.leverM);
      O.ecrireTexte(
        statutEl,
        calc.passeMinuit
          ? 'Lever calculé pour le lendemain (+ passage à minuit).'
          : 'Lever calculé pour le même jour.'
      );
      actionsEl.hidden = true;
      return;
    }

    const lever = lireHeureChamp('#sommeil-lever-input');
    if (!lever) {
      O.ecrireTexte(statutEl, 'Heure de lever manuelle invalide.');
      actionsEl.hidden = false;
      return;
    }

    const dureeEff = Moteur.calculerDureeDepuisCoucherLever(coucher.h, coucher.m, lever.h, lever.m);
    const passeMinuit = (coucher.h * 60 + coucher.m) >= (lever.h * 60 + lever.m);
    O.ecrireTexte(
      statutEl,
      'Lever ajusté manuellement : durée réelle de ' + Moteur.formaterDureeMinutes(dureeEff) +
      (passeMinuit ? ' (passage à minuit).' : ' (même jour).')
    );
    actionsEl.hidden = false;
  }

  function ouvrirModale(id, declencheur) {
    const reglages = callbacks.obtenirReglages();
    const existant = id ? callbacks.obtenirProfils().find((p) => p.id === id) : null;
    editionId = existant ? existant.id : null;

    O.ecrireTexte(O.$('#modale-sommeil-titre'), existant ? 'Modifier le profil de sommeil' : 'Nouveau profil de sommeil');

    O.$('#sommeil-nom-input').value = existant ? existant.nom : '';
    O.$('#sommeil-coucher-input').value = Moteur.formaterHeure(
      existant ? existant.coucherH : 23,
      existant ? existant.coucherM : 0
    );
    dureeEdit = existant ? existant.dureeMin : 450;
    leverManuelEdit = existant ? Boolean(existant.leverManuel) : false;

    if (leverManuelEdit && existant) {
      O.$('#sommeil-lever-input').value = Moteur.formaterHeure(existant.leverH, existant.leverM);
    }

    joursSelectionnes = existant ? existant.jours.slice() : [1, 2, 3, 4, 5];
    rendreBoutonsJours();

    poserSwitch(O.$('#sommeil-rappel-coucher'), existant ? existant.rappelCoucher : true);
    O.$('#sommeil-prerappel-select').value = String(existant ? (existant.preRappelMin || 0) : 0);
    O.$('#sommeil-prerappel-select').disabled = !(existant ? existant.rappelCoucher : true);
    poserSwitch(O.$('#sommeil-alarme-lever'), existant ? existant.alarmeLever : true);
    poserSwitch(O.$('#sommeil-prioritaire'), existant ? existant.prioritaire : false);

    O.$('#sommeil-sonnerie-select').value = existant ? existant.sonnerie : (reglages.sonnerieDefaut || 'aube');
    O.$('#sommeil-snooze-select').value = String(existant ? existant.snoozeMin : (reglages.snoozeDefaut || 5));
    O.$('#sommeil-defi-select').value = existant ? (existant.defi || 'aucun') : (reglages.defiDefaut || 'aucun');
    poserSwitch(O.$('#sommeil-fadein-input'), existant ? existant.fadeIn : reglages.fadeInDefaut !== false);
    poserSwitch(O.$('#sommeil-vibrer-input'), existant ? existant.vibrer : reglages.vibrerDefaut !== false);

    const err = O.$('#sommeil-erreur');
    err.hidden = true;
    err.textContent = '';

    actualiserApercuCalcul();

    O.Modales.ouvrir(O.$('#modale-sommeil'), declencheur, {
      focusInitial: O.$('#sommeil-nom-input')
    });
  }

  function initialiser(opts) {
    callbacks = Object.assign(callbacks, opts || {});

    const btnNouveau = O.$('#btn-nouveau-profil');
    if (btnNouveau) {
      btnNouveau.addEventListener('click', () => ouvrirModale(null, btnNouveau));
    }

    const fermer = () => O.Modales.fermer(O.$('#modale-sommeil'));
    O.$('#btn-sommeil-fermer').addEventListener('click', fermer);
    O.$('#btn-sommeil-annuler').addEventListener('click', fermer);

    O.$('#sommeil-coucher-input').addEventListener('input', actualiserApercuCalcul);

    O.$('#sommeil-duree-presets').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-duree]');
      if (!btn) return;
      dureeEdit = parseInt(btn.dataset.duree, 10) || 480;
      leverManuelEdit = false;
      actualiserApercuCalcul();
    });

    O.$('#btn-duree-moins').addEventListener('click', () => {
      dureeEdit = Math.max(60, dureeEdit - 5);
      leverManuelEdit = false;
      actualiserApercuCalcul();
    });

    O.$('#btn-duree-plus').addEventListener('click', () => {
      dureeEdit = Math.min(1440, dureeEdit + 5);
      leverManuelEdit = false;
      actualiserApercuCalcul();
    });

    O.$('#sommeil-lever-input').addEventListener('input', () => {
      leverManuelEdit = true;
      actualiserApercuCalcul();
    });

    O.$('#btn-sommeil-maj-duree').addEventListener('click', () => {
      const coucher = lireHeureChamp('#sommeil-coucher-input');
      const lever = lireHeureChamp('#sommeil-lever-input');
      if (coucher && lever) {
        dureeEdit = Moteur.calculerDureeDepuisCoucherLever(coucher.h, coucher.m, lever.h, lever.m);
        leverManuelEdit = false;
        actualiserApercuCalcul();
      }
    });

    O.$('#btn-sommeil-resync').addEventListener('click', () => {
      leverManuelEdit = false;
      actualiserApercuCalcul();
    });

    O.$('#sommeil-jours-raccourcis').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sommeil-jours]');
      if (!btn) return;
      switch (btn.dataset.sommeilJours) {
        case 'semaine': joursSelectionnes = [1, 2, 3, 4, 5]; break;
        case 'weekend': joursSelectionnes = [6, 7]; break;
        case 'tous':    joursSelectionnes = [1, 2, 3, 4, 5, 6, 7]; break;
      }
      rendreBoutonsJours();
    });

    [
      '#sommeil-rappel-coucher',
      '#sommeil-alarme-lever',
      '#sommeil-prioritaire',
      '#sommeil-fadein-input',
      '#sommeil-vibrer-input'
    ].forEach((sel) => {
      const sw = O.$(sel);
      sw.addEventListener('click', () => {
        const actif = !lireSwitch(sw);
        poserSwitch(sw, actif);
        if (sel === '#sommeil-rappel-coucher') {
          O.$('#sommeil-prerappel-select').disabled = !actif;
        }
      });
    });

    O.$('#btn-sommeil-tester-son').addEventListener('click', () => {
      callbacks.surTesterSon(O.$('#sommeil-sonnerie-select').value);
    });

    O.$('#form-sommeil').addEventListener('submit', (e) => {
      e.preventDefault();
      const err = O.$('#sommeil-erreur');
      const coucher = lireHeureChamp('#sommeil-coucher-input');
      const lever = lireHeureChamp('#sommeil-lever-input');

      if (!coucher || !lever) {
        err.textContent = 'Vérifie les heures de coucher et de lever (format HH:MM).';
        err.hidden = false;
        return;
      }
      if (joursSelectionnes.length === 0) {
        err.textContent = 'Sélectionne au moins un jour de la semaine pour l’activation automatique.';
        err.hidden = false;
        return;
      }

      const rappelCoucher = lireSwitch(O.$('#sommeil-rappel-coucher'));
      const alarmeLever = lireSwitch(O.$('#sommeil-alarme-lever'));
      if (!rappelCoucher && !alarmeLever) {
        err.textContent = 'Active au moins le rappel doux de coucher ou l’alarme de lever.';
        err.hidden = false;
        return;
      }

      const nom = (O.$('#sommeil-nom-input').value || '').trim().slice(0, 48) || 'Profil de sommeil';
      const existant = editionId ? callbacks.obtenirProfils().find((p) => p.id === editionId) : null;
      callbacks.surEnregistrer({
        id: editionId,
        nom: nom,
        jours: joursSelectionnes.slice(),
        coucherH: coucher.h,
        coucherM: coucher.m,
        dureeMin: dureeEdit,
        leverH: lever.h,
        leverM: lever.m,
        leverManuel: leverManuelEdit,
        actif: true,
        prioritaire: lireSwitch(O.$('#sommeil-prioritaire')),
        activeLe: Date.now(),
        rappelCoucher: rappelCoucher,
        preRappelMin: rappelCoucher ? (parseInt(O.$('#sommeil-prerappel-select').value, 10) || 0) : 0,
        alarmeLever: alarmeLever,
        sonnerie: O.$('#sommeil-sonnerie-select').value,
        snoozeMin: parseInt(O.$('#sommeil-snooze-select').value, 10) || 5,
        defi: O.$('#sommeil-defi-select').value,
        fadeIn: lireSwitch(O.$('#sommeil-fadein-input')),
        vibrer: lireSwitch(O.$('#sommeil-vibrer-input')),
        sauterDate: existant ? existant.sauterDate : null
      });
      fermer();
    });
  }

  root.UiSommeil = {
    initialiser: initialiser,
    rendreListe: rendreListe,
    ouvrirModale: ouvrirModale
  };
}(typeof window !== 'undefined' ? window : globalThis));
