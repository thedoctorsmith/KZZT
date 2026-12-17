import { API_BASE_URL, fetchWithAuth } from './api';
import i18n from '../i18n';

/** Friend request (name#tag); throws a readable error if it is refused. */
export async function requestFriendship(target: {
  username: string;
  discriminator?: string | null;
}): Promise<void> {
  const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: target.discriminator
        ? `${target.username}#${target.discriminator}`
        : target.username,
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || i18n.t('useDirectMessages.couldNotSendTheRequest'));
  }
}
