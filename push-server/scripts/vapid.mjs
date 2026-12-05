// Génère une paire de clés VAPID et un code d'enregistrement SUR TON MAC.
// Les secrets (clé privée, code) sont écrits uniquement dans push-server/.dev.vars (ignoré par Git, lisible par toi seul)
// et ne sont JAMAIS affichés. Seule la clé publique (qui n'est pas un secret) est affichée.
import { generateVapidKeys } from '../src/webpush.js';
import { writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const file = new URL('../.dev.vars', import.meta.url);
if (existsSync(file) && !process.argv.includes('--force')) {
  console.log('push-server/.dev.vars existe déjà : clés conservées (--force en crée de nouvelles et désabonne les appareils).');
  process.exit(0);
}
const k = await generateVapidKeys(); const code = randomBytes(12).toString('base64url');
writeFileSync(file, `VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}\nREGISTRATION_CODE=${code}\n`, { mode: 0o600 });
console.log('Clés créées dans push-server/.dev.vars (ignoré par Git, droits 600). Aucun secret affiché.');
console.log('Clé PUBLIQUE (pas un secret) : ' + k.publicKey);
