// Génère une paire de clés VAPID SUR TON MAC. La clé privée n'est écrite que dans push-server/.dev.vars
// (fichier ignoré par Git) et affichée une fois pour `wrangler secret put`. Ne la colle jamais dans le code.
import { generateVapidKeys } from '../src/webpush.js';
import { writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const file = new URL('../.dev.vars', import.meta.url);
if (existsSync(file) && !process.argv.includes('--force')) { console.log('push-server/.dev.vars existe déjà : clés conservées (ajoute --force pour en créer de nouvelles, ce qui désabonne les appareils).'); process.exit(0); }
const k = await generateVapidKeys(); const code = randomBytes(9).toString('base64url');
writeFileSync(file, `VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}\nREGISTRATION_CODE=${code}\n`, { mode: 0o600 });
console.log('Clés créées dans push-server/.dev.vars (ignoré par Git, lisible par toi seul).\n');
console.log('1) Clé PUBLIQUE, à mettre dans wrangler.toml (VAPID_PUBLIC_KEY) :\n   ' + k.publicKey + '\n');
console.log('2) Secrets à donner à Cloudflare (la commande te demandera de coller la valeur) :');
console.log('   npx wrangler secret put VAPID_PRIVATE_KEY   → valeur dans push-server/.dev.vars');
console.log('   npx wrangler secret put REGISTRATION_CODE   → ' + code + '  (à saisir aussi une fois dans l\'app)');
