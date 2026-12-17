// Types shared between ChatDashboard (App.tsx) and the components extracted from it.
import type { PublicUser, ServerMember } from '@kzzt/shared';
import type { UserStatusType } from '../components/UserStatusPopover';

/** A user's displayable status (dot, label, colors). */
export interface PresenceInfo {
  status: UserStatusType;
  label: string;
  code: string;
  dotBg: string;
  textCol: string;
  borderCol: string;
}

/** User open in the card: from a server (member set) or from private messages. */
export interface MemberModalTarget {
  user: Pick<PublicUser, 'id' | 'username' | 'discriminator' | 'avatarUrl'>;
  member?: ServerMember;
  isFriend: boolean;
  isPending: boolean;
}

/** Shorthand for a useState "setter". */
export type StateSetter<T> = React.Dispatch<React.SetStateAction<T>>;
