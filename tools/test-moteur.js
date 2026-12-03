/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   Tests unitaires du moteur horaire et de la persistance JSON
   Lancer : node tools/test-moteur.js
   ============================================================ */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Moteur = require('../js/moteur-horaire.js');
const Stockage = require('../js/stockage.js');

test('1. Calcul heure de lever avec passage à minuit et même jour', () => {
  const cas1 = Moteur.calculerHeureLever(23, 0, 450); // 23:00 + 7h30
  assert.deepEqual(cas1, { leverH: 6, leverM: 30, passeMinuit: true });

  const cas2 = Moteur.calculerHeureLever(0, 30, 420); // 00:30 + 7h00
  assert.deepEqual(cas2, { leverH: 7, leverM: 30, passeMinuit: false });

  const cas3 = Moteur.calculerHeureLever(23, 30, 30); // 23:30 + 30min = 00:00
  assert.deepEqual(cas3, { leverH: 0, leverM: 0, passeMinuit: true });

  const dureeAjustee = Moteur.calculerDureeDepuisCoucherLever(23, 15, 7, 0);
  assert.equal(dureeAjustee, 465); // 7h45
});

test('2. Alarmes classiques : ponctuelle et récurrente', () => {
  const lundiMatin = new Date(2026, 11, 7, 6, 30, 0); // Lundi 7 déc 2026 06:30

  const ponctuelleMemeJour = {
    id: 'a1', libelle: 'Train', heure: 7, minute: 0, jours: [], active: true
  };
  const occ1 = Moteur.calculerProchaineAlarmeClassique(ponctuelleMemeJour, lundiMatin);
  assert.equal(occ1.date.getDate(), 7);
  assert.equal(occ1.heure, 7);
  assert.equal(occ1.ponctuelle, true);

  const ponctuellePassee = {
    id: 'a2', libelle: 'Tôt', heure: 6, minute: 0, jours: [], active: true
  };
  const occ2 = Moteur.calculerProchaineAlarmeClassique(ponctuellePassee, lundiMatin);
  assert.equal(occ2.date.getDate(), 8); // Lendemain

  const weekendSeulement = {
    id: 'a3', libelle: 'Rando', heure: 8, minute: 15, jours: [6, 7], active: true
  };
  const occ3 = Moteur.calculerProchaineAlarmeClassique(weekendSeulement, lundiMatin);
  assert.equal(Moteur.jourIsoDepuisDate(occ3.date), 6); // Samedi
  assert.equal(occ3.date.getDate(), 12);
});

test('3. Multi-profils de sommeil : priorité explicite et activation la plus récente', () => {
  const pSemaine = {
    id: 'sem', nom: 'Semaine', jours: [1, 2, 3, 4, 5],
    coucherH: 23, coucherM: 0, leverH: 6, leverM: 30, dureeMin: 450,
    actif: true, prioritaire: false, activeLe: 1000, rappelCoucher: true, alarmeLever: true
  };
  const pConges = {
    id: 'conge', nom: 'Vacances', jours: [3, 4, 5],
    coucherH: 0, coucherM: 30, leverH: 9, leverM: 0, dureeMin: 510,
    actif: true, prioritaire: false, activeLe: 2000, rappelCoucher: true, alarmeLever: true
  };

  // Mercredi (3) chevauché : pConges activé plus récemment gagne
  const resMercredi = Moteur.resoudreProfilPourJour([pSemaine, pConges], 3);
  assert.equal(resMercredi.gagnant.id, 'conge');
  assert.equal(resMercredi.chevauchement, true);
  assert.equal(resMercredi.raisonPriorite, 'recent');

  // Si pSemaine est marqué prioritaire, il gagne même s'il a été activé plus tôt
  pSemaine.prioritaire = true;
  const resPrio = Moteur.resoudreProfilPourJour([pSemaine, pConges], 3);
  assert.equal(resPrio.gagnant.id, 'sem');
  assert.equal(resPrio.raisonPriorite, 'prioritaire');
});

test('4. Sommeil : coucher la veille et calcul de la prochaine sonnerie combinée', () => {
  // Dimanche 6 déc 2026 à 21:00
  const dimSoir = new Date(2026, 11, 6, 21, 0, 0);
  const profils = [
    {
      id: 'sem', nom: 'Semaine', jours: [1, 2, 3, 4, 5],
      coucherH: 23, coucherM: 0, leverH: 6, leverM: 30, dureeMin: 450,
      actif: true, prioritaire: false, activeLe: 1000, rappelCoucher: true, alarmeLever: true
    }
  ];

  const evts = Moteur.calculerProchainsEvenementsSommeil(profils, dimSoir);
  assert.ok(evts.prochainCoucher);
  // Le réveil du lundi 7 déc à 06:30 implique un coucher dimanche 6 déc à 23:00
  assert.equal(evts.prochainCoucher.date.getDate(), 6);
  assert.equal(evts.prochainCoucher.heure, 23);
  assert.equal(evts.prochainLever.date.getDate(), 7);
  assert.equal(evts.prochainLever.heure, 6);
  assert.equal(evts.prochainLever.minute, 30);

  // Comparaison avec une alarme classique plus tôt à 05:45 et un snooze encore plus tôt
  const alarmes = [
    { id: 'a1', libelle: 'Matin', heure: 5, minute: 45, jours: [1], active: true }
  ];
  const snoozes = [
    { id: 'sn1', libelle: 'Sieste', cibleTs: new Date(2026, 11, 6, 21, 15, 0).getTime() }
  ];

  const avecSnooze = Moteur.calculerProchaineSonnerie(alarmes, profils, snoozes, dimSoir);
  assert.equal(avecSnooze.source, 'snooze');

  const sansSnooze = Moteur.calculerProchaineSonnerie(alarmes, profils, [], dimSoir);
  assert.equal(sansSnooze.source, 'alarme');
  assert.equal(sansSnooze.heure, 5);
});

test('5. Détection de déclenchement : fenêtre 90 s, passage minuit, anti-doublon et priorité', () => {
  // Passage minuit : coucher prévu à 23:59 dimanche 6, on vérifie à lundi 7 00:00:30
  const apresMinuit = new Date(2026, 11, 7, 0, 0, 30);
  const profilA = {
    id: 'p1', nom: 'Semaine', jours: [1],
    coucherH: 23, coucherM: 59, leverH: 7, leverM: 0, dureeMin: 421,
    actif: true, prioritaire: false, activeLe: 1000, rappelCoucher: true, alarmeLever: true
  };
  const profilB = {
    id: 'p2', nom: 'Doublon ignoré', jours: [1],
    coucherH: 23, coucherM: 59, leverH: 7, leverM: 0, dureeMin: 421,
    actif: true, prioritaire: true, activeLe: 2000, rappelCoucher: true, alarmeLever: true
  };

  const decl1 = Moteur.detecterDeclenchements({
    alarmes: [],
    profils: [profilA, profilB],
    snoozes: [],
    declenches: {},
    maintenant: apresMinuit
  });

  // Seul le profil gagnant (p2 prioritaire) se déclenche, aucun doublon
  assert.equal(decl1.couchers.length, 1);
  assert.equal(decl1.couchers[0].sourceId, 'p2');
  assert.equal(decl1.levers.length, 0);

  // Même minute déjà enregistrée dans declenches -> ne re-déclenche pas
  const mapDecl = {};
  mapDecl[decl1.couchers[0].cleOccurrence] = apresMinuit.getTime();
  const decl2 = Moteur.detecterDeclenchements({
    alarmes: [],
    profils: [profilA, profilB],
    snoozes: [],
    declenches: mapDecl,
    maintenant: new Date(2026, 11, 7, 0, 0, 45)
  });
  assert.equal(decl2.couchers.length, 0);

  // Alarme ponctuelle dans la fenêtre vs hors fenêtre (> 90 s)
  const alarme = { id: 'al1', libelle: 'Colis', heure: 10, minute: 0, jours: [], active: true };
  const dansFenetre = Moteur.detecterDeclenchements({
    alarmes: [alarme],
    profils: [],
    snoozes: [],
    declenches: {},
    maintenant: new Date(2026, 11, 7, 10, 1, 20) // +80s
  });
  assert.equal(dansFenetre.levers.length, 1);
  assert.equal(dansFenetre.levers[0].ponctuelle, true);

  const horsFenetre = Moteur.detecterDeclenchements({
    alarmes: [alarme],
    profils: [],
    snoozes: [],
    declenches: {},
    maintenant: new Date(2026, 11, 7, 10, 1, 40) // +100s
  });
  assert.equal(horsFenetre.levers.length, 0);
});

test('6. Export / Import JSON : aller-retour, fusion, remplacement et validations', () => {
  const etatInitial = {
    alarmes: [
      Stockage.nettoyerAlarme({
        id: 'al-1', libelle: 'Matin', heure: 7, minute: 0, jours: [1, 2, 3, 4, 5], active: true
      })
    ],
    profils: [
      Stockage.nettoyerProfilSommeil({
        id: 'pr-1', nom: 'Semaine', jours: [1, 2, 3, 4, 5],
        coucherH: 23, coucherM: 0, dureeMin: 450, actif: true, prioritaire: false
      })
    ],
    reglages: Stockage.REGLAGES_DEFAUT
  };

  const json = JSON.stringify(Stockage.construireExport(etatInitial));
  const analyse = Stockage.analyserImportJson(json);
  assert.equal(analyse.ok, true);
  assert.equal(analyse.donnees.alarmes.length, 1);
  assert.equal(analyse.donnees.profils.length, 1);

  // Fusion avec un état vide puis avec lui-même (doit ignorer les doublons)
  const fusionNeuf = Stockage.fusionnerDonnees({ alarmes: [], profils: [], reglages: Stockage.REGLAGES_DEFAUT }, analyse.donnees, 'fusion');
  assert.equal(fusionNeuf.ajouteesAlarmes, 1);
  assert.equal(fusionNeuf.ajoutesProfils, 1);

  const fusionDoublon = Stockage.fusionnerDonnees(etatInitial, analyse.donnees, 'fusion');
  assert.equal(fusionDoublon.ajouteesAlarmes, 0);
  assert.equal(fusionDoublon.ajoutesProfils, 0);
  assert.equal(fusionDoublon.ignores, 2);

  // Rejets attendus
  assert.equal(Stockage.analyserImportJson('{invalide').ok, false);
  assert.equal(Stockage.analyserImportJson('{"application":"omni-time","version":1}').ok, false);
  assert.equal(Stockage.analyserImportJson('{"application":"omni-reveil","version":99,"alarmes":[],"profilsSommeil":[]}').ok, false);
  assert.equal(Stockage.analyserImportJson('x'.repeat(Stockage.TAILLE_IMPORT_MAX + 1)).ok, false);

  const heureInvalide = JSON.stringify({
    application: 'omni-reveil',
    version: 1,
    alarmes: [{ libelle: 'Bad', heure: 25, minute: 0, jours: [], active: true }],
    profilsSommeil: []
  });
  assert.equal(Stockage.analyserImportJson(heureInvalide).ok, false);
});
