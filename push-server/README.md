# Serveur push de 60 DAYS (notifications app fermée)

GitHub Pages n'héberge que des fichiers : il ne peut pas envoyer de notification à heure fixe.
Ce dossier contient le petit serveur qui le fait. C'est une **Cloudflare Worker** (offre gratuite, sans carte bancaire).
Elle ne calcule rien : l'app lui transmet la liste de tes rappels (sport selon ton programme, eau, bilan,
prières aux horaires calculés), et la Worker les envoie à l'heure.

**Fonctionnement.** Les abonnements sont gardés dans un **Durable Object**, un stockage Cloudflare à cohérence forte
inclus dans l'offre gratuite. Il programme une **alarme** à l'heure exacte du prochain rappel. Une tâche planifiée toutes
les 5 minutes sert de filet de sécurité. Un curseur « envoyé jusqu'à » rattrape un retard (10 min au plus) sans jamais
envoyer deux fois. Un appareil qui vient de s'inscrire ne reçoit pas les rappels déjà passés.
(La tâche « chaque minute » de la première version perdait des rappels : Cloudflare saute parfois des exécutions.)

**Serveur en service** : `https://sixty-days-push.sixty-days-push.workers.dev`. Le namespace KV `sixty-days-push-KV`
est conservé tel quel, mais n'est plus utilisé.

## Ce que le serveur stocke
- l'adresse push de ton iPhone (fournie par Apple) et ses clés publiques de chiffrement ;
- la liste des rappels à venir : heure, titre, texte. **Aucune donnée de santé, de poids ni de journal.**

## Sécurité
- La **clé privée VAPID** n'existe que sur ton Mac (`push-server/.dev.vars`, ignoré par Git) et dans les secrets Cloudflare.
  Elle n'est jamais dans le code public ni sur GitHub.
- L'inscription exige un **code d'enregistrement** (secret `REGISTRATION_CODE`) et le nombre d'appareils est limité (5).
- Chaque appareil reçoit un jeton secret, conservé uniquement sous forme hachée, exigé pour modifier, tester ou supprimer.
- L'abonnement calendrier a son propre jeton, en lecture seule.
- Seuls les services push officiels sont acceptés (Apple, Google, Mozilla, Microsoft). Les tailles sont limitées.
  Les appels ne sont acceptés que depuis l'adresse de l'app (CORS).

## Mise en service (environ 15 minutes, à faire par toi)

Toutes les commandes se lancent dans le Terminal du Mac.

1. **Crée un compte Cloudflare gratuit** sur https://dash.cloudflare.com/sign-up. C'est ton compte : je ne peux pas le créer pour toi.
2. **Génère les clés** (sur ton Mac, rien n'est envoyé) :
   ```bash
   cd ~/Documents/14days-no-excuses
   npm run push:keys
   ```
   La commande affiche la **clé publique** et le **code d'enregistrement**. La clé privée est enregistrée dans `push-server/.dev.vars`.
3. **Connecte-toi à Cloudflare** (une page s'ouvre dans le navigateur) :
   ```bash
   cd push-server
   npx wrangler login
   ```
4. **Crée le stockage** :
   ```bash
   npx wrangler kv namespace create KV
   ```
   Copie l'`id` affiché dans `wrangler.toml`, à la place de `A_REMPLACER` sous `[[kv_namespaces]]`.
5. Dans `wrangler.toml`, remplace `VAPID_PUBLIC_KEY = "A_REMPLACER"` par la clé publique de l'étape 2.
6. **Donne les deux secrets à Cloudflare** (après le premier déploiement), directement depuis le fichier, sans les afficher :
   ```bash
   grep '^VAPID_PRIVATE_KEY=' .dev.vars | cut -d= -f2- | tr -d '\n' | npx wrangler secret put VAPID_PRIVATE_KEY
   grep '^REGISTRATION_CODE=' .dev.vars | cut -d= -f2- | tr -d '\n' | npx wrangler secret put REGISTRATION_CODE
   ```
7. **Déploie** :
   ```bash
   npx wrangler deploy
   ```
   L'adresse s'affiche, par exemple `https://sixty-days-push.ton-nom.workers.dev`.
8. **Vérifie** :
   ```bash
   curl https://sixty-days-push.ton-nom.workers.dev/health
   ```
   La réponse attendue est `"ok":true`.

## Sur l'iPhone
1. L'app (version 2.1.0 ou plus) doit être ouverte **depuis son icône sur l'écran d'accueil**. iOS 16.4 minimum.
2. Va dans Plus → **Notifications et rappels**.
3. Colle l'adresse du serveur et le code d'enregistrement, puis touche **Connecter les notifications push**.
4. Accepte la demande d'autorisation d'iOS.
5. Touche **Envoyer une notification test**. Verrouille l'iPhone ou ferme l'app : la notification doit arriver en quelques secondes.
6. Optionnel : touche **S'abonner dans Calendrier**. Le calendrier se met alors à jour tout seul, sans doublons.
   Dans Réglages iPhone → Calendrier → Comptes → Calendriers abonnés, laisse les alertes activées
   (« Supprimer les alertes » désactivé).

## Test local, sans Cloudflare
```bash
npm run push:keys          # une fois
npm run push:dev           # serveur local sur http://localhost:8787 (même code que la Worker)
npm run test:push          # test réel de bout en bout (Chromium + service push de Google, app fermée)
# Contre le serveur déployé (le code d'enregistrement est lu dans .dev.vars, jamais affiché) :
PUSH_URL=https://sixty-days-push.sixty-days-push.workers.dev APP_URL=http://localhost:5173 node tests/push-real.cjs
```

## Limites connues
- **Précision** : l'alarme part à l'heure exacte (mesuré : moins de 0,1 s). Si Cloudflare la retarde, le filet de sécurité
  rattrape le rappel dans les 5 minutes. Apple peut retarder une notification si l'iPhone est en mode économie d'énergie,
  sans réseau, ou si un mode Concentration la filtre.
- **Mise à jour du planning** : la liste est envoyée au serveur à l'ouverture de l'app et après chaque changement.
  Elle couvre toute la durée du challenge. Si tu n'ouvres pas l'app pendant très longtemps, le serveur envoie un
  message pour t'inviter à l'ouvrir.
- **Rappels identiques** : le serveur ne voit pas tes résultats. Il envoie donc le rappel de séance même si tu l'as
  déjà faite, sauf si l'app a été ouverte depuis.
- **Offre gratuite Cloudflare** : Workers et Durable Objects inclus, avec des quotas quotidiens très au-dessus de ce qu'utilise une personne.
- **Navigateur de test** : le service push de Google refuse parfois un abonnement créé par le Chromium automatisé (constaté 2 fois sur une dizaine). Ce n'est pas lié au serveur ; un nouveau passage réussit.
