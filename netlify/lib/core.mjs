// Outils partagés : stockage Netlify (Blobs) + envoi vers GitHub.
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import { commitFiles, githubReady } from './github.mjs';

export { githubReady };

export const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
export const dataStore = () => getStore('feldgrau');
export const imageStore = () => getStore('feldgrau-images');

// Contenu actuel : Netlify d'abord, sinon le content.json du dépôt.
export async function currentContent(req) {
  const c = await dataStore().get('content', { type: 'json' });
  if (c) return c;
  try { const r = await fetch(new URL('/content.json', req.url)); if (r.ok) return await r.json(); } catch {}
  return {};
}

// Envoie sur GitHub en UN commit : images en attente + content.json COMPLET.
// Le message contient [skip ci] : Netlify ne redéploie pas pour un simple changement de contenu
// (le site public est déjà à jour via Netlify Blobs). Un vrai changement de code redéploie, lui, normalement.
// Si GitHub échoue, rien n'est perdu : tout reste dans Netlify et repart au prochain enregistrement.
export async function pushToGithub(merged, message) {
  if (!githubReady()) return { ok: false, skipped: true, error: 'GitHub non configuré' };
  const data = dataStore(), imgs = imageStore();
  try {
    const pending = (await data.get('pendingImages', { type: 'json' })) || [];
    const files = [];
    for (const p of pending) {
      const buf = await imgs.get(p, { type: 'arrayBuffer' });
      if (buf) files.push({ path: p, b64: Buffer.from(buf).toString('base64') });
    }
    files.push({ path: 'content.json', b64: Buffer.from(JSON.stringify(merged, null, 2)).toString('base64') });
    await commitFiles(files, `${message} [skip ci]`);
    await data.setJSON('pendingImages', []);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
