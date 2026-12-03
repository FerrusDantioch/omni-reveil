/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   OMNI-RÉVEIL — ui-chevet.js
   Mode chevet / nuit grand format :
   - Horloge géante sobre (palette Lavande ou Ambre, 3 luminosités).
   - Maintien d'écran actif opt-in via Screen Wake Lock API.
   - Plein écran optionnel protégé et déverrouillage audio au tap.
   ============================================================ */
(function (root) {
  'use strict';

  const Moteur = root.MoteurHoraire;
  const O = root.OutilsOmni;
  const Ecran = root.EcranOmni;
  const Audio = root.AudioOmni;

  const LIBELLES_LUMINOSITE = {
    normale: 'Normale',
    tamisee: 'Tamisée',
    faible:  'Très faible'
  };

  let ouvert = false;
  let callbacks = {
    obtenirReglages: () => ({}),
    obtenirProchaine: () => null,
    surMajReglages: () => {}
  };

  function appliquerApparence() {
    const ecran = O.$('#ecran-chevet');
    const reg = callbacks.obtenirReglages();
    if (!ecran) return;
    const palette = reg.paletteChevet === 'ambre' ? 'ambre' : 'lavande';
    const lum = ['normale', 'tamisee', 'faible'].includes(reg.luminositeChevet)
      ? reg.luminositeChevet
      : 'tamisee';

    ecran.dataset.palette = palette;
    ecran.dataset.luminosite = lum;

    O.ecrireTexte(
      O.$('#btn-chevet-palette'),
      'Couleur : ' + (palette === 'ambre' ? 'Ambre' : 'Lavande')
    );
    O.ecrireTexte(
      O.$('#btn-chevet-luminosite'),
      'Luminosité : ' + LIBELLES_LUMINOSITE[lum]
    );
    O.ecrireTexte(
      O.$('#btn-chevet-wakelock'),
      Ecran.disponible()
        ? ('Écran allumé : ' + (reg.wakeLockChevet ? 'Oui' : 'Non'))
        : 'Écran allumé : indisponible'
    );
    O.$('#btn-chevet-wakelock').disabled = !Ecran.disponible();

    actualiserStatuts();
  }

  function actualiserStatuts() {
    if (!ouvert) return;
    const reg = callbacks.obtenirReglages();
    let wlTexte = 'Écran : extinction normale';
    if (!Ecran.disponible()) {
      wlTexte = 'Écran : Wake Lock non supporté';
    } else if (reg.wakeLockChevet) {
      wlTexte = Ecran.actif() ? 'Écran maintenu allumé' : 'Écran : en attente de verrou';
    }
    O.ecrireTexte(O.$('#chevet-wakelock-statut'), wlTexte);

    const audioPret = Audio.pret();
    O.ecrireTexte(
      O.$('#chevet-audio-statut'),
      audioPret ? 'Son : prêt' : 'Son : touche l’écran pour activer'
    );
  }

  function actualiserHeure() {
    if (!ouvert) return;
    const maintenant = new Date();
    const reg = callbacks.obtenirReglages();
    const base = Moteur.formaterHeure(maintenant.getHours(), maintenant.getMinutes());
    const heureTxt = reg.afficherSecondesChevet
      ? base + ':' + Moteur.deuxChiffres(maintenant.getSeconds())
      : base;

    O.ecrireTexte(O.$('#chevet-heure'), heureTxt);
    O.ecrireTexte(O.$('#chevet-date'), O.formaterDateFr(maintenant));

    const prochaine = callbacks.obtenirProchaine(maintenant);
    if (prochaine) {
      O.ecrireTexte(
        O.$('#chevet-prochaine'),
        'Réveil ' + Moteur.formaterHeure(prochaine.heure, prochaine.minute) +
        ' · ' + O.formaterJourCourt(prochaine.date, maintenant) +
        ' · ' + prochaine.libelle
      );
    } else {
      O.ecrireTexte(O.$('#chevet-prochaine'), 'Aucune alarme active');
    }
    actualiserStatuts();
  }

  function ouvrir(declencheur) {
    if (ouvert) return;
    ouvert = true;
    Audio.deverrouiller();
    const reg = callbacks.obtenirReglages();
    if (reg.wakeLockChevet) Ecran.garder('chevet');

    appliquerApparence();
    actualiserHeure();

    O.Modales.ouvrir(O.$('#ecran-chevet'), declencheur, {
      focusInitial: O.$('#btn-chevet-quitter'),
      surFermeture: () => {
        ouvert = false;
        Ecran.liberer('chevet');
        if (document.fullscreenElement === O.$('#ecran-chevet') && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      }
    });
  }

  function fermer() {
    if (!ouvert) return;
    O.Modales.fermer(O.$('#ecran-chevet'));
  }

  function estOuvert() {
    return ouvert;
  }

  function initialiser(opts) {
    callbacks = Object.assign(callbacks, opts || {});

    const btnQuitter = O.$('#btn-chevet-quitter');
    if (btnQuitter) btnQuitter.addEventListener('click', fermer);

    O.$('#btn-chevet-palette').addEventListener('click', () => {
      const reg = callbacks.obtenirReglages();
      const suivant = reg.paletteChevet === 'ambre' ? 'lavande' : 'ambre';
      callbacks.surMajReglages({ paletteChevet: suivant });
      appliquerApparence();
    });

    O.$('#btn-chevet-luminosite').addEventListener('click', () => {
      const ordre = ['normale', 'tamisee', 'faible'];
      const reg = callbacks.obtenirReglages();
      const idx = ordre.indexOf(reg.luminositeChevet);
      const suivant = ordre[(idx + 1) % ordre.length];
      callbacks.surMajReglages({ luminositeChevet: suivant });
      appliquerApparence();
    });

    O.$('#btn-chevet-wakelock').addEventListener('click', () => {
      const reg = callbacks.obtenirReglages();
      const actif = !reg.wakeLockChevet;
      callbacks.surMajReglages({ wakeLockChevet: actif });
      if (actif) Ecran.garder('chevet');
      else Ecran.liberer('chevet');
      appliquerApparence();
    });

    O.$('#btn-chevet-plein-ecran').addEventListener('click', () => {
      const ecran = O.$('#ecran-chevet');
      if (document.fullscreenElement === ecran) {
        if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } else if (ecran.requestFullscreen) {
        ecran.requestFullscreen().catch(() => {});
      }
    });

    O.$('#ecran-chevet').addEventListener('click', () => {
      Audio.deverrouiller().then(actualiserStatuts);
    });

    Ecran.surChangement(actualiserStatuts);
    Audio.surEtat(actualiserStatuts);
  }

  root.UiChevet = {
    initialiser: initialiser,
    ouvrir: ouvrir,
    fermer: fermer,
    estOuvert: estOuvert,
    actualiserHeure: actualiserHeure,
    appliquerApparence: appliquerApparence
  };
}(typeof window !== 'undefined' ? window : globalThis));
