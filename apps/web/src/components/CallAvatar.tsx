import { getAvatarUrl } from '../lib/api';
import { AvatarFrame } from './AvatarFrame';

/** Round call avatar (tile, ringing): green halo when the person speaks or the call rings. */
export function CallAvatar({
  person,
  sizeClass,
  active = false,
}: {
  person: { id?: string; username: string; avatarUrl: string | null };
  sizeClass: string;
  active?: boolean;
}) {
  return (
    <span className="relative block">
      {person.avatarUrl ? (
        <img
          src={getAvatarUrl(person.avatarUrl)}
          alt={person.username}
          className={`${sizeClass} rounded-full object-cover border-2 transition-all duration-300 ${
            active
              ? 'border-[#00f59b] shadow-[0_0_24px_rgba(var(--theme-color-rgb,0,245,155),0.5)] ring-4 ring-[#00f59b]/25'
              : 'border-[#2c3144]'
          }`}
        />
      ) : (
        <div
          className={`${sizeClass} rounded-full border-2 flex items-center justify-center font-['Space_Grotesk'] font-bold text-2xl transition-all duration-300 ${
            active
              ? 'border-[#00f59b] bg-[#00f59b]/20 text-[#00f59b] shadow-[0_0_24px_rgba(var(--theme-color-rgb,0,245,155),0.5)]'
              : 'border-[#2c3144] bg-[#222636] text-[#a0a3b5]'
          }`}
        >
          {person.username.charAt(0).toUpperCase()}
        </div>
      )}
      <AvatarFrame userId={person.id} />
    </span>
  );
}
