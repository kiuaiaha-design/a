// Le site public lit ici le contenu le plus récent (mis à jour instantanément à chaque sauvegarde).
import { json, dataStore } from '../lib/core.mjs';
export const config = { path: '/api/content' };
export default async () => {
  const c = await dataStore().get('content', { type: 'json' });
  return c ? json(200, c) : json(404, {});
};
