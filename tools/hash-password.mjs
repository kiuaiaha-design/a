// Génère l'empreinte (scrypt + sel aléatoire) d'un mot de passe.
// Usage : node tools/hash-password.mjs "MonMotDePasse"
// Collez ensuite la ligne affichée dans netlify/lib/auth.mjs (remplace SALT et HASH).
// Le mot de passe lui-même n'est écrit nulle part.
import crypto from 'node:crypto';
const pw = process.argv[2];
if (!pw) { console.error('Usage : node tools/hash-password.mjs "mot de passe"'); process.exit(1); }
const salt = crypto.randomBytes(16);
const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
console.log(`const SALT = '${salt.toString('hex')}';`);
console.log(`const HASH = '${hash.toString('hex')}';`);
