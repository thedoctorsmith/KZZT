import { describe, expect, it } from 'vitest';
import { parseSearchQuery } from './message.service.js';

describe('parseSearchQuery', () => {
  it('reads French filters', () => {
    expect(parseSearchQuery('de:@bob dans:#general a:lien salut')).toEqual({
      terms: ['salut'],
      from: 'bob',
      inChannel: 'general',
      has: 'lien',
    });
  });

  it('reads the same filters in English', () => {
    expect(parseSearchQuery('from:bob in:general has:file hello')).toEqual({
      terms: ['hello'],
      from: 'bob',
      inChannel: 'general',
      has: 'fichier',
    });
  });

  it('keeps an unknown has: value as a search word', () => {
    expect(parseSearchQuery('has:video').terms).toEqual(['has:video']);
  });
});
