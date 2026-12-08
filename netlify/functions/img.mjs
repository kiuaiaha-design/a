// Sert les images envoyées depuis l'éditeur, avant même que GitHub ait fini de redéployer.
import { imageStore } from '../lib/core.mjs';
export const config = { path: '/api/img' };
export default async (req) => {
  const p = new URL(req.url).searchParams.get('p') || '';
  if (!/^assets\/img\/[a-z0-9_-]+\.jpg$/i.test(p)) return new Response('Refusé', { status: 400 });
  const buf = await imageStore().get(p, { type: 'arrayBuffer' });
  if (!buf) return Response.redirect(new URL('/' + p, req.url), 302);
  return new Response(buf, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' } });
};
