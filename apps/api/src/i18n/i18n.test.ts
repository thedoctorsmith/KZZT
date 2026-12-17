import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { UserError, handleUncaughtError } from '../config/publicError.js';
import { pickLocale, translate, translatePayload } from './index.js';

describe('API messages in English', () => {
  it('translates a known message and leaves French as it is', () => {
    expect(translate('Salon introuvable', 'en')).toBe('Channel not found');
    expect(translate('Salon introuvable', 'fr')).toBe('Salon introuvable');
    expect(translate('Texte inconnu', 'en')).toBe('Texte inconnu');
  });

  it('keeps the values inserted in a message', () => {
    expect(translate('Mode lent : vous pourrez écrire à nouveau dans 12 s.', 'en')).toBe(
      'Slow mode: you can write again in 12 s.',
    );
    // the inserted words are translated too
    expect(translate('Code incorrect (2 essais restants).', 'en')).toBe(
      'Wrong code (2 tries left).',
    );
  });

  it('picks the first supported language, else the instance one', () => {
    expect(pickLocale('de-DE,fr;q=0.8,en;q=0.5')).toBe('fr');
    expect(pickLocale('en-US')).toBe('en');
    expect(['en', 'fr']).toContain(pickLocale('de'));
  });

  it('only rewrites error and message texts', () => {
    expect(translatePayload({ error: 'Salon introuvable', id: 'x' }, 'en')).toEqual({
      error: 'Channel not found',
      id: 'x',
    });
    expect(translatePayload([1, 2], 'en')).toEqual([1, 2]);
  });

  it('answers a request in the language it asks for', async () => {
    const app = Fastify();
    app.setErrorHandler(handleUncaughtError);
    const { enterLocale } = await import('./index.js');
    app.addHook('onRequest', (request, _reply, done) => {
      enterLocale(pickLocale(request.headers['accept-language']));
      done();
    });
    app.addHook('preSerialization', (request, _reply, payload, done) => {
      done(null, translatePayload(payload, pickLocale(request.headers['accept-language'])));
    });
    app.get('/fail', async () => {
      throw new UserError('Salon introuvable', 404);
    });
    const en = await app.inject({ url: '/fail', headers: { 'accept-language': 'en' } });
    const fr = await app.inject({ url: '/fail', headers: { 'accept-language': 'fr' } });
    expect(en.statusCode).toBe(404);
    expect(en.json()).toEqual({ error: 'Channel not found' });
    expect(fr.json()).toEqual({ error: 'Salon introuvable' });
  });
});
