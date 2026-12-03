# Omni-Réveil

Réveil et gestionnaire de plages de sommeil multi-profils **100 % hors ligne**, **sans compte** et **sans backend**, conçu pour compléter *Omni-Time* et *Omni-Agenda* dans l'écosystème **Omni-système**. Toutes tes alarmes, tes profils de sommeil et tes réglages restent exclusivement sur ton appareil.

> **Dépôt GitHub :** `omni-reveil` (`https://ferrusdantioch.github.io/omni-reveil/`)

---

## Fonctionnalités principales

### 1. Alarmes classiques & sieste rapide
- Création, modification, activation/désactivation rapide et suppression sécurisée (confirmation en deux appuis).
- Heure précise, libellé court, jours de répétition (`Lun`–`Dim`, ou alarme ponctuelle *Une fois* qui se désactive automatiquement après avoir sonné).
- **Saut d'occurrence (« Passer la prochaine ») :** ignore uniquement la prochaine sonnerie prévue (ex. jour férié) sans modifier la récurrence, avec annulation possible.
- **Sieste rapide en un appui :** préréglages `+ 20 min`, `+ 45 min`, `+ 1 h 30` créant une alarme ponctuelle immédiate.
- Affichage en direct de la **prochaine sonnerie prévue**, en combinant alarmes classiques, répétitions (Snooze) et profils de sommeil actifs.

### 2. Plages de sommeil multi-profils (`Coucher + Durée → Lever`)
- Plusieurs profils enregistrables (ex. *Semaine / Travail*, *Week-end / Repos*) avec activation en un appui.
- Saisie de l'**heure de coucher** et de la **durée de sommeil cible** (préréglages rapides `7 h`, `7 h 30`, `8 h`, `8 h 30`, `9 h` + ajustement fin `± 5 min`) avec **calcul automatique de l'heure de lever** et gestion propre du passage à minuit.
- Ajustement manuel possible de l'heure de lever : affiche la durée réelle résultante et permet en un clic de **mettre la durée à jour** ou de **re-synchroniser** sur le calcul automatique.
- **Activation automatique selon les jours de la semaine (`Lun`–`Dim`)** : frise hebdomadaire claire avec règle explicite en cas de chevauchement (priorité au profil marqué **Prioritaire**, sinon au profil **activé le plus récemment**) et option **« Passer le prochain »** pour sauter une nuit exceptionnelle.
- **Comportement distinct coucher / lever :**
  - **Rappel anticipé optionnel (`15`, `30` ou `45 min` avant le coucher)** : notification discrète et deux notes douces.
  - À l'heure du **coucher** (y compris la veille au soir avant minuit) : bandeau visuel, mélodie descendante douce et notification locale calme (sans sonnerie stridente).
  - À l'heure du **lever** : déclenchement de la véritable alarme plein écran.

### 3. Moteur audio hors ligne, défis anti-rendormissement & Mode chevet
- **Synthèse Web Audio API 100 % locale** avec 4 sonneries (*Aube lavande*, *Carillon doux*, *Impulsion nette*, *Éveil astral*) + **sonnerie personnelle locale stockée dans IndexedDB** (MP3/OGG/WAV/M4A jusqu'à 10 Mo, repli automatique sur *Aube lavande* si indisponible).
- Montée progressive du volume (*fade-in* sur 30 s) et vibration si supportée.
- **Défi anti-rendormissement optionnel** par alarme ou profil : arrêt direct, **maintien 2 secondes** avec jauge de progression, ou **petit calcul mental**.
- Écran de sonnerie très lisible avec **Arrêter** (ou défi) et **Snooze** (durée réglable de 3 à 30 min).
- **Mode chevet / nuit** grand format (palette *Lavande tamisée* ou *Ambre nuit*, 3 niveaux de luminosité, plein écran optionnel, maintien d'écran actif via `Screen Wake Lock` si activé et supporté).
- **Portabilité JSON :** export et import horodatés et versionnés (`application: "omni-reveil"`, `version: 1`) avec validation stricte et choix *Fusionner* ou *Remplacer*.
- **Mises à jour maîtrisées :** Service Worker `omni-reveil-v*` isolé, sans rechargement forcé — un bandeau propose le bouton **« Mettre à jour »** lorsqu'une nouvelle version est prête.

---

## Architecture modulaire

| Fichier | Rôle |
|---|---|
| `index.html` | Structure des vues, onglets, modales, superpositions et CSP stricte |
| `css/styles.css` | Charte Omni-système (`#14111d`, `#1d1929`, `#a777ff`), polices locales, mode chevet |
| `js/theme-init.js` | Pose le thème `omni` avant le premier rendu |
| `js/outils.js` | Utilitaires DOM sans `innerHTML`, dates FR, confirmation 2 appuis, piège de focus modales |
| `js/moteur-horaire.js` | Moteur pur (UMD) : calculs sommeil, chevauchements multi-profils, détection 90 s |
| `js/stockage.js` | Persistance `localStorage` (`omnireveil_*`), nettoyage défensif, export/import JSON |
| `js/son-perso.js` | Stockage local IndexedDB pour la sonnerie personnalisée (max 10 Mo) |
| `js/audio.js` | Synthèse Web Audio API hors ligne, lecture locale, *fade-in*, rappel coucher, vibrations |
| `js/ecran.js` | Gestion multi-raisons du `Wake Lock` |
| `js/notifications.js` | Wrapper `Notification` API / Service Worker |
| `js/ui-alarmes.js` | Interface liste, sieste rapide, saut d'occurrence et éditeur d'alarmes |
| `js/ui-sommeil.js` | Interface frise hebdomadaire, cartes, saut de nuit et éditeur des profils de sommeil |
| `js/ui-chevet.js` | Interface plein écran du mode chevet / nuit |
| `js/app.js` | Orchestrateur : horloge temps réel, défis réveil, réglages, mise à jour SW |
| `sw.js` | Cache hors ligne isolé (`omni-reveil-v2`) et repli offline |
| `.github/workflows/ci.yml` | Intégration continue GitHub Actions (`test-moteur`, `verifier-statique`, sonde HTTP) |
| `manifest.json` | Métadonnées PWA, icônes et raccourcis |
| `fonts/` | Polices embarquées `Oxanium`, `Literata` et `JetBrains Mono` (SIL OFL 1.1) |
| `icons/` | Icônes SVG, PNG (`192`, `512`, `maskable-512`, `apple-touch-icon`) et `favicon.ico` |
| `tools/` | Utilitaires de dev : `generer-icones.js`, `serveur-local.js`, `test-moteur.js`, `verifier-statique.mjs` |

---

## Limites connues d'un réveil en PWA

Un navigateur web ou une Progressive Web App ne dispose pas des privilèges d'une application système native pour sortir un appareil de veille profonde :

1. **Garder l'application active :** laisse l'onglet ou la PWA ouverte (par exemple en **Mode chevet** sur secteur la nuit). Si le navigateur est fermé ou suspendu par l'OS, l'alarme ne peut pas se déclencher toute seule.
2. **Autoriser les notifications :** nécessaires pour afficher le rappel doux de coucher et les alertes lorsque l'application passe en arrière-plan.
3. **Optimisation batterie mobile :** sur Android / iOS, exclus ton navigateur (ou la PWA installée) de l'économiseur/optimisation batterie pour limiter la mise en pause des minuteurs.
4. **Déverrouillage audio du navigateur :** après un rechargement de page, un appui sur l'écran est requis par les navigateurs pour autoriser la lecture audio.
5. **Impératif critique :** pour un rendez-vous critique (avion, examen, train), conserve toujours un réveil natif ou matériel en secours.

---

## Vérifications et tests locaux (Node.js, zéro dépendance)

```bash
# Tests unitaires du moteur horaire, des profils sommeil et de l'import/export JSON
node tools/test-moteur.js

# Audit statique (CSP, zéro innerHTML, zéro ressource externe, cohérence SW/manifest, mentions légales)
node tools/verifier-statique.mjs

# Démarrer un serveur HTTP local pour tester la PWA et le Service Worker (port 5185)
node tools/serveur-local.js
```

---

## Conception, contact et licence

- **Auteur :** **Ferrus Dantioch**, avec l'aide de l'**intelligence artificielle** (l'application elle-même n'utilise aucune IA).
- **Portfolio Omni-système :** https://ferrusdantioch.github.io/omni-systeme/
- **Contact :** `omni-systeme.choking513@passmail.net`

**© 2026 Ferrus Dantioch — Creative Commons BY-NC-ND 4.0**
([Résumé de la licence en français](https://creativecommons.org/licenses/by-nc-nd/4.0/deed.fr))

> **Traduction / explication en français :** Vous pouvez utiliser et partager Omni-Réveil gratuitement et à l'identique en citant l'auteur (**Ferrus Dantioch**) et la licence (**Attribution - Utilisation non commerciale - Pas d'Œuvre dérivée 4.0 International**). Tout usage commercial et toute diffusion d'une version modifiée ou dérivée sans autorisation sont interdits. Le logiciel est fourni « en l'état », sans garantie.

Texte complet de la licence dans [LICENSE](LICENSE). Les polices embarquées restent sous licence SIL Open Font License 1.1 ([POLICES-OFL.txt](POLICES-OFL.txt)).
