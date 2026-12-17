import type { Server, ServerMember } from '@kzzt/shared';

/** Moderating a member (kick…): the owner over everyone, an admin over plain members. */
export function canModerateMember(
  server: Server | null | undefined,
  myId: string | undefined,
  member: ServerMember | undefined,
): boolean {
  if (!server || !myId || !member || member.userId === myId) return false;
  if (member.role === 'OWNER' || member.userId === server.ownerId) return false;
  const myRole =
    server.ownerId === myId ? 'OWNER' : server.members?.find((m) => m.userId === myId)?.role;
  return myRole === 'OWNER' || (myRole === 'ADMIN' && member.role === 'MEMBER');
}
