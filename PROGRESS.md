# PROGRESS — 60 DAYS — REBUILD YOURSELF (dépôt `14days-no-excuses`)

_Dernière mise à jour : 2026-12-05_

## État actuel
- **v2.0.1** est publiée sur GitHub Pages (`main` = `ff30e98`, tag `v2.0.1`).
- **v2.1.0 « Notifications et rappels »** est sur la branche `feature/notifications`. Elle n'est **pas publiée**.
  - Centre de rappels, Web Push (serveur `push-server/` prêt à déployer), export et abonnement Apple Calendrier.
  - Tests : 156 unitaires, 144 navigateur sous Chromium et sous WebKit, 11 tests push réels (Chromium + service push de Google, app fermée).
  - À faire par l'utilisateur : déployer le serveur push (`push-server/README.md`), puis valider la publication.

## Évolution « 60 DAYS — REBUILD YOURSELF » (branche `feature/60-days`, version de référence : tag `v1.1.0`)
Décisions (05/12/2026) : départ 05/12/2026 → 02/02/2027 (60 jours), historique des 14 premiers jours archivé et consultable, prières suivies hors score /100 (tableau + stats dédiés), horaires calculés pour Dijon (méthode configurable, modification manuelle, hors ligne), sport : 3 courses + 2 marches rapides le matin, 4 musculations le soir, 1 jour de repos complet, nom du dépôt inchangé.

- [x] **Étape 0 — Fondations** (aucun changement visible, v1.1.1)
  - durée du challenge centralisée : `challengeDays(s)` (`js/cycle.js`), plus aucun « 14 » en dur dans les écrans, calculs, rappels, calendrier, graphiques, courses (semaines dynamiques), bilan, coach
  - cycles : `startNewCycle` / `archiveCurrentCycle` / `archiveView` — les journées ne sont jamais déplacées ni supprimées
  - schéma de données v2 (`challengeDays`, `cycles`) avec migration sans perte
  - copies de sécurité internes (IndexedDB `backup:*`) automatiques avant migration, import, réinitialisation ; les copies « avant-migration » ne sont jamais purgées
  - nom de l'app centralisé dans `js/brand.js`
  - tests : 50/50 unitaires, 86/86 e2e (test des allergies adapté à Playwright 1.65 : clic sur la pastille)
- [x] **Étape 1 — 60 DAYS — REBUILD YOURSELF** (v1.2.0)
  - identité : nom, titre, manifeste (nom court « 60 DAYS »), écran de démarrage, icônes « 60 REBUILD » régénérées (`js/brand.js`)
  - bascule automatique unique (`js/rebuild.js`) : copie de sécurité « avant-60-days », cycle de 14 jours archivé jusqu'au 04/12/2026, J1 = 05/12/2026, J60 = 02/02/2027, poids de départ = dernière pesée, objectifs + plan repas recalculés pour 60 jours, aucune journée modifiée
  - calendrier complet 60 jours (Suivi), régularité 60 pastilles (4 lignes de 15), barre de progression avec repères de jalons
  - jalons J15 Fondations, J30 Mi-parcours, J45 Accélération, J60 Rebuild (`js/milestones.js`) : accueil, calendrier (★), coach (message le jour J, annonce 3 jours avant), Bilan (bilan par phase : score, journées réussies, séances, poids, taille)
  - archive consultable : Suivi (calendrier + jour archivé lu avec son propre profil/programme, « Jour x/14 ») et Bilan → Cycles précédents
  - correctif : saisie charge/reps (Sport) sans re-rendu, la valeur « reps » n'est plus perdue et le clavier iOS reste ouvert
  - tests : 72/72 unitaires, 99/99 e2e
  - à noter : le programme sportif garde son cycle hebdomadaire actuel (mention « semaine 2 » après J7) jusqu'à l'étape 3
- [x] **Étape 2 → 7 regroupées — v2.0.0 (mission finale)**
  - **Design** : thème sombre vert sauge, icônes régénérées, tableau de bord en grille (tablette), barre latérale avec les 17 modules (ordinateur ≥ 1024 px), 5 onglets + « Plus » (mobile)
  - **Tableau de bord** (`views/dash.js`) : jour x/60, jours restants, % du parcours, score /100, tâches faites/restantes, graphique de la semaine, sport, KD, trading, prières (indépendant), échéances, dernier bilan du soir, raccourcis
  - **Discipline** (`discipline.js`, `views/discipline.js`) : 21 tâches en 5 catégories (Sport, Trading, KD Studio, Business, Discipline), cochables, renommables, désactivables, ajout/suppression de tâches perso ; validation automatique quand les données le prouvent ; pondération configurable ramenée à 100 ; **prières jamais dans le score**. L'ancien score (6 composantes) reste utilisé pour l'archive des 14 jours.
  - **Sport** (`program60.js`) : 3 courses + 2 marches rapides le matin, 4 muscu le soir (haut A / bas A / haut B / bas B), 1 repos complet, 1 récupération active, semaines 4 et 8 allégées, progression ≈ 10 %/sem., conseils d'adaptation à la fatigue ; séances modifiables (nom, séries, reps, repos, charge, ordre) avec copie figée des séances commencées ; journal cardio (type, km, durée, allure, difficulté, commentaire, kcal estimées seulement avec un poids réel) ; **1re séance réelle du 05/12/2026 : course 5,71 km, 45 min, 7:53 /km** ; onglet Physique : objectif **70 kg**, **poids de départ vide tant que tu ne le saisis pas** (objectifs provisoires jusque-là)
  - **Nutrition** : halal (sans porc, viandes « halal » sur la liste), sans avoine/muesli, riz ≤ 75 g cru, 3 repas + 1 collation, déficit modéré ; onglet Recettes retiré ; **listes de courses hebdomadaires S1–S9** (7 jours, 6 catégories imposées, budget, cases, quantités modifiables, ajout/retrait, régénération avec historique, partage, CSV)
  - **Prières** (`prayers.js`) : calcul astronomique local (hors ligne), Dijon par défaut, 6 méthodes (UOIF par défaut), Asr standard/hanafi, ajustements permanents, horaires manuels par jour, 18 villes + coordonnées, fuseau auto (voyages), statut à l'heure / en retard / non accomplie, Coran / Dhikr / Invocations, stats 7 jours et 60 jours, série, historique, notifications (app ouverte) et export .ics
  - **Journal du soir** : 7 questions + réflexion, gratitude, victoire, leçon, notes ; enregistrement pendant la frappe ; historique, recherche par mot-clé et par dates, CSV
  - **KD Studio** (`crm.js`) : CRM complet (champs et 7 statuts demandés), historique des statuts et relances, entonnoir, CA du mois + récurrent vs objectif 10 000 €, graphique 6 mois, échéances, suppression confirmée (copie de sécurité avant), CSV
  - **Trading NQ/MNQ** (`trading.js`) : trades (captures, session, setup, sens, entrée/SL/TP, risque calculé, résultat, R, émotions, erreurs, leçons, plan respecté), stats (réussite, profit factor, gains/pertes moyens, drawdown, par jour/semaine, courbe), comptes prop firm (objectif, perte max, perte jour, alertes de protection) ; aucune donnée fictive, aucune incitation au risque
  - **Business** (`ideas.js`) : fiches complètes, 4 statuts, tableau comparatif triable (bénéfice, marge, remboursement, score indicatif)
  - **Bilans** (`reviews.js`) : J7, J14 … J56, J60 calculés sur les données réelles, enregistrés automatiquement le lendemain et conservés, notes personnelles
  - **Données** : schéma v3 (ajouts seulement), copie « avant-modules-60-days » puis mise à niveau unique ; copies de sécurité **jamais effacées automatiquement**, liste + restauration (l'état courant est sauvegardé avant) ; exports CSV (suivi, cardio, prières, KD, trading, journal, courses) ; JSON inchangé
  - tests : 119/119 unitaires, 135/135 navigateur (iPhone 14 + ordinateur 1440 px)

## Fonctionnalités terminées
- [x] Architecture PWA (manifest, service worker hors ligne, icônes iOS, plein écran)
- [x] Questionnaire initial + modification du profil (âge, sexe, taille, poids, cible, niveau, activité, séances, préférences, allergies, dégoûts, heure d'entraînement, heure de coucher)
- [x] Calculs : Mifflin-St Jeor, TDEE, déficit plafonné, calories, protéines, glucides, lipides, eau ; analyse honnête de l'objectif −3 kg
- [x] Tableau de bord complet (jour, compte à rebours, poids, nutrition, activité, discipline, régularité)
- [x] Calculateur alimentaire : recherche locale + Open Food Facts, scan code-barres (ZXing), manuel, modifier, supprimer, remplacer, dupliquer, historique, crus/cuits
- [x] Programme alimentaire 14 jours, remplacement d'ingrédients/repas avec macros recalculées, préparation, liste de courses + budget, batch cooking, recettes perso
- [x] Programme sportif 14 jours (muscu A/B/C, cardio, récup, repos), progression semaine 2, cases à cocher, charges/reps, historique, séances restantes, section cardio
- [x] Coach : messages selon les données, séances manquées, reports, excuses (douleur/maladie → repos sans pénalité), bilan de discipline, chat local + IA optionnelle
- [x] Rappels configurables, notifications iOS (app ouverte), rappels manqués, rappel spécial séance non validée, export calendrier .ics
- [x] Journal + calendrier, mensurations, photos locales
- [x] Score /100 détaillé, moyenne 7 j, meilleur/pire jour, régularité, historique
- [x] Bilan 14 jours (graphiques, erreurs, points forts, recommandations, export PDF/texte)
- [x] Sauvegarde IndexedDB + localStorage, export/import JSON
- [x] **v1.1.0 SUIVI QUOTIDIEN** (onglet « Suivi » : remplace « Journal », l'ancien lien #journal redirige) :
  - check-in du matin (poids + heure de pesée, comparaison veille / départ 77 kg, avertissement fluctuations), sommeil (coucher/réveil → durée auto, qualité /10, réveils, fatigue), énergie, motivation, récupération, courbatures /10, humeur
  - compteur d'eau +150/250/330/500/autre (max 1,5 L par saisie, alerte au-delà de 5 L/j), historique horodaté, % objectif
  - activité : pas, distance (saisie ou estimée : pas × 0,415 × taille), durée sportive
  - tableau de contrôle 8 objectifs coché automatiquement (aussi sur l'accueil), bilan du soir « BILAN DU JOUR X/14 » (chiffres + bien fait / raté / à améliorer / point faible / priorité), copiable
  - calendrier 14 jours (complète / partielle / non renseignée / R = récupération), tout jour passé est ouvrable et modifiable
  - écran Statistiques : poids, taille, score, calories, protéines, glucides+lipides, eau, pas, durée, force (volume), sommeil/récupération/performance ; détail d'un jour ; comparaison de 2 jours
  - nutrition : heure de chaque aliment, fibres, catégorie « Extras », répartition des macros en %, copier un repas d'un autre jour
  - sport : bouton Démarrer/Terminer + heures modifiables, durée réelle → dépense estimée, case par série + minuteur de repos, RPE /10, comparaison avec la séance précédente du même type
  - corps : ventre, hanches, tableau semaine par semaine, photos par pose (face/profil/dos) avec avant/maintenant côte à côte
  - coach : analyse des tendances sur 3 jours (sous/sur-alimentation, protéines, séances ratées, sommeil, récupération, hydratation, progrès poids/taille, habitudes qui montent ou baissent)
  - rappels ajoutés : hydratation 11 h et 14 h 30 (seulement si en retard sur le rythme), dîner 20 h, journal 22 h ; tous réglables
  - migration automatique sans perte : énergie/motivation /5 → /10, eau → historique

## Profil réel (corrigé le 2026-11-26)
- 23 ans, 174 cm, 77 kg, cible 74 kg (−3 kg), homme, modérément actif (modifiable dans Réglages).
- BMR Mifflin-St Jeor = 10×77 + 6,25×174 − 5×23 + 5 = **1748 kcal** · TDEE ×1,55 = **2709 kcal**
- Objectif **2170 kcal** (déficit 539 kcal) · Protéines **152 g** · Glucides **253 g** · Lipides **61 g** · Eau **2,7 L** (3,2 L jours d'entraînement)
- Le formulaire du premier lancement est pré-rempli avec ces valeurs. Tout profil stocké à 86 kg / 178 cm (anciennes valeurs de test) est corrigé automatiquement au démarrage, objectifs et programme des jours restants recalculés, historique conservé.
- Les valeurs 86 kg / 178 cm n'existaient que dans les tests et un exemple ; elles ne sont plus utilisées nulle part (sauf la condition de migration dans `js/store.js`).

## Fonctionnalités restantes
- [ ] Publier sur GitHub Pages → URL HTTPS + QR code (bloqué : il faut que Karim connecte GitHub à Claude et crée le dépôt public `14days-no-excuses`)
- [ ] Test réel sur iPhone (installation écran d'accueil, notification de test) une fois en ligne

## Tests (dernier passage)
- `npm test` : 34/34 tests unitaires réussis (calculs, plans, programme, score, coach, sommeil, eau, distance, contrôle, bilan du soir, tendances du coach, migration v1.1).
- `tests/e2e.cjs` (Chromium, iPhone 14 émulé) : 82/82 réussis (dont chaque champ du suivi, eau, sommeil auto, échelles /10, contrôle, bilan, statistiques, Extras/fibres, séries/RPE/durée, ventre/hanches, photos par pose, modification d'un jour passé, absence de débordement sur 6 écrans, migration du profil), dont fermeture complète du navigateur puis réouverture (données intactes), reprise depuis IndexedDB seul, fonctionnement hors ligne, aucune erreur JS.
- Non testable hors iPhone réel : notification système iOS, ajout à l'écran d'accueil, caméra (scan).

## Erreurs rencontrées → solutions
- Débordement horizontal (champs kg/reps, rappels) → `min-width: 0` sur les champs + grilles `minmax(0,1fr)`.
- Conflit de classe `.wrap` (conteneur vs flex-wrap) → conteneur renommé `.appwrap`.
- Avalanche de « rappels manqués » le jour 1 → les rappels déjà passés au moment de l'inscription sont ignorés ; max 3 affichés.
- Classe `.check` partagée (case exercice vs libellé) → libellé renommé `.checkline`.
- Programme : « 4 séances/sem. » donnait 5 séances → motifs hebdo corrigés (séances = muscu + cardio structuré).
- Saisie dans le Suivi : un re-rendu immédiat fermait le clavier iOS → enregistrement immédiat, affichage rafraîchi à la sortie du champ.
- Heures (input time) trop larges sur 3 colonnes → 2 colonnes.
- Le terminal du Mac (VM Claude) n'a pas d'accès internet : dépendances/tests navigateur exécutés côté cloud, tests unitaires et serveur local exécutés sur le Mac.

## Fichiers
```
index.html, manifest.webmanifest, sw.js, server.mjs, package.json, README.md, PROGRESS.md
css/app.css
icons/ (icon-192, icon-512, icon-maskable-512, apple-touch-icon)
js/app.js (navigation, événements)  js/store.js (IndexedDB)  js/util.js  js/ui.js  js/charts.js
js/foods.js (base nutritionnelle)  js/nutrition.js (calculs)  js/meals.js (générateur de repas)
js/training.js (programme)  js/score.js (score/statistiques)  js/coach.js (coach)  js/notify.js (rappels, .ics)  js/off.js (Open Food Facts, scan)
js/tracking.js (suivi quotidien, bilan du soir)
js/views/ home, nutrition, sport, suivi, stats, coach, body, report, settings, onboarding
js/vendor/zxing.min.js
tests/unit.mjs, tests/e2e.cjs
```

## Commandes utiles
```bash
npm start      # http://localhost:5173
npm test       # tests unitaires
npm run test:e2e   # après npm install && npx playwright install chromium
```
Déploiement : incrémenter `VERSION` dans `sw.js`, puis pousser sur GitHub (Pages).

## Étape exacte à reprendre
1. Mettre en service le serveur push : `push-server/README.md` (compte Cloudflare gratuit, clés, `wrangler deploy`).
2. Valider la v2.1.0 (`feature/notifications`), puis, sur décision de l'utilisateur, fusionner dans `main` en avance rapide et pousser.
3. Sur l'iPhone : Plus → Notifications et rappels → connecter le serveur → notification test.
