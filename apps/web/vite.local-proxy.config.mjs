import { mergeConfig } from 'vite';
import base from './vite.config.ts';

const target = { target: 'http://localhost:4000', headers: { Origin: 'http://localhost:5173' } };
export default mergeConfig(base, {
  server: {
    port: 5199,
    proxy: { '/api': target, '/uploads': target, '/socket.io': { ...target, ws: true } },
  },
});
