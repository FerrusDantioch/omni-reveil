/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — stockage.js
   Persistance locale (localStorage) isolée sur l'origine partagée
   ferrusdantioch.github.io (préfixe omnireveil_*), modèles initiaux,
   nettoyage défensif, export et import JSON versionné & horodaté.
   ============================================================ */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    const moteur = require('./moteur-horaire.js');
    module.exports = factory(moteur);
  } else {
    root.StockageOmni = factory(root.MoteurHoraire);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Moteur) {
  'use strict';

  const CLES = Object.freeze({
    alarmes:    'omnireveil_alarmes',
    profils:    'omnireveil_profils',
    reglages:   'omnireveil_reglages',
    snoozes:    'omnireveil_snoozes',
    declenches: 'omnireveil_declenches',
    initialise: 'omnireveil_initialise',
    bannierePwa:'omnireveil_note_pwa_vue'
  });

  const TAILLE_IMPORT_MAX = 512 * 1024;
  const MAX_ELEMENTS = 200;
  const PALETTES_CHEVET = Object.freeze(['lavande', 'ambre']);
  const LUMINOSITES_CHEVET = Object.freeze(['normale', 'tamisee', 'faible']);
  const DUREES_SNOOZE_VALIDES = Object.freeze([3, 5, 10, 15, 20, 30]);

  const REGLAGES_DEFAUT = Object.freeze({
    theme: 'omni',
    volume: 75,
    sonnerieDefaut: 'aube',
    fadeInDefaut: true,
    vibrerDefaut: true,
    snoozeDefaut: 5,
    defiDefaut: 'aucun',
    paletteChevet: 'lavande',
    luminositeChevet: 'tamisee',
    wakeLockChevet: true,
    afficherSecondesChevet: false
  });

  function creerId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function entierBorne(val, min, max, defaut) {
    const n = Math.round(Number(val));
    if (!Number.isFinite(n)) return defaut;
    return Math.min(max, Math.max(min, n));
  }

  function estEntierDansBornes(val, min, max) {
    return typeof val === 'number' && Number.isInteger(val) && val >= min && val <= max;
  }

  function nettoyerSonnerie(val, defaut) {
    return Moteur.SONNERIES.includes(val) ? val : (defaut || 'aube');
  }

  function nettoyerDefi(val, defaut) {
    return Moteur.DEFIS.includes(val) ? val : (defaut || 'aucun');
  }

  function nettoyerSauterDate(val) {
    return Moteur.estDateIsoCourte(val) ? val : null;
  }

  function nettoyerPreRappel(val) {
    const n = Math.round(Number(val));
    return Moteur.PRE_RAPPELS_COUCHER.includes(n) ? n : 0;
  }

  function nettoyerSnoozeMin(val, defaut) {
    const n = Math.round(Number(val));
    if (Number.isFinite(n) && n >= 1 && n <= 60) return n;
    return defaut || 5;
  }

  /* ---------- Lecture / écriture sûres ---------- */

  function lireBrut(cle, parDefaut) {
    try {
      if (typeof localStorage === 'undefined') return parDefaut;
      const texte = localStorage.getItem(cle);
      return texte === null ? parDefaut : JSON.parse(texte);
    } catch (e) {
      return parDefaut;
    }
  }

  function ecrireBrut(cle, valeur) {
    try {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(cle, JSON.stringify(valeur));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------- Nettoyage défensif ---------- */

  function nettoyerReglages(r) {
    const o = (r && typeof r === 'object' && !Array.isArray(r)) ? r : {};
    return {
      theme: 'omni',
      volume: entierBorne(o.volume, 5, 100, REGLAGES_DEFAUT.volume),
      sonnerieDefaut: nettoyerSonnerie(o.sonnerieDefaut, REGLAGES_DEFAUT.sonnerieDefaut),
      fadeInDefaut: typeof o.fadeInDefaut === 'boolean' ? o.fadeInDefaut : REGLAGES_DEFAUT.fadeInDefaut,
      vibrerDefaut: typeof o.vibrerDefaut === 'boolean' ? o.vibrerDefaut : REGLAGES_DEFAUT.vibrerDefaut,
      snoozeDefaut: nettoyerSnoozeMin(o.snoozeDefaut, REGLAGES_DEFAUT.snoozeDefaut),
      defiDefaut: nettoyerDefi(o.defiDefaut, REGLAGES_DEFAUT.defiDefaut),
      paletteChevet: PALETTES_CHEVET.includes(o.paletteChevet) ? o.paletteChevet : REGLAGES_DEFAUT.paletteChevet,
      luminositeChevet: LUMINOSITES_CHEVET.includes(o.luminositeChevet) ? o.luminositeChevet : REGLAGES_DEFAUT.luminositeChevet,
      wakeLockChevet: typeof o.wakeLockChevet === 'boolean' ? o.wakeLockChevet : REGLAGES_DEFAUT.wakeLockChevet,
      afficherSecondesChevet: typeof o.afficherSecondesChevet === 'boolean' ? o.afficherSecondesChevet : REGLAGES_DEFAUT.afficherSecondesChevet
    };
  }

  function nettoyerAlarme(a) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    const libelle = (typeof a.libelle === 'string' && a.libelle.trim())
      ? a.libelle.trim().slice(0, 48)
      : 'Alarme';
    return {
      id: (typeof a.id === 'string' && a.id.trim()) ? a.id.trim().slice(0, 64) : creerId(),
      libelle: libelle,
      heure: entierBorne(a.heure, 0, 23, 7),
      minute: entierBorne(a.minute, 0, 59, 0),
      jours: Moteur.normaliserJours(a.jours),
      active: Boolean(a.active),
      sonnerie: nettoyerSonnerie(a.sonnerie, 'aube'),
      fadeIn: a.fadeIn !== false,
      vibrer: a.vibrer !== false,
      snoozeMin: nettoyerSnoozeMin(a.snoozeMin, 5),
      defi: nettoyerDefi(a.defi, 'aucun'),
      sauterDate: nettoyerSauterDate(a.sauterDate)
    };
  }

  function nettoyerProfilSommeil(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    const nom = (typeof p.nom === 'string' && p.nom.trim())
      ? p.nom.trim().slice(0, 48)
      : 'Profil de sommeil';
    const coucherH = entierBorne(p.coucherH, 0, 23, 23);
    const coucherM = entierBorne(p.coucherM, 0, 59, 0);
    const dureeMin = entierBorne(p.dureeMin, 60, 1440, 450);
    const leverManuel = Boolean(p.leverManuel);
    let leverH;
    let leverM;
    if (leverManuel && p.leverH !== undefined && p.leverM !== undefined) {
      leverH = entierBorne(p.leverH, 0, 23, 6);
      leverM = entierBorne(p.leverM, 0, 59, 30);
    } else {
      const calc = Moteur.calculerHeureLever(coucherH, coucherM, dureeMin);
      leverH = calc.leverH;
      leverM = calc.leverM;
    }

    return {
      id: (typeof p.id === 'string' && p.id.trim()) ? p.id.trim().slice(0, 64) : creerId(),
      nom: nom,
      jours: Moteur.normaliserJours(p.jours),
      coucherH: coucherH,
      coucherM: coucherM,
      dureeMin: dureeMin,
      leverH: leverH,
      leverM: leverM,
      leverManuel: leverManuel,
      actif: Boolean(p.actif),
      prioritaire: Boolean(p.prioritaire),
      activeLe: Number.isFinite(Number(p.activeLe)) ? Number(p.activeLe) : 0,
      rappelCoucher: p.rappelCoucher !== false,
      preRappelMin: nettoyerPreRappel(p.preRappelMin),
      alarmeLever: p.alarmeLever !== false,
      sonnerie: nettoyerSonnerie(p.sonnerie, 'aube'),
      fadeIn: p.fadeIn !== false,
      vibrer: p.vibrer !== false,
      snoozeMin: nettoyerSnoozeMin(p.snoozeMin, 5),
      defi: nettoyerDefi(p.defi, 'aucun'),
      sauterDate: nettoyerSauterDate(p.sauterDate)
    };
  }

  function nettoyerSnooze(s) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
    if (!Number.isFinite(Number(s.cibleTs))) return null;
    return {
      id: (typeof s.id === 'string' && s.id) ? s.id : creerId(),
      sourceId: (typeof s.sourceId === 'string') ? s.sourceId : '',
      libelle: (typeof s.libelle === 'string' && s.libelle.trim()) ? s.libelle.trim().slice(0, 48) : 'Alarme',
      cibleTs: Number(s.cibleTs),
      sonnerie: nettoyerSonnerie(s.sonnerie, 'aube'),
      fadeIn: s.fadeIn !== false,
      vibrer: s.vibrer !== false,
      snoozeMin: nettoyerSnoozeMin(s.snoozeMin, 5),
      defi: nettoyerDefi(s.defi, 'aucun')
    };
  }

  function modelesInitiaux() {
    const alarmes = [
      nettoyerAlarme({
        id: 'modele-reveil-matinal',
        libelle: 'Réveil matinal',
        heure: 7,
        minute: 0,
        jours: [1, 2, 3, 4, 5],
        active: false,
        sonnerie: 'aube',
        fadeIn: true,
        vibrer: true,
        snoozeMin: 5
      })
    ];

    const profils = [
      nettoyerProfilSommeil({
        id: 'modele-semaine',
        nom: 'Semaine / Travail',
        jours: [1, 2, 3, 4, 5],
        coucherH: 23,
        coucherM: 0,
        dureeMin: 450,
        leverManuel: false,
        actif: false,
        prioritaire: false,
        activeLe: 0,
        rappelCoucher: true,
        alarmeLever: true,
        sonnerie: 'aube',
        fadeIn: true,
        vibrer: true,
        snoozeMin: 5
      }),
      nettoyerProfilSommeil({
        id: 'modele-weekend',
        nom: 'Week-end / Repos',
        jours: [6, 7],
        coucherH: 0,
        coucherM: 0,
        dureeMin: 510,
        leverManuel: false,
        actif: false,
        prioritaire: false,
        activeLe: 0,
        rappelCoucher: true,
        alarmeLever: true,
        sonnerie: 'carillon',
        fadeIn: true,
        vibrer: true,
        snoozeMin: 10
      })
    ];

    return { alarmes: alarmes, profils: profils };
  }

  function chargerTout() {
    const dejaInit = Boolean(lireBrut(CLES.initialise, false));
    let alarmesRaw = lireBrut(CLES.alarmes, null);
    let profilsRaw = lireBrut(CLES.profils, null);
    const reglages = nettoyerReglages(lireBrut(CLES.reglages, null));

    if (!dejaInit && !Array.isArray(alarmesRaw) && !Array.isArray(profilsRaw)) {
      const def = modelesInitiaux();
      alarmesRaw = def.alarmes;
      profilsRaw = def.profils;
      ecrireBrut(CLES.alarmes, alarmesRaw);
      ecrireBrut(CLES.profils, profilsRaw);
      ecrireBrut(CLES.reglages, reglages);
      ecrireBrut(CLES.initialise, true);
    }

    const maintenant = Date.now();
    const alarmes = Moteur.purgerSautsExpires(
      dedupliquerIds(Array.isArray(alarmesRaw) ? alarmesRaw.map(nettoyerAlarme).filter(Boolean) : []),
      maintenant
    );
    const profils = Moteur.purgerSautsExpires(
      dedupliquerIds(Array.isArray(profilsRaw) ? profilsRaw.map(nettoyerProfilSommeil).filter(Boolean) : []),
      maintenant
    );
    const snoozesRaw = lireBrut(CLES.snoozes, []);
    const snoozes = Array.isArray(snoozesRaw)
      ? snoozesRaw.map(nettoyerSnooze).filter((s) => s && s.cibleTs >= maintenant - Moteur.FENETRE_RATTRAPAGE_MS)
      : [];
    const declenches = Moteur.purgerDeclenches(lireBrut(CLES.declenches, {}), maintenant);

    return {
      alarmes: alarmes,
      profils: profils,
      reglages: reglages,
      snoozes: snoozes,
      declenches: declenches
    };
  }

  function dedupliquerIds(liste) {
    const vus = new Set();
    return liste.map((item) => {
      const copie = Object.assign({}, item);
      while (vus.has(copie.id)) copie.id = creerId();
      vus.add(copie.id);
      return copie;
    });
  }

  function sauvegarderAlarmes(alarmes) {
    return ecrireBrut(CLES.alarmes, alarmes);
  }

  function sauvegarderProfils(profils) {
    return ecrireBrut(CLES.profils, profils);
  }

  function sauvegarderReglages(reglages) {
    return ecrireBrut(CLES.reglages, reglages);
  }

  function sauvegarderSnoozes(snoozes) {
    return ecrireBrut(CLES.snoozes, snoozes);
  }

  function sauvegarderDeclenches(declenches) {
    return ecrireBrut(CLES.declenches, declenches);
  }

  /* ---------- Export & Import JSON ---------- */

  function construireExport(etat) {
    const alarmes = Array.isArray(etat.alarmes) ? etat.alarmes : [];
    const profils = Array.isArray(etat.profils) ? etat.profils : [];
    const reglages = nettoyerReglages(etat.reglages);

    return {
      application: 'omni-reveil',
      version: 1,
      exporteLe: new Date().toISOString(),
      alarmes: alarmes.map((a) => ({
        id: a.id,
        libelle: a.libelle,
        heure: a.heure,
        minute: a.minute,
        jours: a.jours.slice(),
        active: Boolean(a.active),
        sonnerie: a.sonnerie,
        fadeIn: Boolean(a.fadeIn),
        vibrer: Boolean(a.vibrer),
        snoozeMin: a.snoozeMin,
        defi: a.defi || 'aucun',
        sauterDate: a.sauterDate || null
      })),
      profilsSommeil: profils.map((p) => ({
        id: p.id,
        nom: p.nom,
        jours: p.jours.slice(),
        coucherH: p.coucherH,
        coucherM: p.coucherM,
        dureeMin: p.dureeMin,
        leverH: p.leverH,
        leverM: p.leverM,
        leverManuel: Boolean(p.leverManuel),
        actif: Boolean(p.actif),
        prioritaire: Boolean(p.prioritaire),
        activeLe: Number(p.activeLe) || 0,
        rappelCoucher: Boolean(p.rappelCoucher),
        preRappelMin: p.preRappelMin || 0,
        alarmeLever: Boolean(p.alarmeLever),
        sonnerie: p.sonnerie,
        fadeIn: Boolean(p.fadeIn),
        vibrer: Boolean(p.vibrer),
        snoozeMin: p.snoozeMin,
        defi: p.defi || 'aucun',
        sauterDate: p.sauterDate || null
      })),
      reglages: reglages
    };
  }

  function validerAlarmeImport(a) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    if (typeof a.libelle !== 'string') return null;
    const libelle = a.libelle.trim();
    if (libelle.length < 1 || libelle.length > 48) return null;
    if (!estEntierDansBornes(a.heure, 0, 23)) return null;
    if (!estEntierDansBornes(a.minute, 0, 59)) return null;
    if (!Array.isArray(a.jours)) return null;
    for (let i = 0; i < a.jours.length; i++) {
      if (!estEntierDansBornes(a.jours[i], 1, 7)) return null;
    }
    if (typeof a.active !== 'boolean') return null;
    if (a.sonnerie !== undefined && !Moteur.SONNERIES.includes(a.sonnerie)) return null;
    if (a.snoozeMin !== undefined && !estEntierDansBornes(a.snoozeMin, 1, 60)) return null;
    if (a.defi !== undefined && !Moteur.DEFIS.includes(a.defi)) return null;
    if (a.sauterDate !== undefined && a.sauterDate !== null && !Moteur.estDateIsoCourte(a.sauterDate)) return null;

    return nettoyerAlarme(a);
  }

  function validerProfilImport(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    if (typeof p.nom !== 'string') return null;
    const nom = p.nom.trim();
    if (nom.length < 1 || nom.length > 48) return null;
    if (!Array.isArray(p.jours)) return null;
    for (let i = 0; i < p.jours.length; i++) {
      if (!estEntierDansBornes(p.jours[i], 1, 7)) return null;
    }
    if (!estEntierDansBornes(p.coucherH, 0, 23)) return null;
    if (!estEntierDansBornes(p.coucherM, 0, 59)) return null;
    if (!estEntierDansBornes(p.dureeMin, 60, 1440)) return null;
    if (p.leverH !== undefined && !estEntierDansBornes(p.leverH, 0, 23)) return null;
    if (p.leverM !== undefined && !estEntierDansBornes(p.leverM, 0, 59)) return null;
    if (typeof p.actif !== 'boolean') return null;
    if (p.sonnerie !== undefined && !Moteur.SONNERIES.includes(p.sonnerie)) return null;
    if (p.snoozeMin !== undefined && !estEntierDansBornes(p.snoozeMin, 1, 60)) return null;
    if (p.defi !== undefined && !Moteur.DEFIS.includes(p.defi)) return null;
    if (p.preRappelMin !== undefined && !Moteur.PRE_RAPPELS_COUCHER.includes(p.preRappelMin)) return null;
    if (p.sauterDate !== undefined && p.sauterDate !== null && !Moteur.estDateIsoCourte(p.sauterDate)) return null;

    return nettoyerProfilSommeil(p);
  }

  function analyserImportJson(texte) {
    if (typeof texte !== 'string' || texte.length === 0) {
      return { ok: false, erreur: 'Le fichier est vide.' };
    }
    if (texte.length > TAILLE_IMPORT_MAX) {
      return { ok: false, erreur: 'Ce fichier dépasse la taille maximale autorisée (512 Ko).' };
    }

    let donnees;
    try {
      donnees = JSON.parse(texte);
    } catch (e) {
      return { ok: false, erreur: 'Ce fichier n’est pas un JSON valide.' };
    }

    if (!donnees || typeof donnees !== 'object' || Array.isArray(donnees)) {
      return { ok: false, erreur: 'Format de sauvegarde non reconnu.' };
    }
    if (donnees.application !== 'omni-reveil') {
      return { ok: false, erreur: 'Ce fichier ne provient pas d’Omni-Réveil.' };
    }
    if (donnees.version !== 1) {
      return { ok: false, erreur: 'Version de sauvegarde non prise en charge.' };
    }
    if (!Array.isArray(donnees.alarmes) || !Array.isArray(donnees.profilsSommeil)) {
      return { ok: false, erreur: 'Structure incomplète : alarmes ou profils manquants.' };
    }
    if (donnees.alarmes.length > MAX_ELEMENTS || donnees.profilsSommeil.length > MAX_ELEMENTS) {
      return { ok: false, erreur: 'Trop d’éléments dans la sauvegarde (maximum ' + MAX_ELEMENTS + ').' };
    }

    const alarmes = [];
    for (let i = 0; i < donnees.alarmes.length; i++) {
      const a = validerAlarmeImport(donnees.alarmes[i]);
      if (!a) {
        return { ok: false, erreur: 'Alarme invalide à l’index ' + (i + 1) + '.' };
      }
      alarmes.push(a);
    }

    const profils = [];
    for (let i = 0; i < donnees.profilsSommeil.length; i++) {
      const p = validerProfilImport(donnees.profilsSommeil[i]);
      if (!p) {
        return { ok: false, erreur: 'Profil de sommeil invalide à l’index ' + (i + 1) + '.' };
      }
      profils.push(p);
    }

    const reglages = donnees.reglages ? nettoyerReglages(donnees.reglages) : null;
    return {
      ok: true,
      donnees: {
        exporteLe: typeof donnees.exporteLe === 'string' ? donnees.exporteLe : null,
        alarmes: dedupliquerIds(alarmes),
        profils: dedupliquerIds(profils),
        reglages: reglages
      }
    };
  }

  function memeContenuAlarme(a, b) {
    return a.libelle === b.libelle &&
      a.heure === b.heure &&
      a.minute === b.minute &&
      a.sonnerie === b.sonnerie &&
      JSON.stringify(a.jours) === JSON.stringify(b.jours);
  }

  function memeContenuProfil(a, b) {
    return a.nom === b.nom &&
      a.coucherH === b.coucherH &&
      a.coucherM === b.coucherM &&
      a.dureeMin === b.dureeMin &&
      a.leverH === b.leverH &&
      a.leverM === b.leverM &&
      JSON.stringify(a.jours) === JSON.stringify(b.jours);
  }

  function fusionnerDonnees(existant, importe, mode) {
    if (mode === 'remplacement') {
      return {
        alarmes: importe.alarmes.slice(),
        profils: importe.profils.slice(),
        reglages: importe.reglages || existant.reglages,
        ajouteesAlarmes: importe.alarmes.length,
        ajoutesProfils: importe.profils.length,
        ignores: 0
      };
    }

    const alarmes = existant.alarmes.slice();
    const idsAlarmes = new Set(alarmes.map((a) => a.id));
    let ajouteesAlarmes = 0;
    let ignores = 0;

    for (let i = 0; i < importe.alarmes.length; i++) {
      const imp = Object.assign({}, importe.alarmes[i]);
      const doublon = alarmes.find((e) => e.id === imp.id || memeContenuAlarme(e, imp));
      if (doublon) {
        ignores++;
        continue;
      }
      while (idsAlarmes.has(imp.id)) imp.id = creerId();
      idsAlarmes.add(imp.id);
      alarmes.push(imp);
      ajouteesAlarmes++;
    }

    const profils = existant.profils.slice();
    const idsProfils = new Set(profils.map((p) => p.id));
    let ajoutesProfils = 0;

    for (let i = 0; i < importe.profils.length; i++) {
      const imp = Object.assign({}, importe.profils[i]);
      const doublon = profils.find((e) => e.id === imp.id || memeContenuProfil(e, imp));
      if (doublon) {
        ignores++;
        continue;
      }
      while (idsProfils.has(imp.id)) imp.id = creerId();
      idsProfils.add(imp.id);
      profils.push(imp);
      ajoutesProfils++;
    }

    return {
      alarmes: alarmes,
      profils: profils,
      reglages: existant.reglages,
      ajouteesAlarmes: ajouteesAlarmes,
      ajoutesProfils: ajoutesProfils,
      ignores: ignores
    };
  }

  function exporterFichierJson(etat) {
    const contenu = JSON.stringify(construireExport(etat), null, 2);
    const blob = new Blob([contenu], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = 'omni-reveil-sauvegarde-' + Moteur.cleDateLocale(new Date()) + '.json';
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function demanderStockagePersistant() {
    if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.persist !== 'function') {
      return;
    }
    const check = typeof navigator.storage.persisted === 'function'
      ? navigator.storage.persisted().catch(() => false)
      : Promise.resolve(false);
    check.then((deja) => {
      if (!deja) return navigator.storage.persist();
    }).catch(() => {});
  }

  return {
    CLES: CLES,
    TAILLE_IMPORT_MAX: TAILLE_IMPORT_MAX,
    REGLAGES_DEFAUT: REGLAGES_DEFAUT,
    DUREES_SNOOZE_VALIDES: DUREES_SNOOZE_VALIDES,
    creerId: creerId,
    lireBrut: lireBrut,
    ecrireBrut: ecrireBrut,
    nettoyerReglages: nettoyerReglages,
    nettoyerAlarme: nettoyerAlarme,
    nettoyerProfilSommeil: nettoyerProfilSommeil,
    nettoyerSnooze: nettoyerSnooze,
    chargerTout: chargerTout,
    sauvegarderAlarmes: sauvegarderAlarmes,
    sauvegarderProfils: sauvegarderProfils,
    sauvegarderReglages: sauvegarderReglages,
    sauvegarderSnoozes: sauvegarderSnoozes,
    sauvegarderDeclenches: sauvegarderDeclenches,
    construireExport: construireExport,
    analyserImportJson: analyserImportJson,
    fusionnerDonnees: fusionnerDonnees,
    exporterFichierJson: exporterFichierJson,
    demanderStockagePersistant: demanderStockagePersistant
  };
}));
