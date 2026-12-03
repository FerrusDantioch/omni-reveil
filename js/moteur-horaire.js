/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — moteur-horaire.js
   Moteur pur de calcul horaire, plages de sommeil multi-profils,
   résolution des chevauchements et détection de déclenchement.
   Zéro dépendance DOM (utilisable dans le navigateur et Node.js).
   ============================================================ */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MoteurHoraire = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const JOURS = Object.freeze([
    Object.freeze({ id: 1, court: 'Lun', nom: 'Lundi' }),
    Object.freeze({ id: 2, court: 'Mar', nom: 'Mardi' }),
    Object.freeze({ id: 3, court: 'Mer', nom: 'Mercredi' }),
    Object.freeze({ id: 4, court: 'Jeu', nom: 'Jeudi' }),
    Object.freeze({ id: 5, court: 'Ven', nom: 'Vendredi' }),
    Object.freeze({ id: 6, court: 'Sam', nom: 'Samedi' }),
    Object.freeze({ id: 7, court: 'Dim', nom: 'Dimanche' })
  ]);

  const SONNERIES = Object.freeze(['aube', 'carillon', 'impulsion', 'cristal', 'perso']);

  const SONNERIES_INFOS = Object.freeze({
    aube:      { id: 'aube',      nom: 'Aube lavande',                description: 'Accord chaleureux montant par paliers' },
    carillon:  { id: 'carillon',  nom: 'Carillon doux',               description: 'Notes cristallines espacées' },
    impulsion: { id: 'impulsion', nom: 'Impulsion nette',             description: 'Bips rythmés très perceptibles' },
    cristal:   { id: 'cristal',   nom: 'Éveil astral',                description: 'Arpège harmonique progressif' },
    perso:     { id: 'perso',     nom: 'Sonnerie personnelle (local)', description: 'Fichier audio local (repli Aube)' }
  });

  const DEFIS = Object.freeze(['aucun', 'appui-long', 'calcul']);

  const DEFIS_INFOS = Object.freeze({
    aucun:        { id: 'aucun',      nom: 'Aucun (arrêt direct)' },
    'appui-long': { id: 'appui-long', nom: 'Maintenir 2 s' },
    calcul:       { id: 'calcul',     nom: 'Petit calcul mental' }
  });

  const PRE_RAPPELS_COUCHER = Object.freeze([0, 15, 30, 45]);
  const DUREES_SIESTE_PRESETS = Object.freeze([20, 45, 90]);
  const DUREES_SOMMEIL_PRESETS = Object.freeze([420, 450, 480, 510, 540]);
  const FENETRE_RATTRAPAGE_MS = 90 * 1000;
  const DUREE_CONSERVATION_DECLENCHES_MS = 24 * 60 * 60 * 1000;

  function deuxChiffres(n) {
    return String(Math.floor(Math.abs(n))).padStart(2, '0');
  }

  function jourIsoDepuisDate(date) {
    const d = date.getDay();
    return d === 0 ? 7 : d;
  }

  function jourSuivantIso(j) {
    return j === 7 ? 1 : j + 1;
  }

  function jourPrecedentIso(j) {
    return j === 1 ? 7 : j - 1;
  }

  function infoJourIso(j) {
    return JOURS[j - 1] || JOURS[0];
  }

  function formaterHeure(h, m) {
    return deuxChiffres(h) + ':' + deuxChiffres(m);
  }

  function formaterDureeMinutes(totalMinutes) {
    const m = Math.max(1, Math.round(totalMinutes));
    const heures = Math.floor(m / 60);
    const mins = m % 60;
    if (heures === 0) return mins + ' min';
    if (mins === 0) return heures + ' h';
    return heures + ' h ' + deuxChiffres(mins);
  }

  function formaterCompteARebours(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return 'Imminent';
    const totalSec = Math.ceil(ms / 1000);
    if (totalSec < 60) return 'Dans ' + totalSec + ' s';
    const totalMin = Math.ceil(ms / 60000);
    const jours = Math.floor(totalMin / 1440);
    const resteMin = totalMin % 1440;
    const heures = Math.floor(resteMin / 60);
    const mins = resteMin % 60;
    const morceaux = [];
    if (jours > 0) morceaux.push(jours + (jours > 1 ? ' j' : ' j'));
    if (heures > 0) morceaux.push(heures + ' h');
    if (mins > 0 && jours === 0) morceaux.push(mins + ' min');
    return 'Dans ' + morceaux.join(' ');
  }

  function normaliserJours(jours) {
    if (!Array.isArray(jours)) return [];
    const set = new Set();
    for (let i = 0; i < jours.length; i++) {
      const n = Number(jours[i]);
      if (Number.isInteger(n) && n >= 1 && n <= 7) set.add(n);
    }
    return Array.from(set).sort((a, b) => a - b);
  }

  function formaterResumeJours(jours) {
    const j = normaliserJours(jours);
    if (j.length === 0) return 'Une fois';
    if (j.length === 7) return 'Tous les jours';
    if (j.length === 5 && j[0] === 1 && j[4] === 5) return 'Lun – Ven';
    if (j.length === 2 && j[0] === 6 && j[1] === 7) return 'Week-end';
    return j.map((id) => infoJourIso(id).court).join(' · ');
  }

  function cleDateLocale(date) {
    return (
      date.getFullYear() +
      '-' + deuxChiffres(date.getMonth() + 1) +
      '-' + deuxChiffres(date.getDate())
    );
  }

  function estDateIsoCourte(val) {
    return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
  }

  function formaterDateCourteFr(cleIso) {
    if (!estDateIsoCourte(cleIso)) return '';
    return cleIso.slice(8, 10) + '/' + cleIso.slice(5, 7);
  }

  function construireDateLocale(refDate, deltaJours, heure, minute) {
    return new Date(
      refDate.getFullYear(),
      refDate.getMonth(),
      refDate.getDate() + deltaJours,
      heure,
      minute,
      0,
      0
    );
  }

  /* ---------- Calculs de plages de sommeil ---------- */

  function calculerHeureLever(coucherH, coucherM, dureeMin) {
    const coucherTotal = coucherH * 60 + coucherM;
    const dureeBornee = Math.max(1, Math.min(1440, Math.round(dureeMin)));
    const somme = coucherTotal + dureeBornee;
    const passeMinuit = somme >= 1440;
    const leverTotal = ((somme % 1440) + 1440) % 1440;
    return {
      leverH: Math.floor(leverTotal / 60),
      leverM: leverTotal % 60,
      passeMinuit: passeMinuit
    };
  }

  function calculerDureeDepuisCoucherLever(coucherH, coucherM, leverH, leverM) {
    const c = coucherH * 60 + coucherM;
    const l = leverH * 60 + leverM;
    let diff = l - c;
    if (diff <= 0) diff += 1440;
    return diff;
  }

  function calculerDureeEffective(profil) {
    return calculerDureeDepuisCoucherLever(
      profil.coucherH,
      profil.coucherM,
      profil.leverH,
      profil.leverM
    );
  }

  function coucherEstLaVeille(profil) {
    const coucherTotal = profil.coucherH * 60 + profil.coucherM;
    const leverTotal = profil.leverH * 60 + profil.leverM;
    return coucherTotal >= leverTotal;
  }

  /* ---------- Résolution des chevauchements multi-profils ---------- */

  function comparerPrioriteProfils(aItem, bItem) {
    const a = aItem.profil;
    const b = bItem.profil;
    if (Boolean(a.prioritaire) !== Boolean(b.prioritaire)) {
      return a.prioritaire ? -1 : 1;
    }
    const diffActivation = (Number(b.activeLe) || 0) - (Number(a.activeLe) || 0);
    if (diffActivation !== 0) return diffActivation;
    return aItem.index - bItem.index;
  }

  function resoudreProfilPourJour(profils, jourIso) {
    if (!Array.isArray(profils)) {
      return { gagnant: null, candidats: [], chevauchement: false, raisonPriorite: null };
    }
    const candidatsIndexed = [];
    for (let i = 0; i < profils.length; i++) {
      const p = profils[i];
      if (p && p.actif && Array.isArray(p.jours) && p.jours.includes(jourIso)) {
        candidatsIndexed.push({ profil: p, index: i });
      }
    }
    if (candidatsIndexed.length === 0) {
      return { gagnant: null, candidats: [], chevauchement: false, raisonPriorite: null };
    }
    candidatsIndexed.sort(comparerPrioriteProfils);
    const candidats = candidatsIndexed.map((item) => item.profil);
    const gagnant = candidats[0];
    const chevauchement = candidats.length > 1;
    let raisonPriorite = null;
    if (chevauchement) {
      if (gagnant.prioritaire && !candidats[1].prioritaire) {
        raisonPriorite = 'prioritaire';
      } else if ((Number(gagnant.activeLe) || 0) !== (Number(candidats[1].activeLe) || 0)) {
        raisonPriorite = 'recent';
      } else {
        raisonPriorite = 'ordre';
      }
    }
    return { gagnant, candidats, chevauchement, raisonPriorite };
  }

  function resoudreSemaineSommeil(profils) {
    const semaine = [];
    for (let j = 1; j <= 7; j++) {
      const res = resoudreProfilPourJour(profils, j);
      semaine.push({
        jourIso: j,
        jour: infoJourIso(j),
        gagnant: res.gagnant,
        candidats: res.candidats,
        chevauchement: res.chevauchement,
        raisonPriorite: res.raisonPriorite
      });
    }
    return semaine;
  }

  /* ---------- Calculs de prochaines occurrences ---------- */

  function calculerProchaineAlarmeClassique(alarme, maintenant, options) {
    if (!alarme || !alarme.active) return null;
    const now = maintenant instanceof Date ? maintenant : new Date(maintenant);
    const nowTs = now.getTime();
    const jours = normaliserJours(alarme.jours);
    const ignorerSaut = Boolean(options && options.ignorerSaut);

    if (jours.length === 0) {
      for (let delta = 0; delta <= 1; delta++) {
        const date = construireDateLocale(now, delta, alarme.heure, alarme.minute);
        if (date.getTime() > nowTs) {
          return {
            ts: date.getTime(),
            date: date,
            type: 'lever',
            source: 'alarme',
            sourceId: alarme.id,
            libelle: alarme.libelle || 'Alarme',
            heure: alarme.heure,
            minute: alarme.minute,
            ponctuelle: true
          };
        }
      }
      return null;
    }

    for (let delta = 0; delta <= 14; delta++) {
      const date = construireDateLocale(now, delta, alarme.heure, alarme.minute);
      if (date.getTime() <= nowTs) continue;
      if (!jours.includes(jourIsoDepuisDate(date))) continue;
      if (!ignorerSaut && alarme.sauterDate && alarme.sauterDate === cleDateLocale(date)) continue;
      return {
        ts: date.getTime(),
        date: date,
        type: 'lever',
        source: 'alarme',
        sourceId: alarme.id,
        libelle: alarme.libelle || 'Alarme',
        heure: alarme.heure,
        minute: alarme.minute,
        ponctuelle: false
      };
    }
    return null;
  }

  function calculerProchainsEvenementsSommeil(profils, maintenant, options) {
    const now = maintenant instanceof Date ? maintenant : new Date(maintenant);
    const nowTs = now.getTime();
    const ignorerSaut = Boolean(options && options.ignorerSaut);
    let prochainCoucher = null;
    let prochainLever = null;

    if (!Array.isArray(profils) || profils.length === 0) {
      return { prochainCoucher: null, prochainLever: null };
    }

    for (let delta = 0; delta <= 15; delta++) {
      const jourRef = construireDateLocale(now, delta, 12, 0);
      const cleJourRef = cleDateLocale(jourRef);
      const jourIso = jourIsoDepuisDate(jourRef);
      const res = resoudreProfilPourJour(profils, jourIso);
      const p = res.gagnant;
      if (!p) continue;
      if (!ignorerSaut && p.sauterDate && p.sauterDate === cleJourRef) continue;

      if (p.rappelCoucher) {
        const deltaCoucher = coucherEstLaVeille(p) ? delta - 1 : delta;
        const dateCoucher = construireDateLocale(now, deltaCoucher, p.coucherH, p.coucherM);
        const tsCoucher = dateCoucher.getTime();
        if (tsCoucher > nowTs && (!prochainCoucher || tsCoucher < prochainCoucher.ts)) {
          prochainCoucher = {
            ts: tsCoucher,
            date: dateCoucher,
            type: 'coucher',
            source: 'sommeil',
            sourceId: p.id,
            libelle: p.nom,
            heure: p.coucherH,
            minute: p.coucherM,
            leverPrevuH: p.leverH,
            leverPrevuM: p.leverM,
            preRappelMin: p.preRappelMin || 0,
            jourLeverIso: jourIso
          };
        }
      }

      if (p.alarmeLever) {
        const dateLever = construireDateLocale(now, delta, p.leverH, p.leverM);
        const tsLever = dateLever.getTime();
        if (tsLever > nowTs && (!prochainLever || tsLever < prochainLever.ts)) {
          prochainLever = {
            ts: tsLever,
            date: dateLever,
            type: 'lever',
            source: 'sommeil',
            sourceId: p.id,
            libelle: p.nom,
            heure: p.leverH,
            minute: p.leverM,
            dureeMin: calculerDureeEffective(p),
            jourLeverIso: jourIso
          };
        }
      }
    }

    return { prochainCoucher, prochainLever };
  }

  function calculerProchaineDateLeverProfil(profils, profilId, maintenant) {
    const now = maintenant instanceof Date ? maintenant : new Date(maintenant);
    const nowTs = now.getTime();
    if (!Array.isArray(profils) || !profilId) return null;

    for (let delta = 0; delta <= 15; delta++) {
      const jourRef = construireDateLocale(now, delta, 12, 0);
      const jourIso = jourIsoDepuisDate(jourRef);
      const res = resoudreProfilPourJour(profils, jourIso);
      const p = res.gagnant;
      if (!p || p.id !== profilId) continue;

      if (p.alarmeLever) {
        const dateLever = construireDateLocale(now, delta, p.leverH, p.leverM);
        if (dateLever.getTime() > nowTs) return cleDateLocale(jourRef);
      } else if (p.rappelCoucher) {
        const deltaCoucher = coucherEstLaVeille(p) ? delta - 1 : delta;
        const dateCoucher = construireDateLocale(now, deltaCoucher, p.coucherH, p.coucherM);
        if (dateCoucher.getTime() > nowTs) return cleDateLocale(jourRef);
      }
    }
    return null;
  }

  function purgerSautsExpires(liste, maintenant) {
    if (!Array.isArray(liste)) return [];
    const now = maintenant instanceof Date ? maintenant : new Date(maintenant);
    const auj = cleDateLocale(now);
    return liste.map((item) => {
      if (!item || !item.sauterDate) return item;
      if (!estDateIsoCourte(item.sauterDate) || item.sauterDate < auj) {
        return Object.assign({}, item, { sauterDate: null });
      }
      return item;
    });
  }

  function creerAlarmeSieste(minutes, maintenant, reglages) {
    const nowTs = maintenant instanceof Date ? maintenant.getTime() : Number(maintenant) || Date.now();
    const m = Math.max(1, Math.min(480, Math.round(Number(minutes) || 20)));
    const cibleTs = Math.ceil((nowTs + m * 60000) / 60000) * 60000;
    const cible = new Date(cibleTs);
    return {
      libelle: 'Sieste (' + formaterDureeMinutes(m) + ')',
      heure: cible.getHours(),
      minute: cible.getMinutes(),
      jours: [],
      active: true,
      sonnerie: (reglages && reglages.sonnerieDefaut) || 'aube',
      fadeIn: true,
      vibrer: reglages ? reglages.vibrerDefaut !== false : true,
      snoozeMin: (reglages && reglages.snoozeDefaut) || 5,
      defi: 'aucun',
      sauterDate: null
    };
  }

  function genererDefiCalcul(rng) {
    const alea = typeof rng === 'function' ? rng : Math.random;
    let a = 11 + Math.floor(alea() * 29);
    let b = 6 + Math.floor(alea() * 14);
    const addition = alea() < 0.5;
    if (addition) {
      return { enonce: a + ' + ' + b + ' = ?', reponse: a + b };
    }
    if (a <= b) {
      const tmp = a;
      a = b + 3;
      b = tmp;
    }
    return { enonce: a + ' − ' + b + ' = ?', reponse: a - b };
  }

  function calculerProchaineSonnerie(alarmes, profils, snoozes, maintenant) {
    const now = maintenant instanceof Date ? maintenant : new Date(maintenant);
    const nowTs = now.getTime();
    const candidats = [];

    if (Array.isArray(snoozes)) {
      for (let i = 0; i < snoozes.length; i++) {
        const sn = snoozes[i];
        if (sn && Number.isFinite(sn.cibleTs) && sn.cibleTs > nowTs) {
          const d = new Date(sn.cibleTs);
          candidats.push({
            ts: sn.cibleTs,
            date: d,
            type: 'lever',
            source: 'snooze',
            sourceId: sn.id,
            libelle: (sn.libelle || 'Alarme') + ' (Snooze)',
            heure: d.getHours(),
            minute: d.getMinutes()
          });
        }
      }
    }

    if (Array.isArray(alarmes)) {
      for (let i = 0; i < alarmes.length; i++) {
        const occ = calculerProchaineAlarmeClassique(alarmes[i], now);
        if (occ) candidats.push(occ);
      }
    }

    const sommeil = calculerProchainsEvenementsSommeil(profils, now);
    if (sommeil.prochainLever) candidats.push(sommeil.prochainLever);

    if (candidats.length === 0) return null;
    candidats.sort((a, b) => a.ts - b.ts);
    return candidats[0];
  }

  /* ---------- Détection des déclenchements ---------- */

  function estDansFenetre(tsCible, nowTs, fenetreMs) {
    return tsCible <= nowTs && tsCible >= (nowTs - fenetreMs);
  }

  function detecterDeclenchements(params) {
    const alarmes = (params && params.alarmes) || [];
    const profils = (params && params.profils) || [];
    const snoozes = (params && params.snoozes) || [];
    const declenches = (params && params.declenches) || {};
    const maintenant = params && params.maintenant !== undefined ? params.maintenant : Date.now();
    const fenetreMs = (params && Number.isFinite(params.fenetreMs))
      ? params.fenetreMs
      : FENETRE_RATTRAPAGE_MS;

    const now = maintenant instanceof Date ? maintenant : new Date(maintenant);
    const nowTs = now.getTime();
    const levers = [];
    const couchers = [];
    const vues = new Set();

    // 1. Snoozes actifs
    for (let i = 0; i < snoozes.length; i++) {
      const sn = snoozes[i];
      if (!sn || !Number.isFinite(sn.cibleTs)) continue;
      if (!estDansFenetre(sn.cibleTs, nowTs, fenetreMs)) continue;
      const cle = 'snooze:' + sn.id + ':' + sn.cibleTs;
      if (declenches[cle] || vues.has(cle)) continue;
      vues.add(cle);
      const d = new Date(sn.cibleTs);
      levers.push({
        cleOccurrence: cle,
        tsCible: sn.cibleTs,
        type: 'lever',
        source: 'snooze',
        sourceId: sn.id,
        libelle: (sn.libelle || 'Alarme') + ' (Snooze)',
        heure: d.getHours(),
        minute: d.getMinutes(),
        sonnerie: sn.sonnerie || 'aube',
        fadeIn: sn.fadeIn !== false,
        vibrer: sn.vibrer !== false,
        snoozeMin: sn.snoozeMin || 5,
        defi: sn.defi || 'aucun',
        ponctuelle: false
      });
    }

    // 2. Alarmes classiques
    for (let i = 0; i < alarmes.length; i++) {
      const a = alarmes[i];
      if (!a || !a.active) continue;
      const jours = normaliserJours(a.jours);
      for (let delta = -1; delta <= 1; delta++) {
        const dateEvt = construireDateLocale(now, delta, a.heure, a.minute);
        const tsEvt = dateEvt.getTime();
        if (!estDansFenetre(tsEvt, nowTs, fenetreMs)) continue;
        if (jours.length > 0 && !jours.includes(jourIsoDepuisDate(dateEvt))) continue;
        if (a.sauterDate && a.sauterDate === cleDateLocale(dateEvt)) continue;
        const cle = 'alarme:' + a.id + ':' + cleDateLocale(dateEvt) + ':' + formaterHeure(a.heure, a.minute);
        if (declenches[cle] || vues.has(cle)) continue;
        vues.add(cle);
        levers.push({
          cleOccurrence: cle,
          tsCible: tsEvt,
          type: 'lever',
          source: 'alarme',
          sourceId: a.id,
          libelle: a.libelle || 'Alarme',
          heure: a.heure,
          minute: a.minute,
          sonnerie: a.sonnerie || 'aube',
          fadeIn: a.fadeIn !== false,
          vibrer: a.vibrer !== false,
          snoozeMin: a.snoozeMin || 5,
          defi: a.defi || 'aucun',
          ponctuelle: jours.length === 0
        });
      }
    }

    // 3. Profils de sommeil (lever, coucher & pré-rappel selon le profil gagnant du jour de réveil)
    for (let delta = -1; delta <= 2; delta++) {
      const jourRef = construireDateLocale(now, delta, 12, 0);
      const cleJourRef = cleDateLocale(jourRef);
      const jourIso = jourIsoDepuisDate(jourRef);
      const res = resoudreProfilPourJour(profils, jourIso);
      const p = res.gagnant;
      if (!p) continue;
      if (p.sauterDate && p.sauterDate === cleJourRef) continue;

      if (p.alarmeLever) {
        const dateLever = construireDateLocale(now, delta, p.leverH, p.leverM);
        const tsLever = dateLever.getTime();
        if (estDansFenetre(tsLever, nowTs, fenetreMs)) {
          const cle = 'sommeil-lever:' + p.id + ':' + cleDateLocale(dateLever) + ':' + formaterHeure(p.leverH, p.leverM);
          if (!declenches[cle] && !vues.has(cle)) {
            vues.add(cle);
            levers.push({
              cleOccurrence: cle,
              tsCible: tsLever,
              type: 'lever',
              source: 'sommeil',
              sourceId: p.id,
              libelle: p.nom || 'Réveil sommeil',
              heure: p.leverH,
              minute: p.leverM,
              sonnerie: p.sonnerie || 'aube',
              fadeIn: p.fadeIn !== false,
              vibrer: p.vibrer !== false,
              snoozeMin: p.snoozeMin || 5,
              defi: p.defi || 'aucun',
              ponctuelle: false
            });
          }
        }
      }

      if (p.rappelCoucher) {
        const deltaCoucher = coucherEstLaVeille(p) ? delta - 1 : delta;
        const dateCoucher = construireDateLocale(now, deltaCoucher, p.coucherH, p.coucherM);
        const tsCoucher = dateCoucher.getTime();
        const dureeEff = calculerDureeEffective(p);

        if (p.preRappelMin > 0) {
          const datePre = new Date(tsCoucher - p.preRappelMin * 60000);
          const tsPre = datePre.getTime();
          if (estDansFenetre(tsPre, nowTs, fenetreMs)) {
            const clePre = 'sommeil-precoucher:' + p.id + ':' + cleDateLocale(datePre) + ':' + formaterHeure(datePre.getHours(), datePre.getMinutes());
            if (!declenches[clePre] && !vues.has(clePre)) {
              vues.add(clePre);
              couchers.push({
                cleOccurrence: clePre,
                tsCible: tsPre,
                type: 'precoucher',
                source: 'sommeil',
                sourceId: p.id,
                libelle: p.nom || 'Coucher',
                heure: datePre.getHours(),
                minute: datePre.getMinutes(),
                avanceMin: p.preRappelMin,
                coucherPrevuH: p.coucherH,
                coucherPrevuM: p.coucherM,
                leverPrevuH: p.leverH,
                leverPrevuM: p.leverM,
                dureeMin: dureeEff
              });
            }
          }
        }

        if (estDansFenetre(tsCoucher, nowTs, fenetreMs)) {
          const cle = 'sommeil-coucher:' + p.id + ':' + cleDateLocale(dateCoucher) + ':' + formaterHeure(p.coucherH, p.coucherM);
          if (!declenches[cle] && !vues.has(cle)) {
            vues.add(cle);
            couchers.push({
              cleOccurrence: cle,
              tsCible: tsCoucher,
              type: 'coucher',
              source: 'sommeil',
              sourceId: p.id,
              libelle: p.nom || 'Coucher',
              heure: p.coucherH,
              minute: p.coucherM,
              leverPrevuH: p.leverH,
              leverPrevuM: p.leverM,
              dureeMin: dureeEff
            });
          }
        }
      }
    }

    levers.sort((a, b) => a.tsCible - b.tsCible);
    couchers.sort((a, b) => a.tsCible - b.tsCible);
    return { levers: levers, couchers: couchers };
  }

  function purgerDeclenches(declenches, maintenant) {
    const nowTs = maintenant instanceof Date ? maintenant.getTime() : Number(maintenant) || Date.now();
    const limite = nowTs - DUREE_CONSERVATION_DECLENCHES_MS;
    const propre = {};
    if (!declenches || typeof declenches !== 'object') return propre;
    const cles = Object.keys(declenches);
    for (let i = 0; i < cles.length; i++) {
      const k = cles[i];
      const ts = Number(declenches[k]);
      if (Number.isFinite(ts) && ts >= limite) propre[k] = ts;
    }
    return propre;
  }

  return {
    JOURS: JOURS,
    SONNERIES: SONNERIES,
    SONNERIES_INFOS: SONNERIES_INFOS,
    DEFIS: DEFIS,
    DEFIS_INFOS: DEFIS_INFOS,
    PRE_RAPPELS_COUCHER: PRE_RAPPELS_COUCHER,
    DUREES_SIESTE_PRESETS: DUREES_SIESTE_PRESETS,
    DUREES_SOMMEIL_PRESETS: DUREES_SOMMEIL_PRESETS,
    FENETRE_RATTRAPAGE_MS: FENETRE_RATTRAPAGE_MS,
    deuxChiffres: deuxChiffres,
    jourIsoDepuisDate: jourIsoDepuisDate,
    jourSuivantIso: jourSuivantIso,
    jourPrecedentIso: jourPrecedentIso,
    infoJourIso: infoJourIso,
    formaterHeure: formaterHeure,
    formaterDureeMinutes: formaterDureeMinutes,
    formaterCompteARebours: formaterCompteARebours,
    normaliserJours: normaliserJours,
    formaterResumeJours: formaterResumeJours,
    cleDateLocale: cleDateLocale,
    estDateIsoCourte: estDateIsoCourte,
    formaterDateCourteFr: formaterDateCourteFr,
    construireDateLocale: construireDateLocale,
    calculerHeureLever: calculerHeureLever,
    calculerDureeDepuisCoucherLever: calculerDureeDepuisCoucherLever,
    calculerDureeEffective: calculerDureeEffective,
    coucherEstLaVeille: coucherEstLaVeille,
    resoudreProfilPourJour: resoudreProfilPourJour,
    resoudreSemaineSommeil: resoudreSemaineSommeil,
    calculerProchaineAlarmeClassique: calculerProchaineAlarmeClassique,
    calculerProchainsEvenementsSommeil: calculerProchainsEvenementsSommeil,
    calculerProchaineDateLeverProfil: calculerProchaineDateLeverProfil,
    purgerSautsExpires: purgerSautsExpires,
    creerAlarmeSieste: creerAlarmeSieste,
    genererDefiCalcul: genererDefiCalcul,
    calculerProchaineSonnerie: calculerProchaineSonnerie,
    detecterDeclenchements: detecterDeclenchements,
    purgerDeclenches: purgerDeclenches
  };
}));
