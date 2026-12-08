// Envoi vers GitHub : UN SEUL commit par modification (textes + images ensemble),
// via l'API Git (blobs → tree → commit → branche). Aucune dépendance.
const cfg = () => ({ token: process.env.GITHUB_TOKEN, repo: process.env.GITHUB_REPO, branch: process.env.GITHUB_BRANCH || 'main' });
export const githubReady = () => { const c = cfg(); return !!(c.token && c.repo); };

async function api(path, method = 'GET', body) {
  const c = cfg();
  const r = await fetch(`https://api.github.com/repos/${c.repo}${path}`, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'feldgrau-site', 'Content-Type': 'application/json' },
  });
  if (!r.ok) { const e = new Error(String(r.status)); e.status = r.status; throw e; }
  return r.json();
}

function explain(e) {
  const s = e.status;
  const hint = s === 401 || s === 403 ? ' (jeton GitHub refusé ou sans droit Contents : Read and write)'
    : s === 404 ? ' (dépôt ou branche introuvable : vérifiez GITHUB_REPO et GITHUB_BRANCH)'
    : s === 409 ? ' (dépôt vide : envoyez d’abord les fichiers du site)' : '';
  return new Error(s ? `GitHub ${s}${hint}` : `GitHub : ${e.message}`);
}

// files : [{ path, b64 }]
export async function commitFiles(files, message) {
  const { branch } = cfg();
  try {
    const entries = await Promise.all(files.map(async (f) => {
      const b = await api('/git/blobs', 'POST', { content: f.b64, encoding: 'base64' });
      return { path: f.path, mode: '100644', type: 'blob', sha: b.sha };
    }));
    // 3 essais : si quelqu'un a poussé entre-temps, la branche a bougé (422) et on repart de la nouvelle tête.
    for (let attempt = 0; ; attempt++) {
      try {
        const ref = await api(`/git/ref/heads/${encodeURIComponent(branch)}`);
        const parent = ref.object.sha;
        const base = (await api(`/git/commits/${parent}`)).tree.sha;
        const tree = await api('/git/trees', 'POST', { base_tree: base, tree: entries });
        const commit = await api('/git/commits', 'POST', { message, tree: tree.sha, parents: [parent],
          author: { name: 'Feldgrau (éditeur en ligne)', email: 'feldgrau-editeur@users.noreply.github.com', date: new Date().toISOString() } });
        await api(`/git/refs/heads/${encodeURIComponent(branch)}`, 'PATCH', { sha: commit.sha });
        return commit.sha;
      } catch (e) {
        if ((e.status === 422 || e.status === 409) && attempt < 2) { await new Promise((ok) => setTimeout(ok, 400 * (attempt + 1))); continue; }
        throw e;
      }
    }
  } catch (e) { throw explain(e); }
}
