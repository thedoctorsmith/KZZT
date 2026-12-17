import { isIP } from 'net';

/**
 * The visitor's real IP. Behind Cloudflare → cloudflared → Caddy, the API sees the proxy's IP for
 * everyone: use the IP forwarded by Cloudflare, only when the connection comes from the
 * internal network (so a request arriving straight from the Internet cannot spoof another IP).
 */
export function isInternalAddress(address: string | undefined): boolean {
  if (!address) return false;
  const ip = address.replace(/^::ffff:/, '');
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    /^10\./.test(ip) ||
    /^192\.168\./.test(ip) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    /^f[cd][0-9a-f]{2}:/i.test(ip)
  );
}

export function getClientIp(request: {
  ip: string;
  headers: Record<string, unknown>;
  socket: { remoteAddress?: string };
}): string {
  const cfIp = request.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && isIP(cfIp) && isInternalAddress(request.socket.remoteAddress)) {
    return cfIp;
  }
  return request.ip;
}
