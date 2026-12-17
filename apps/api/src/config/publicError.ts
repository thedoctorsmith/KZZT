import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

const GENERIC_ERROR = 'Erreur interne du serveur. Réessaie dans un instant.';

/**
 * An error meant for the user: its message is shown as is. Any other error is a bug or an outage,
 * so clients only get a neutral message and the details stay in the server logs.
 * `statusCode` overrides the status chosen by the route (e.g. 404 for a missing item).
 */
export class UserError extends Error {
  constructor(
    message: string,
    readonly statusCode?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'UserError';
  }
}

/** Text safe to send to a client for this error. */
export function publicMessage(err: unknown, fallback = GENERIC_ERROR): string {
  return err instanceof UserError ? err.message : fallback;
}

/** Answers a failed request: the route's status for user errors, 500 for everything else. */
export function replyError(
  reply: FastifyReply,
  err: unknown,
  status: number,
  fallback = GENERIC_ERROR,
) {
  if (err instanceof UserError) {
    return reply.status(err.statusCode ?? status).send({ error: err.message });
  }
  reply.log.error(err);
  return reply.status(500).send({ error: fallback });
}

/** App-wide handler for errors a route did not catch. */
export function handleUncaughtError(
  err: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  if (err instanceof UserError) {
    return reply.status(err.statusCode ?? 400).send({ error: err.message });
  }
  // Fastify's own errors (validation, payload too large, rate limit…) have a safe message:
  // the default handler answers them
  if ((err.statusCode ?? 500) < 500) return reply.send(err);
  request.log.error(err);
  return reply.status(500).send({ error: GENERIC_ERROR });
}
