// Sauvegarde double à chaque modification :
//  1. Netlify (Blobs) : le site public est à jour tout de suite, sans attendre un déploiement.
//  2. GitHub : un commit à chaque modification (historique + sauvegarde externe).
// Chaque version est aussi gardée dans l'historique (50 dernières) pour pouvoir restaurer.
import crypto from 'node:crypto';
import { json, dataStore, imageStore, currentContent, pushToGithub, githubReady } from '../lib/core.mjs';
import { checkPassword, makeToken, checkToken } from '../lib/auth.mjs';

export const config = { path: '/api/admin' };

const clip = (v) => (v == null ? null : String(v).slice(0, 1000));
const byTs = (a, b) => Number(a.key.slice(2)) - Number(b.key.slice(2));

// Différences entre deux versions du contenu : [{ key, before, after }]
function diff(prev, next) {
  const out = [];
  for (const k of new Set([...Object.keys(prev || {}), ...Object.keys(next || {})])) {
    if ((prev || {})[k] !== (next || {})[k]) out.push({ key: k, before: clip((prev || {})[k]), after: clip((next || {})[k]) });
  }
  return out;
}

// Mémorise le dernier résultat GitHub pour l'afficher dans le panneau.
async function remember(data, github) {
  const ts = Date.now();
  await data.setJSON('meta', { ts, github: { ok: !!github.ok, skipped: !!github.skipped, error: github.error || null, ts } });
}

// Clé de signature des sessions : aléatoire, créée une fois, gardée dans Netlify Blobs (jamais dans le dépôt).
async function sessionSecret(data) {
  let k = await data.get('session-secret');
  if (!k) { k = crypto.randomBytes(32).toString('hex'); await data.set('session-secret', k); k = (await data.get('session-secret')) || k; }
  return k;
}
// Frein anti-devinette : 8 échecs par IP et par 15 minutes.
const MAX_FAILS = 8, WINDOW = 15 * 60 * 1000;
const ipKey = (ctx, req) => 'rl-' + crypto.createHash('sha256').update(String(ctx?.ip || req.headers.get('x-nf-client-connection-ip') || 'x')).digest('hex').slice(0, 24);

export default async (req, ctx) => {
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée' });
  let body; try { body = await req.json(); } catch { return json(400, { error: 'Requête invalide' }); }

  const data = dataStore();

  // Connexion : le mot de passe est vérifié ici, puis remplacé par un jeton de session de 12 h.
  if (body.action === 'login') {
    const key = ipKey(ctx, req);
    let rl = null; try { rl = await data.get(key, { type: 'json' }); } catch {}
    if (rl && Date.now() - rl.ts < WINDOW && rl.n >= MAX_FAILS) return json(429, { error: 'Trop d’essais. Réessayez dans quelques minutes.' });
    if (!checkPassword(body.password)) {
      const fresh = rl && Date.now() - rl.ts < WINDOW;
      try { await data.setJSON(key, { n: fresh ? rl.n + 1 : 1, ts: fresh ? rl.ts : Date.now() }); } catch {}
      await new Promise((ok) => setTimeout(ok, 1000)); // freine les essais en série
      return json(401, { error: 'Mot de passe incorrect' });
    }
    try { await data.delete(key); } catch {}
    return json(200, { ok: true, ...makeToken(await sessionSecret(data)) });
  }

  // Tout le reste exige un jeton valide.
  if (!checkToken(await sessionSecret(data), body.token)) return json(401, { error: 'Session expirée' });

  if (body.action === 'ping') return json(200, { ok: true });

  if (body.action === 'save') {
    const images = body.images || {};
    for (const p of Object.keys(images)) {
      if (!/^assets\/img\/[a-z0-9_-]+\.jpg$/i.test(p)) return json(400, { error: 'Chemin image refusé' });
      if (images[p].length > 4_000_000) return json(400, { error: 'Image trop lourde' });
    }
    const changes = {};
    for (const [k, v] of Object.entries(body.content || {})) {
      if (!/^[a-z0-9_]+$/i.test(k) || typeof v !== 'string') continue;
      if (/_img$/.test(k) && !/^assets\/img\/[a-z0-9_.-]+\.(jpg|svg)$/i.test(v)) continue; // une image ne pointe que vers assets/img
      changes[k] = v.slice(0, 2000);
    }
    const merged = { ...(await currentContent(req)), ...changes };

    // 1. Netlify
    try {
      const store = imageStore(); const pend = (await data.get('pendingImages', { type: 'json' })) || [];
      for (const [p, b64] of Object.entries(images)) {
        const b = Buffer.from(b64, 'base64');
        await store.set(p, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
        if (!pend.includes(p)) pend.push(p);
      }
      await data.setJSON('pendingImages', pend);
      await data.setJSON('content', merged);
      const ts = Date.now();
      await data.setJSON(`h-${ts}`, { ts, changed: Object.keys(changes), content: merged });
      const { blobs } = await data.list({ prefix: 'h-' });
      blobs.sort(byTs);
      for (const b of blobs.slice(0, Math.max(0, blobs.length - 50))) await data.delete(b.key);
    } catch (e) {
      return json(500, { error: 'Netlify : ' + e.message });
    }
    // 2. GitHub (un commit par modification)
    const keys = Object.keys(changes);
    const github = await pushToGithub(merged, `Modification : ${keys.slice(0, 6).join(', ')}${keys.length > 6 ? '…' : ''}${Object.keys(images).length ? ' + image(s)' : ''}`);
    await remember(data, github);
    return json(200, { ok: true, netlify: { ok: true }, github, savedAt: Date.now() });
  }

  // État des sauvegardes (onglet « Sauvegardes » du panneau)
  if (body.action === 'status') {
    const { blobs } = await data.list({ prefix: 'h-' });
    blobs.sort(byTs);
    const pend = (await data.get('pendingImages', { type: 'json' })) || [];
    const meta = (await data.get('meta', { type: 'json' })) || null;
    return json(200, {
      github: { configured: githubReady(), repo: process.env.GITHUB_REPO || null, branch: process.env.GITHUB_BRANCH || 'main' },
      versions: blobs.length,
      lastSave: blobs.length ? Number(blobs[blobs.length - 1].key.slice(2)) : null,
      pendingImages: pend.length,
      meta,
    });
  }

  // Renvoie tout le contenu actuel vers GitHub (après une erreur de jeton, par exemple)
  if (body.action === 'retry') {
    const github = await pushToGithub(await currentContent(req), 'Resynchronisation manuelle');
    await remember(data, github);
    return json(200, { ok: true, github });
  }

  // Historique : chaque version avec le détail avant → après des champs modifiés
  if (body.action === 'history') {
    const { blobs } = await data.list({ prefix: 'h-' });
    blobs.sort(byTs);
    const win = blobs.slice(-31);
    const entries = [];
    for (const b of win) { const e = await data.get(b.key, { type: 'json' }); if (e) entries.push(e); }
    const versions = [];
    for (let i = entries.length - 1; i >= Math.max(0, entries.length - 30); i--) {
      const e = entries[i], prev = i > 0 ? entries[i - 1] : null;
      const changes = prev
        ? diff(prev.content, e.content)
        : (e.changed || []).filter((k) => k in (e.content || {})).map((k) => ({ key: k, before: null, after: clip(e.content[k]) }));
      versions.push({ ts: e.ts, changed: e.changed || [], changes: changes.slice(0, 40), more: Math.max(0, changes.length - 40) });
    }
    return json(200, { versions });
  }

  if (body.action === 'restore') {
    const e = await data.get(`h-${Number(body.ts)}`, { type: 'json' });
    if (!e) return json(404, { error: 'Version introuvable' });
    await data.setJSON('content', e.content);
    const ts = Date.now();
    await data.setJSON(`h-${ts}`, { ts, changed: ['restauration'], content: e.content });
    const github = await pushToGithub(e.content, `Restauration de la version du ${new Date(e.ts).toISOString()}`);
    await remember(data, github);
    return json(200, { ok: true, netlify: { ok: true }, github });
  }

  return json(400, { error: 'Action inconnue' });
};
