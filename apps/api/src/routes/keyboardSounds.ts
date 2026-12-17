import { FastifyPluginAsync } from 'fastify';
import { KeyboardSoundService } from '../services/keyboard-sound.service.js';

/** Typing sounds offered to every signed-in member (created in the sound studio). */
export const keyboardSoundRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook('preHandler', fastify.authenticate);
  fastify.get('/', async () => KeyboardSoundService.list());
};
