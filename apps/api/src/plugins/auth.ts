import { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import { AuthService, TokenPayload } from '../services/auth.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: TokenPayload;
  }
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

const authPluginCallback: FastifyPluginAsync = async (fastify) => {
  fastify.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return reply.status(401).send({ error: 'Non authentifié (token manquant)' });
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      return reply.status(401).send({ error: 'Format de token invalide' });
    }

    const payload = AuthService.verifyAccessToken(token);
    if (!payload) {
      return reply.status(401).send({ error: 'Token expiré ou invalide' });
    }

    // Check that the user account still exists in PostgreSQL
    const user = await AuthService.getUserById(payload.sub);
    if (!user) {
      reply.clearCookie('dk_refresh_token', { path: '/' });
      return reply.status(401).send({ error: 'Compte utilisateur introuvable ou supprimé' });
    }

    request.user = payload;
  });
};

export const authPlugin = fp(authPluginCallback);
