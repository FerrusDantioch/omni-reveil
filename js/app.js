/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — app.js
   Orchestrateur principal :
   - État local persistant, horloge temps réel basée sur Date.now().
   - Déclenchement distinct coucher (rappel doux) vs lever (alarme).
   - Écran de sonnerie plein écran (Arrêter / Snooze).
   - Onglets, réglages, portabilité JSON et mises à jour Service Worker.
   ============================================================ */
(function (root) {
  'use strict';

  const VERSION = '1.1.0';
  const DUREE_MAINTIEN_MS = 2000;
  const Moteur = root.MoteurHoraire;
  const Stock = root.StockageOmni;
  const SonPerso = root.SonPersoOmni;
  const O = root.OutilsOmni;
  const Audio = root.AudioOmni;
  const Ecran = root.EcranOmni;
  const Notif = root.NotificationsOmni;

  let etat = {
    alarmes: [],
    profils: [],
    reglages: Stock.REGLAGES_DEFAUT,
    snoozes: [],
    declenches: {}
  };

  let sonnerieActive = null;
  let ongletActif = 'alarmes';
  let derniereMinuteAffichee = '';
  let derniereDatePurge = '';
  let defiCalculActuel = null;
  let minuteurMaintien = null;
  let debutMaintien = 0;
  let metaSonPerso = null;

  /* ---------- Mises à jour Service Worker ---------- */

  const MiseAJour = {
    inscription: null,
    demandee: false,
    repoussee: false,

    surveiller(inscription) {
      this.inscription = inscription;
      this.majBandeau();
      inscription.addEventListener('updatefound', () => {
        const nouveau = inscription.installing;
        if (!nouveau) return;
        nouveau.addEventListener('statechange', () => {
          if (nouveau.state === 'installed') this.majBandeau();
        });
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          inscription.update().catch(() => {});
        }
      });
    },

    prete() {
      return Boolean(
        this.inscription &&
        this.inscription.waiting &&
        navigator.serviceWorker &&
        navigator.serviceWorker.controller
      );
    },

    majBandeau() {
      const occupe = Boolean(sonnerieActive) || root.UiChevet.estOuvert();
      const bandeau = O.$('#bandeau-mise-a-jour');
      if (bandeau) bandeau.hidden = !this.prete() || this.repoussee || occupe;
    },

    appliquer(bouton) {
      if (!this.prete()) return;
      this.demandee = true;
      if (bouton) {
        bouton.disabled = true;
        O.ecrireTexte(bouton, 'Mise à jour…');
      }
      this.inscription.waiting.postMessage({ type: 'activer' });
    },

    repousser() {
      this.repoussee = true;
      this.majBandeau();
      O.annoncer('Mise à jour reportée à la prochaine ouverture.');
    },

    verifierManuellement() {
      const statut = O.$('#apropos-maj-statut');
      if (!this.inscription) {
        O.ecrireTexte(statut, 'Service Worker non disponible sur cette adresse.');
        return;
      }
      O.ecrireTexte(statut, 'Vérification…');
      this.inscription.update()
        .then(() => {
          this.repoussee = false;
          this.majBandeau();
          if (this.prete()) {
            O.ecrireTexte(statut, 'Nouvelle version prête ! Utilise le bandeau « Mettre à jour ».');
          } else {
            O.ecrireTexte(statut, 'Tu utilises déjà la dernière version.');
          }
        })
        .catch(() => {
          O.ecrireTexte(statut, 'Impossible de vérifier hors ligne.');
        });
    }
  };

  /* ---------- Résumés & statuts ---------- */

  function actualiserTableauDeBord(maintenant) {
    const now = maintenant || new Date();
    O.ecrireTexte(O.$('#horloge-heure'), Moteur.formaterHeure(now.getHours(), now.getMinutes()));
    O.ecrireTexte(O.$('#horloge-date'), O.formaterDateFr(now));

    const prochaineSonnerie = Moteur.calculerProchaineSonnerie(
      etat.alarmes,
      etat.profils,
      etat.snoozes,
      now
    );

    if (prochaineSonnerie) {
      O.ecrireTexte(
        O.$('#resume-prochaine-sonnerie'),
        Moteur.formaterHeure(prochaineSonnerie.heure, prochaineSonnerie.minute) +
        ' · ' + O.formaterJourCourt(prochaineSonnerie.date, now)
      );
      O.ecrireTexte(
        O.$('#resume-prochaine-sonnerie-detail'),
        prochaineSonnerie.libelle + ' (' + Moteur.formaterCompteARebours(prochaineSonnerie.ts - now.getTime()) + ')'
      );
    } else {
      O.ecrireTexte(O.$('#resume-prochaine-sonnerie'), 'Aucune alarme active');
      O.ecrireTexte(O.$('#resume-prochaine-sonnerie-detail'), 'Active une alarme ou un profil de sommeil.');
    }

    const sommeil = Moteur.calculerProchainsEvenementsSommeil(etat.profils, now);
    if (sommeil.prochainCoucher) {
      const c = sommeil.prochainCoucher;
      O.ecrireTexte(
        O.$('#resume-prochain-coucher'),
        Moteur.formaterHeure(c.heure, c.minute) + ' · ' + O.formaterJourCourt(c.date, now)
      );
      O.ecrireTexte(
        O.$('#resume-prochain-coucher-detail'),
        c.libelle + ' (lever ' + Moteur.formaterHeure(c.leverPrevuH, c.leverPrevuM) + ')'
      );
    } else {
      O.ecrireTexte(O.$('#resume-prochain-coucher'), 'Aucun rappel prévu');
      O.ecrireTexte(O.$('#resume-prochain-coucher-detail'), 'Configure un profil dans l’onglet Sommeil.');
    }

    // Rafraîchit les comptes à rebours dans les listes une fois par minute
    const cleMinute = Moteur.cleDateLocale(now) + ' ' + Moteur.formaterHeure(now.getHours(), now.getMinutes());
    if (cleMinute !== derniereMinuteAffichee) {
      derniereMinuteAffichee = cleMinute;
      root.UiAlarmes.rendreListe();
    }
  }

  function actualiserStatutsSysteme() {
    const piluleAudio = O.$('#statut-audio');
    if (piluleAudio) {
      if (!Audio.supporte()) {
        piluleAudio.dataset.etat = 'alerte';
        O.ecrireTexte(piluleAudio, 'Son : non supporté');
      } else if (Audio.pret()) {
        piluleAudio.dataset.etat = 'ok';
        O.ecrireTexte(piluleAudio, 'Son : prêt (hors ligne)');
      } else {
        piluleAudio.dataset.etat = 'alerte';
        O.ecrireTexte(piluleAudio, 'Son : toucher pour activer');
      }
    }

    const piluleNotif = O.$('#statut-notifications');
    const regNotifEtat = O.$('#reg-notif-etat');
    const btnAutoriser = O.$('#btn-notif-autoriser');
    const btnTesterNotif = O.$('#btn-notif-tester');
    const statut = Notif.statut();

    let texteCourt = 'Notifications : non supportées';
    let texteLong = 'Ce navigateur ne prend pas en charge les notifications locales.';
    let etatPilule = 'alerte';

    if (statut === 'granted') {
      texteCourt = 'Notifications : autorisées';
      texteLong = 'Autorisées : les rappels de coucher et les alertes de lever peuvent s’afficher.';
      etatPilule = 'ok';
    } else if (statut === 'denied') {
      texteCourt = 'Notifications : bloquées';
      texteLong = 'Bloquées dans les paramètres du navigateur. Réactive-les dans les permissions du site.';
    } else if (statut === 'default') {
      texteCourt = 'Notifications : à autoriser';
      texteLong = 'Pas encore autorisées. Clique sur « Autoriser les notifications » pour recevoir les rappels de coucher.';
    }

    if (piluleNotif) {
      piluleNotif.dataset.etat = etatPilule;
      O.ecrireTexte(piluleNotif, texteCourt);
    }
    if (regNotifEtat) O.ecrireTexte(regNotifEtat, texteLong);
    if (btnAutoriser) btnAutoriser.disabled = statut === 'granted' || statut === 'indisponible';
    if (btnTesterNotif) btnTesterNotif.disabled = statut !== 'granted';

    // Avis audio sur l'écran de sonnerie si une alarme sonne avec son bloqué
    const avisSonnerie = O.$('#sonnerie-avis-audio');
    if (avisSonnerie && sonnerieActive) {
      avisSonnerie.hidden = Audio.pret();
    }
  }

  /* ---------- Déclenchement des alarmes & rappels ---------- */

  function nettoyerMaintien() {
    if (minuteurMaintien !== null) {
      clearInterval(minuteurMaintien);
      minuteurMaintien = null;
    }
    debutMaintien = 0;
    const jauge = O.$('#sonnerie-defi-jauge');
    if (jauge) jauge.value = 0;
  }

  function nettoyerDefi() {
    nettoyerMaintien();
    defiCalculActuel = null;
    const appui = O.$('#sonnerie-defi-appui');
    const calcul = O.$('#sonnerie-defi-calcul');
    const err = O.$('#sonnerie-calcul-erreur');
    const champ = O.$('#sonnerie-calcul-input');
    const btnArret = O.$('#btn-sonnerie-arreter');
    if (appui) appui.hidden = true;
    if (calcul) calcul.hidden = true;
    if (err) {
      err.hidden = true;
      err.textContent = '';
    }
    if (champ) champ.value = '';
    if (btnArret) btnArret.hidden = false;
  }

  function declencherPreCoucher(evt) {
    O.ecrireTexte(
      O.$('#bandeau-coucher-titre'),
      'Coucher dans ' + evt.avanceMin + ' min — ' + evt.libelle
    );
    O.ecrireTexte(
      O.$('#bandeau-coucher-detail'),
      'Prépare-toi doucement : coucher prévu à ' +
      Moteur.formaterHeure(evt.coucherPrevuH, evt.coucherPrevuM) +
      ' (lever à ' + Moteur.formaterHeure(evt.leverPrevuH, evt.leverPrevuM) + ').'
    );
    O.$('#bandeau-coucher').hidden = false;
    Audio.jouerPreRappelCoucher(etat.reglages.volume);
    Notif.notifierPreCoucher(evt);
    O.annoncer('Rappel anticipé : coucher dans ' + evt.avanceMin + ' minutes pour ' + evt.libelle);
  }

  function declencherCoucher(evt) {
    O.ecrireTexte(O.$('#bandeau-coucher-titre'), 'Il est ' + Moteur.formaterHeure(evt.heure, evt.minute) + ' — ' + evt.libelle);
    O.ecrireTexte(
      O.$('#bandeau-coucher-detail'),
      'Rappel doux : ton lever est prévu à ' + Moteur.formaterHeure(evt.leverPrevuH, evt.leverPrevuM) +
      ' (' + Moteur.formaterDureeMinutes(evt.dureeMin) + ' de sommeil).'
    );
    O.$('#bandeau-coucher').hidden = false;
    Audio.jouerRappelCoucher(etat.reglages.volume);
    Notif.notifierCoucher(evt);
    O.annoncer('Rappel de coucher : ' + evt.libelle);
  }

  function declencherLever(evt) {
    if (evt.source === 'alarme' && evt.ponctuelle) {
      etat.alarmes = etat.alarmes.map((a) => (a.id === evt.sourceId ? Object.assign({}, a, { active: false }) : a));
      Stock.sauvegarderAlarmes(etat.alarmes);
    } else if (evt.source === 'snooze') {
      etat.snoozes = etat.snoozes.filter((s) => s.id !== evt.sourceId);
      Stock.sauvegarderSnoozes(etat.snoozes);
    }

    nettoyerDefi();
    sonnerieActive = evt;
    MiseAJour.majBandeau();

    const sourceTxt = evt.source === 'sommeil'
      ? 'Réveil — Profil de sommeil'
      : (evt.source === 'snooze' ? 'Répétition (Snooze)' : 'Alarme en cours');

    O.ecrireTexte(O.$('#sonnerie-source'), sourceTxt);
    O.ecrireTexte(O.$('#sonnerie-heure'), Moteur.formaterHeure(evt.heure, evt.minute));
    O.ecrireTexte(O.$('#sonnerie-libelle'), evt.libelle);
    O.ecrireTexte(O.$('#btn-sonnerie-snooze'), 'Snooze (+' + (evt.snoozeMin || 5) + ' min)');

    const modeDefi = evt.defi || 'aucun';
    let focusCible = O.$('#btn-sonnerie-arreter');
    if (modeDefi === 'appui-long') {
      O.$('#btn-sonnerie-arreter').hidden = true;
      O.$('#sonnerie-defi-appui').hidden = false;
      focusCible = O.$('#btn-sonnerie-maintenir');
    } else if (modeDefi === 'calcul') {
      defiCalculActuel = Moteur.genererDefiCalcul();
      O.$('#btn-sonnerie-arreter').hidden = true;
      O.$('#sonnerie-defi-calcul').hidden = false;
      O.ecrireTexte(O.$('#sonnerie-calcul-enonce'), defiCalculActuel.enonce);
      focusCible = O.$('#sonnerie-calcul-input');
    }

    Ecran.garder('sonnerie');
    Audio.demarrerAlarme({
      sonnerie: evt.sonnerie,
      fadeIn: evt.fadeIn,
      vibrer: evt.vibrer,
      volume: etat.reglages.volume
    });
    O.$('#sonnerie-avis-audio').hidden = Audio.pret();

    O.Modales.ouvrir(O.$('#ecran-sonnerie'), document.activeElement, {
      echapAutorise: false,
      focusInitial: focusCible
    });

    Notif.notifierLever(evt);
    root.UiAlarmes.rendreListe();
    actualiserTableauDeBord(new Date());
    O.annoncer('Réveil : ' + evt.libelle + ' à ' + Moteur.formaterHeure(evt.heure, evt.minute));
  }

  function arreterSonnerie() {
    if (!sonnerieActive) return;
    nettoyerDefi();
    Audio.arreter();
    Ecran.liberer('sonnerie');
    sonnerieActive = null;
    O.Modales.fermer(O.$('#ecran-sonnerie'));
    MiseAJour.majBandeau();
    actualiserTableauDeBord(new Date());
    O.annoncer('Alarme arrêtée.');
  }

  function reporterSonnerieSnooze() {
    if (!sonnerieActive) return;
    const evt = sonnerieActive;
    const min = evt.snoozeMin || etat.reglages.snoozeDefaut || 5;
    const cibleTs = Date.now() + min * 60000;

    etat.snoozes.push({
      id: Stock.creerId(),
      sourceId: evt.sourceId,
      libelle: evt.libelle.replace(/\s*\(Snooze\)$/, ''),
      cibleTs: cibleTs,
      sonnerie: evt.sonnerie,
      fadeIn: evt.fadeIn,
      vibrer: evt.vibrer,
      snoozeMin: min,
      defi: evt.defi || 'aucun'
    });
    Stock.sauvegarderSnoozes(etat.snoozes);

    nettoyerDefi();
    Audio.arreter();
    Ecran.liberer('sonnerie');
    sonnerieActive = null;
    O.Modales.fermer(O.$('#ecran-sonnerie'));
    MiseAJour.majBandeau();
    actualiserTableauDeBord(new Date());

    const d = new Date(cibleTs);
    O.annoncer('Alarme reportée de ' + min + ' minutes, à ' + Moteur.formaterHeure(d.getHours(), d.getMinutes()) + '.');
  }

  function verifierHorloge() {
    const maintenant = new Date();
    const aujIso = Moteur.cleDateLocale(maintenant);
    if (derniereDatePurge && derniereDatePurge !== aujIso) {
      etat.alarmes = Moteur.purgerSautsExpires(etat.alarmes, maintenant);
      etat.profils = Moteur.purgerSautsExpires(etat.profils, maintenant);
      Stock.sauvegarderAlarmes(etat.alarmes);
      Stock.sauvegarderProfils(etat.profils);
      root.UiAlarmes.rendreListe();
      root.UiSommeil.rendreListe();
    }
    derniereDatePurge = aujIso;

    actualiserTableauDeBord(maintenant);
    if (root.UiChevet.estOuvert()) root.UiChevet.actualiserHeure();

    const det = Moteur.detecterDeclenchements({
      alarmes: etat.alarmes,
      profils: etat.profils,
      snoozes: etat.snoozes,
      declenches: etat.declenches,
      maintenant: maintenant
    });

    if (det.couchers.length > 0 || det.levers.length > 0) {
      const nowTs = maintenant.getTime();
      for (let i = 0; i < det.couchers.length; i++) {
        const evtCoucher = det.couchers[i];
        etat.declenches[evtCoucher.cleOccurrence] = nowTs;
        if (evtCoucher.type === 'precoucher') declencherPreCoucher(evtCoucher);
        else declencherCoucher(evtCoucher);
      }
      if (det.levers.length > 0) {
        for (let i = 0; i < det.levers.length; i++) {
          etat.declenches[det.levers[i].cleOccurrence] = nowTs;
        }
        // Si plusieurs alarmes tombent exactement en même temps, on ouvre la première prioritaire
        declencherLever(det.levers[0]);
      }
      etat.declenches = Moteur.purgerDeclenches(etat.declenches, nowTs);
      Stock.sauvegarderDeclenches(etat.declenches);
    }
  }

  /* ---------- Navigation par onglets ---------- */

  function changerOnglet(nom) {
    const noms = ['alarmes', 'sommeil', 'reglages'];
    if (!noms.includes(nom)) return;
    ongletActif = nom;
    for (let i = 0; i < noms.length; i++) {
      const n = noms[i];
      O.$('#tab-' + n).setAttribute('aria-selected', n === nom ? 'true' : 'false');
      O.$('#panel-' + n).hidden = n !== nom;
    }
    if (nom === 'sommeil') root.UiSommeil.rendreListe();
    if (nom === 'alarmes') root.UiAlarmes.rendreListe();
    if (nom === 'reglages') remplirFormulaireReglages();
  }

  /* ---------- Réglages & portabilité JSON ---------- */

  function poserSwitch(el, val) {
    if (el) el.setAttribute('aria-checked', val ? 'true' : 'false');
  }

  function lireSwitch(el) {
    return Boolean(el && el.getAttribute('aria-checked') === 'true');
  }

  function actualiserEtatSonPerso() {
    const etatEl = O.$('#son-perso-etat');
    const btnImporter = O.$('#btn-son-perso-importer');
    const btnTester = O.$('#btn-son-perso-tester');
    const btnSuppr = O.$('#btn-son-perso-supprimer');
    if (!etatEl) return;

    if (!SonPerso || !SonPerso.disponible()) {
      O.ecrireTexte(etatEl, 'IndexedDB indisponible sur ce navigateur.');
      if (btnImporter) btnImporter.disabled = true;
      if (btnTester) btnTester.disabled = true;
      if (btnSuppr) btnSuppr.disabled = true;
      return;
    }

    if (metaSonPerso) {
      O.ecrireTexte(
        etatEl,
        'Enregistrée : ' + metaSonPerso.nom + ' (' + SonPerso.formaterTaille(metaSonPerso.taille) + ').'
      );
      if (btnTester) btnTester.disabled = false;
      if (btnSuppr) btnSuppr.disabled = false;
    } else {
      O.ecrireTexte(etatEl, 'Aucune sonnerie personnelle enregistrée.');
      if (btnTester) btnTester.disabled = true;
      if (btnSuppr) btnSuppr.disabled = true;
    }
  }

  function remplirFormulaireReglages() {
    const r = etat.reglages;
    O.$('#reg-volume').value = String(r.volume);
    O.ecrireTexte(O.$('#reg-volume-val'), r.volume + ' %');
    O.$('#reg-sonnerie').value = r.sonnerieDefaut;
    O.$('#reg-snooze').value = String(r.snoozeDefaut);
    O.$('#reg-defi').value = r.defiDefaut || 'aucun';
    poserSwitch(O.$('#reg-fadein'), r.fadeInDefaut);
    poserSwitch(O.$('#reg-vibrer'), r.vibrerDefaut);
    O.$('#reg-vibrer').disabled = !Audio.vibrationsPossibles();
    O.$('#btn-test-vibration').disabled = !Audio.vibrationsPossibles();
    O.$('#reg-vibration-info').hidden = Audio.vibrationsPossibles();

    O.$('#reg-chevet-palette').value = r.paletteChevet;
    O.$('#reg-chevet-luminosite').value = r.luminositeChevet;
    poserSwitch(O.$('#reg-chevet-wakelock'), r.wakeLockChevet);
    O.$('#reg-chevet-wakelock').disabled = !Ecran.disponible();
    O.$('#reg-wakelock-info').hidden = Ecran.disponible();
    poserSwitch(O.$('#reg-chevet-secondes'), r.afficherSecondesChevet);
    actualiserEtatSonPerso();
  }

  function majReglages(partiel) {
    etat.reglages = Stock.nettoyerReglages(Object.assign({}, etat.reglages, partiel));
    Stock.sauvegarderReglages(etat.reglages);
    remplirFormulaireReglages();
    if (root.UiChevet.estOuvert()) root.UiChevet.actualiserHeure();
  }

  function initialiserReglages() {
    O.$('#reg-volume').addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) || 75;
      majReglages({ volume: val });
    });

    O.$('#reg-sonnerie').addEventListener('change', (e) => {
      majReglages({ sonnerieDefaut: e.target.value });
    });

    O.$('#reg-snooze').addEventListener('change', (e) => {
      majReglages({ snoozeDefaut: parseInt(e.target.value, 10) || 5 });
    });

    O.$('#reg-defi').addEventListener('change', (e) => {
      majReglages({ defiDefaut: e.target.value });
    });

    O.$('#reg-fadein').addEventListener('click', () => {
      majReglages({ fadeInDefaut: !lireSwitch(O.$('#reg-fadein')) });
    });

    O.$('#reg-vibrer').addEventListener('click', () => {
      majReglages({ vibrerDefaut: !lireSwitch(O.$('#reg-vibrer')) });
    });

    O.$('#reg-chevet-palette').addEventListener('change', (e) => {
      majReglages({ paletteChevet: e.target.value });
    });

    O.$('#reg-chevet-luminosite').addEventListener('change', (e) => {
      majReglages({ luminositeChevet: e.target.value });
    });

    O.$('#reg-chevet-wakelock').addEventListener('click', () => {
      majReglages({ wakeLockChevet: !lireSwitch(O.$('#reg-chevet-wakelock')) });
    });

    O.$('#reg-chevet-secondes').addEventListener('click', () => {
      majReglages({ afficherSecondesChevet: !lireSwitch(O.$('#reg-chevet-secondes')) });
    });

    O.$('#btn-test-sonnerie').addEventListener('click', () => {
      Audio.testerSonnerie(etat.reglages.sonnerieDefaut, etat.reglages.volume);
    });

    O.$('#btn-test-coucher').addEventListener('click', () => {
      Audio.jouerRappelCoucher(etat.reglages.volume);
    });

    O.$('#btn-test-vibration').addEventListener('click', () => {
      Audio.vibrer([300, 150, 300], true);
    });

    O.$('#btn-test-sonnerie-ecran').addEventListener('click', () => {
      const now = new Date();
      declencherLever({
        cleOccurrence: 'test:' + now.getTime(),
        tsCible: now.getTime(),
        type: 'lever',
        source: 'alarme',
        sourceId: 'test',
        libelle: 'Test de sonnerie',
        heure: now.getHours(),
        minute: now.getMinutes(),
        sonnerie: etat.reglages.sonnerieDefaut,
        fadeIn: false,
        vibrer: etat.reglages.vibrerDefaut,
        snoozeMin: etat.reglages.snoozeDefaut,
        defi: etat.reglages.defiDefaut || 'aucun',
        ponctuelle: false
      });
    });

    const inputSonPerso = O.$('#input-son-perso');
    O.$('#btn-son-perso-importer').addEventListener('click', () => {
      O.$('#son-perso-msg').hidden = true;
      O.$('#son-perso-err').hidden = true;
      inputSonPerso.click();
    });

    inputSonPerso.addEventListener('change', async () => {
      const fichier = inputSonPerso.files && inputSonPerso.files[0];
      const msg = O.$('#son-perso-msg');
      const err = O.$('#son-perso-err');
      msg.hidden = true;
      err.hidden = true;
      if (!fichier || !SonPerso) return;
      try {
        let dernierBuffer = null;
        const meta = await SonPerso.enregistrer(fichier, async (octets) => {
          dernierBuffer = await Audio.validerBufferAudio(octets);
        });
        Audio.definirBufferPerso(dernierBuffer);
        metaSonPerso = meta;
        actualiserEtatSonPerso();
        msg.textContent = 'Sonnerie enregistrée localement : ' + meta.nom + '.';
        msg.hidden = false;
        O.annoncer(msg.textContent);
      } catch (e) {
        err.textContent = (e && e.message) ? e.message : 'Impossible d’importer ce fichier audio.';
        err.hidden = false;
      } finally {
        inputSonPerso.value = '';
      }
    });

    O.$('#btn-son-perso-tester').addEventListener('click', () => {
      Audio.testerSonnerie('perso', etat.reglages.volume);
    });

    O.$('#btn-son-perso-supprimer').addEventListener('click', (e) => {
      const btn = e.currentTarget;
      O.armerBouton(btn, 'Confirmer ?', async () => {
        const msg = O.$('#son-perso-msg');
        const err = O.$('#son-perso-err');
        msg.hidden = true;
        err.hidden = true;
        try {
          if (SonPerso) await SonPerso.supprimer();
          Audio.viderBufferPerso();
          metaSonPerso = null;
          actualiserEtatSonPerso();
          msg.textContent = 'Sonnerie personnelle supprimée.';
          msg.hidden = false;
        } catch (ex) {
          err.textContent = 'Impossible de supprimer la sonnerie.';
          err.hidden = false;
        }
      });
    });

    O.$('#btn-notif-autoriser').addEventListener('click', async () => {
      await Notif.demanderPermission();
      actualiserStatutsSysteme();
    });

    O.$('#btn-notif-tester').addEventListener('click', () => {
      Notif.envoyerTest();
    });

    O.$('#btn-export-json').addEventListener('click', () => {
      const msg = O.$('#sauvegarde-msg');
      const err = O.$('#sauvegarde-err');
      err.hidden = true;
      Stock.exporterFichierJson(etat);
      msg.textContent =
        'Sauvegarde exportée (' + etat.alarmes.length + ' alarme' + (etat.alarmes.length > 1 ? 's' : '') +
        ', ' + etat.profils.length + ' profil' + (etat.profils.length > 1 ? 's' : '') + ').';
      msg.hidden = false;
    });

    const inputImport = O.$('#input-import-json');
    O.$('#btn-import-json').addEventListener('click', () => {
      O.$('#sauvegarde-err').hidden = true;
      O.$('#sauvegarde-msg').hidden = true;
      inputImport.click();
    });

    inputImport.addEventListener('change', async () => {
      const fichier = inputImport.files && inputImport.files[0];
      const msg = O.$('#sauvegarde-msg');
      const err = O.$('#sauvegarde-err');
      msg.hidden = true;
      err.hidden = true;
      if (!fichier) return;

      try {
        if (fichier.size > Stock.TAILLE_IMPORT_MAX) {
          err.textContent = 'Ce fichier dépasse la taille maximale de 512 Ko.';
          err.hidden = false;
          return;
        }
        const texte = await fichier.text();
        const analyse = Stock.analyserImportJson(texte);
        if (!analyse.ok) {
          err.textContent = analyse.erreur;
          err.hidden = false;
          return;
        }

        const mode = O.$('#import-json-mode').value === 'remplacement' ? 'remplacement' : 'fusion';
        const res = Stock.fusionnerDonnees(etat, analyse.donnees, mode);
        etat.alarmes = res.alarmes;
        etat.profils = res.profils;
        etat.reglages = Stock.nettoyerReglages(res.reglages);

        Stock.sauvegarderAlarmes(etat.alarmes);
        Stock.sauvegarderProfils(etat.profils);
        Stock.sauvegarderReglages(etat.reglages);

        remplirFormulaireReglages();
        root.UiAlarmes.rendreListe();
        root.UiSommeil.rendreListe();
        actualiserTableauDeBord(new Date());

        if (mode === 'remplacement') {
          msg.textContent =
            'Sauvegarde restaurée : ' + res.ajouteesAlarmes + ' alarme(s) et ' +
            res.ajoutesProfils + ' profil(s) de sommeil.';
        } else {
          msg.textContent =
            'Import terminé : +' + res.ajouteesAlarmes + ' alarme(s), +' +
            res.ajoutesProfils + ' profil(s)' +
            (res.ignores > 0 ? ' (' + res.ignores + ' doublon(s) ignoré(s))' : '') + '.';
        }
        msg.hidden = false;
        O.annoncer(msg.textContent);
      } catch (e) {
        err.textContent = 'Impossible de lire ce fichier JSON.';
        err.hidden = false;
      } finally {
        inputImport.value = '';
      }
    });
  }

  /* ---------- Démarrage & événements globaux ---------- */

  function demarrer() {
    etat = Stock.chargerTout();
    Stock.demanderStockagePersistant();

    O.ecrireTexte(O.$('#apropos-version'), 'Version ' + VERSION);

    // Note PWA à l'accueil (affichée tant que non acquittée)
    if (!Stock.lireBrut(Stock.CLES.bannierePwa, false)) {
      O.$('#bandeau-pwa-accueil').hidden = false;
    }
    O.$('#btn-pwa-compris').addEventListener('click', () => {
      Stock.ecrireBrut(Stock.CLES.bannierePwa, true);
      O.$('#bandeau-pwa-accueil').hidden = true;
    });
    O.$('#btn-pwa-voir-details').addEventListener('click', () => {
      changerOnglet('reglages');
      const cible = O.$('#limites-pwa');
      if (cible && typeof cible.scrollIntoView === 'function') {
        cible.scrollIntoView({ behavior: 'smooth' });
      }
    });

    // Initialisation UI Alarmes
    root.UiAlarmes.initialiser({
      obtenirAlarmes: () => etat.alarmes,
      obtenirReglages: () => etat.reglages,
      surEnregistrer: (donnees) => {
        const propre = Stock.nettoyerAlarme(donnees);
        if (!propre) return;
        const idx = etat.alarmes.findIndex((a) => a.id === propre.id);
        if (idx >= 0) etat.alarmes[idx] = propre;
        else etat.alarmes.push(propre);
        Stock.sauvegarderAlarmes(etat.alarmes);
        root.UiAlarmes.rendreListe();
        actualiserTableauDeBord(new Date());
        O.annoncer('Alarme enregistrée pour ' + Moteur.formaterHeure(propre.heure, propre.minute) + '.');
      },
      surBasculer: (id) => {
        etat.alarmes = etat.alarmes.map((a) => (a.id === id ? Object.assign({}, a, { active: !a.active }) : a));
        Stock.sauvegarderAlarmes(etat.alarmes);
        root.UiAlarmes.rendreListe();
        actualiserTableauDeBord(new Date());
      },
      surSupprimer: (id) => {
        etat.alarmes = etat.alarmes.filter((a) => a.id !== id);
        Stock.sauvegarderAlarmes(etat.alarmes);
        root.UiAlarmes.rendreListe();
        actualiserTableauDeBord(new Date());
        O.annoncer('Alarme supprimée.');
      },
      surSauter: (id, dateIso) => {
        etat.alarmes = etat.alarmes.map((a) => (a.id === id ? Object.assign({}, a, { sauterDate: dateIso }) : a));
        Stock.sauvegarderAlarmes(etat.alarmes);
        root.UiAlarmes.rendreListe();
        actualiserTableauDeBord(new Date());
        O.annoncer('Prochaine sonnerie passée pour le ' + Moteur.formaterDateCourteFr(dateIso) + '.');
      },
      surAnnulerSaut: (id) => {
        etat.alarmes = etat.alarmes.map((a) => (a.id === id ? Object.assign({}, a, { sauterDate: null }) : a));
        Stock.sauvegarderAlarmes(etat.alarmes);
        root.UiAlarmes.rendreListe();
        actualiserTableauDeBord(new Date());
        O.annoncer('Saut annulé.');
      },
      surSieste: (minutes) => {
        const sieste = Stock.nettoyerAlarme(Moteur.creerAlarmeSieste(minutes, new Date(), etat.reglages));
        if (!sieste) return;
        etat.alarmes.push(sieste);
        Stock.sauvegarderAlarmes(etat.alarmes);
        root.UiAlarmes.rendreListe();
        actualiserTableauDeBord(new Date());
        O.annoncer('Sieste programmée à ' + Moteur.formaterHeure(sieste.heure, sieste.minute) + '.');
      },
      surTesterSon: (sonnerie) => {
        Audio.testerSonnerie(sonnerie, etat.reglages.volume);
      }
    });

    // Initialisation UI Sommeil
    root.UiSommeil.initialiser({
      obtenirProfils: () => etat.profils,
      obtenirReglages: () => etat.reglages,
      surEnregistrer: (donnees) => {
        const propre = Stock.nettoyerProfilSommeil(donnees);
        if (!propre) return;
        const idx = etat.profils.findIndex((p) => p.id === propre.id);
        if (idx >= 0) etat.profils[idx] = propre;
        else etat.profils.push(propre);
        Stock.sauvegarderProfils(etat.profils);
        root.UiSommeil.rendreListe();
        actualiserTableauDeBord(new Date());
        O.annoncer('Profil de sommeil « ' + propre.nom + ' » enregistré.');
      },
      surBasculerActif: (id) => {
        const maintenantTs = Date.now();
        etat.profils = etat.profils.map((p) => {
          if (p.id !== id) return p;
          const devientActif = !p.actif;
          return Object.assign({}, p, {
            actif: devientActif,
            activeLe: devientActif ? maintenantTs : p.activeLe
          });
        });
        Stock.sauvegarderProfils(etat.profils);
        root.UiSommeil.rendreListe();
        actualiserTableauDeBord(new Date());
      },
      surBasculerPrioritaire: (id) => {
        etat.profils = etat.profils.map((p) => (
          p.id === id ? Object.assign({}, p, { prioritaire: !p.prioritaire }) : p
        ));
        Stock.sauvegarderProfils(etat.profils);
        root.UiSommeil.rendreListe();
        actualiserTableauDeBord(new Date());
      },
      surSupprimer: (id) => {
        etat.profils = etat.profils.filter((p) => p.id !== id);
        Stock.sauvegarderProfils(etat.profils);
        root.UiSommeil.rendreListe();
        actualiserTableauDeBord(new Date());
        O.annoncer('Profil de sommeil supprimé.');
      },
      surSauter: (id, dateIso) => {
        etat.profils = etat.profils.map((p) => (p.id === id ? Object.assign({}, p, { sauterDate: dateIso }) : p));
        Stock.sauvegarderProfils(etat.profils);
        root.UiSommeil.rendreListe();
        actualiserTableauDeBord(new Date());
        O.annoncer('Nuit du ' + Moteur.formaterDateCourteFr(dateIso) + ' passée pour ce profil.');
      },
      surAnnulerSaut: (id) => {
        etat.profils = etat.profils.map((p) => (p.id === id ? Object.assign({}, p, { sauterDate: null }) : p));
        Stock.sauvegarderProfils(etat.profils);
        root.UiSommeil.rendreListe();
        actualiserTableauDeBord(new Date());
        O.annoncer('Saut du profil annulé.');
      },
      surTesterSon: (sonnerie) => {
        Audio.testerSonnerie(sonnerie, etat.reglages.volume);
      }
    });

    // Initialisation Mode Chevet
    root.UiChevet.initialiser({
      obtenirReglages: () => etat.reglages,
      obtenirProchaine: (now) => Moteur.calculerProchaineSonnerie(etat.alarmes, etat.profils, etat.snoozes, now),
      surMajReglages: majReglages
    });

    O.$('#btn-ouvrir-chevet').addEventListener('click', (e) => root.UiChevet.ouvrir(e.currentTarget));
    O.$('#btn-chevet-rapide').addEventListener('click', (e) => root.UiChevet.ouvrir(e.currentTarget));

    // Bandeau rappel coucher
    O.$('#btn-coucher-chevet').addEventListener('click', (e) => {
      O.$('#bandeau-coucher').hidden = true;
      root.UiChevet.ouvrir(e.currentTarget);
    });
    O.$('#btn-coucher-fermer').addEventListener('click', () => {
      O.$('#bandeau-coucher').hidden = true;
    });

    // Écran de sonnerie et défis anti-rendormissement
    O.$('#btn-sonnerie-arreter').addEventListener('click', arreterSonnerie);
    O.$('#btn-sonnerie-snooze').addEventListener('click', reporterSonnerieSnooze);

    const btnMaintenir = O.$('#btn-sonnerie-maintenir');
    function demarrerMaintien() {
      if (minuteurMaintien !== null || !sonnerieActive) return;
      debutMaintien = Date.now();
      const jauge = O.$('#sonnerie-defi-jauge');
      minuteurMaintien = setInterval(() => {
        const ecoule = Date.now() - debutMaintien;
        const pct = Math.min(100, Math.round((ecoule / DUREE_MAINTIEN_MS) * 100));
        if (jauge) jauge.value = pct;
        if (pct >= 100) {
          nettoyerMaintien();
          arreterSonnerie();
        }
      }, 50);
    }
    btnMaintenir.addEventListener('pointerdown', demarrerMaintien);
    ['pointerup', 'pointercancel', 'pointerleave', 'blur'].forEach((evtNom) => {
      btnMaintenir.addEventListener(evtNom, nettoyerMaintien);
    });
    btnMaintenir.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
        e.preventDefault();
        demarrerMaintien();
      }
    });
    btnMaintenir.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') nettoyerMaintien();
    });

    O.$('#sonnerie-defi-calcul').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!defiCalculActuel) {
        arreterSonnerie();
        return;
      }
      const champ = O.$('#sonnerie-calcul-input');
      const err = O.$('#sonnerie-calcul-erreur');
      const val = parseInt((champ.value || '').trim(), 10);
      if (val === defiCalculActuel.reponse) {
        arreterSonnerie();
      } else {
        err.textContent = 'Réponse incorrecte, réessaie.';
        err.hidden = false;
        champ.select();
      }
    });
    O.$('#btn-sonnerie-debloquer').addEventListener('click', () => {
      if (!sonnerieActive) return;
      Audio.debloquerEtReprendre({
        sonnerie: sonnerieActive.sonnerie,
        fadeIn: sonnerieActive.fadeIn,
        volume: etat.reglages.volume
      }).then((ok) => {
        if (ok) O.$('#sonnerie-avis-audio').hidden = true;
      });
    });

    // Statuts pilules cliquables
    O.$('#statut-audio').addEventListener('click', () => {
      Audio.deverrouiller().then(actualiserStatutsSysteme);
    });
    O.$('#statut-notifications').addEventListener('click', async () => {
      if (Notif.statut() === 'default') {
        await Notif.demanderPermission();
        actualiserStatutsSysteme();
      } else {
        changerOnglet('reglages');
      }
    });

    // Onglets
    O.$('#tab-alarmes').addEventListener('click', () => changerOnglet('alarmes'));
    O.$('#tab-sommeil').addEventListener('click', () => changerOnglet('sommeil'));
    O.$('#tab-reglages').addEventListener('click', () => changerOnglet('reglages'));

    // À propos & mises à jour
    O.$('#btn-ouvrir-apropos').addEventListener('click', (e) => {
      O.Modales.ouvrir(O.$('#modale-apropos'), e.currentTarget, {
        focusInitial: O.$('#btn-apropos-fermer')
      });
    });
    O.$('#btn-apropos-fermer').addEventListener('click', () => O.Modales.fermer(O.$('#modale-apropos')));
    O.$('#btn-verifier-maj').addEventListener('click', () => MiseAJour.verifierManuellement());
    O.$('#btn-maj-appliquer').addEventListener('click', (e) => MiseAJour.appliquer(e.currentTarget));
    O.$('#btn-maj-plus-tard').addEventListener('click', () => MiseAJour.repousser());

    initialiserReglages();
    remplirFormulaireReglages();
    root.UiAlarmes.rendreListe();
    root.UiSommeil.rendreListe();

    // Lecture éventuelle d'un raccourci d'ancre (#sommeil, #chevet, #reglages)
    if (location.hash === '#sommeil') changerOnglet('sommeil');
    else if (location.hash === '#reglages') changerOnglet('reglages');
    else if (location.hash === '#chevet') root.UiChevet.ouvrir(O.$('#btn-ouvrir-chevet'));

    Audio.surEtat(actualiserStatutsSysteme);
    Audio.chargerBufferPerso().then((info) => {
      if (info) {
        metaSonPerso = info;
        actualiserEtatSonPerso();
      }
    });
    actualiserStatutsSysteme();
    verifierHorloge();

    setInterval(verifierHorloge, 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        verifierHorloge();
        actualiserStatutsSysteme();
      }
    });
    window.addEventListener('focus', () => {
      verifierHorloge();
      actualiserStatutsSysteme();
    });

    // Enregistrement du Service Worker PWA
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (MiseAJour.demandee) location.reload();
      });
      navigator.serviceWorker.register('./sw.js')
        .then((reg) => MiseAJour.surveiller(reg))
        .catch(() => { /* Fonctionne sans SW en ouverture locale file:// */ });
    }
  }

  demarrer();
}(typeof window !== 'undefined' ? window : globalThis));
