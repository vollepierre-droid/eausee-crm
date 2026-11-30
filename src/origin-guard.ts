import type { FastifyInstance } from 'fastify';

// The app has no accounts: listening on 127.0.0.1 keeps the network out, but not a web page open
// in the browser. A foreign page can resolve its own name to 127.0.0.1 (DNS rebinding) or post to
// localhost (CSRF); the first shows in Host, the second in Origin and Sec-Fetch-Site.
const LOCAUX = new Set(['localhost', '127.0.0.1', '[::1]']);
const LECTURES = new Set(['GET', 'HEAD', 'OPTIONS']);

function estLocal(url: string): boolean {
  try {
    return LOCAUX.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function registerOriginGuard(app: FastifyInstance): void {
  app.addHook('onRequest', async (request, reply) => {
    const host = request.headers.host;
    if (!host || !estLocal(`http://${host}`)) {
      return reply
        .code(403)
        .send({ error: 'Ouvrez l’application par http://localhost ou http://127.0.0.1.' });
    }
    if (LECTURES.has(request.method)) return;
    const origin = request.headers.origin;
    if (
      (origin !== undefined && !estLocal(origin)) ||
      request.headers['sec-fetch-site'] === 'cross-site'
    ) {
      return reply.code(403).send({ error: 'Requête venue d’un autre site : refusée.' });
    }
  });
}
