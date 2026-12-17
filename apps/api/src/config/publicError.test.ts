import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { z } from 'zod';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { handleUncaughtError, publicMessage, replyError, UserError } from './publicError.js';

const app = Fastify({ logger: false });
app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);
app.setErrorHandler(handleUncaughtError);

app.get('/user-error', async () => {
  throw new UserError('Salon introuvable.', 404);
});
app.get('/user-error-default', async () => {
  throw new UserError('Pseudo déjà pris.');
});
app.get('/bug', async () => {
  throw new TypeError("Cannot read properties of undefined (reading 'id')");
});
app.get('/route-status', async (_req, reply) => {
  try {
    throw new UserError('Accès refusé.');
  } catch (err) {
    return replyError(reply, err, 403);
  }
});
app.get('/route-outage', async (_req, reply) => {
  try {
    throw new Error('Failed query: select * from users where email = $1');
  } catch (err) {
    return replyError(reply, err, 403, 'Recherche indisponible');
  }
});
app.post('/validated', { schema: { body: z.object({ name: z.string() }) } }, async () => 'ok');

const call = async (method: 'GET' | 'POST', url: string, payload?: unknown) => {
  const res = await app.inject({ method, url, payload: payload as never });
  return { status: res.statusCode, body: res.json() as Record<string, unknown> };
};

describe('public errors', () => {
  it('sends a UserError with its status, 400 by default', async () => {
    expect(await call('GET', '/user-error')).toEqual({
      status: 404,
      body: { error: 'Salon introuvable.' },
    });
    expect(await call('GET', '/user-error-default')).toEqual({
      status: 400,
      body: { error: 'Pseudo déjà pris.' },
    });
  });

  it('never sends the text of a bug to the client', async () => {
    const bug = await call('GET', '/bug');
    expect(bug.status).toBe(500);
    expect(JSON.stringify(bug.body)).not.toContain('Cannot read');
  });

  it('replyError keeps the route status for a UserError, hides internal errors', async () => {
    expect(await call('GET', '/route-status')).toEqual({
      status: 403,
      body: { error: 'Accès refusé.' },
    });
    expect(await call('GET', '/route-outage')).toEqual({
      status: 500,
      body: { error: 'Recherche indisponible' },
    });
  });

  it('keeps 400 for validation errors and 404 for unknown routes', async () => {
    expect((await call('POST', '/validated', { name: 42 })).status).toBe(400);
    expect((await call('GET', '/missing')).status).toBe(404);
  });

  it('publicMessage shows only UserError texts', () => {
    expect(publicMessage(new UserError('Visible'))).toBe('Visible');
    expect(publicMessage(new Error('secret SQL'), 'Neutre')).toBe('Neutre');
  });
});
