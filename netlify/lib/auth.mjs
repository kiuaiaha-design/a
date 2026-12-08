// Authentification du commandement.
// Le mot de passe n'est écrit nulle part : seule son empreinte (scrypt + sel) est ici.
// Rien à configurer dans Netlify. Pour changer de mot de passe : node tools/hash-password.mjs "nouveau"
// puis remplacez SALT et HASH ci-dessous.
import crypto from 'node:crypto';

const SALT = '561eb1b17c35c74d2ced5c283cc29b04';
const HASH = '977b38e2198d0a497385631628b7bf1603b4424a496a239c13fd78b333dbfff28acb1a431643b14eb7aeafcb4d7bff065e7a1723c3f8b8dc17186e79de13df94';

export function checkPassword(pw) {
  const h = crypto.scryptSync(String(pw ?? '').slice(0, 200), Buffer.from(SALT, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(h, Buffer.from(HASH, 'hex'));
}

// Jeton de session : « expiration.signature ». Le mot de passe ne circule qu'à la connexion.
// La clé de signature est aléatoire et gardée côté serveur (stockage Netlify), pas dans le dépôt.
export const SESSION_MS = 12 * 3600 * 1000;
const sign = (secret, exp) => crypto.createHmac('sha256', secret).update(String(exp)).digest('hex');

export function makeToken(secret) {
  const exp = Date.now() + SESSION_MS;
  return { token: `${exp}.${sign(secret, exp)}`, exp };
}
export function checkToken(secret, token) {
  const [exp, sig] = String(token || '').split('.');
  if (!exp || !sig || !(Number(exp) > Date.now())) return false;
  const good = Buffer.from(sign(secret, exp)), got = Buffer.from(sig);
  return good.length === got.length && crypto.timingSafeEqual(good, got);
}
