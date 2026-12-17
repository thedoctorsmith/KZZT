import { type FriendUser, type Server } from '@kzzt/shared';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { type DmCallState } from '../lib/dmCall';
import { CallAvatar } from './CallAvatar';
import { useTranslation } from 'react-i18next';

/** Incoming private call outside the conversation with the caller: notification (click = open and answer). */
export function IncomingCallToast({
  dmCall,
  activeServer,
  selectedDmFriend,
  acceptDmCall,
  declineDmCall,
}: {
  dmCall: DmCallState | null;
  activeServer: Server | null;
  selectedDmFriend: FriendUser | null;
  acceptDmCall: () => void;
  declineDmCall: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {/* Incoming call outside the conversation with the caller: special toast (click = open and answer) */}
      {dmCall &&
        dmCall.direction === 'incoming' &&
        dmCall.status === 'ringing' &&
        (activeServer || selectedDmFriend?.id !== dmCall.peer.id) && (
          <div
            role="alertdialog"
            aria-label={t('incomingCallToast.incomingCallFrom', { username: dmCall.peer.username })}
            onClick={acceptDmCall}
            className="fixed top-4 right-4 z-[110] w-[calc(100vw-2rem)] max-w-[340px] bg-[#1a1d29] border border-[#00f59b]/60 shadow-[0_0_30px_rgba(var(--theme-color-rgb,0,245,155),0.25),0_20px_50px_rgba(0,0,0,0.7)] p-4 cursor-pointer animate-in slide-in-from-right duration-300 group"
            title={t('incomingCallToast.openTheConversationAndAnswer')}
          >
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />
            <div className="flex items-center gap-3">
              <div className="relative shrink-0">
                <span className="absolute inset-0 rounded-full border-2 border-[#00f59b]/60 animate-ping" />
                <CallAvatar person={dmCall.peer} sizeClass="w-12 h-12" active />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] tracking-widest uppercase text-[#00f59b] animate-pulse">
                  {dmCall.video
                    ? t('incomingCallToast.incomingVideoCall')
                    : t('incomingCallToast.incomingCall')}
                </div>
                <div className="font-['Space_Grotesk'] font-bold text-base text-white uppercase truncate">
                  {dmCall.peer.username}
                </div>
                <div className="font-mono text-[10px] text-[#737686] group-hover:text-[#a0a3b5]">
                  <span className="pointer-coarse:hidden">
                    {t('incomingCallToast.clickToOpenAndAnswer')}
                  </span>
                  <span className="hidden pointer-coarse:inline">
                    {t('incomingCallToast.tapToOpenAndAnswer')}
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  acceptDmCall();
                }}
                className="clip-chamfer flex items-center justify-center gap-1.5 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs tracking-wider uppercase py-2 transition-all cursor-pointer"
              >
                {dmCall.video ? (
                  <Video className="w-3.5 h-3.5" />
                ) : (
                  <Phone className="w-3.5 h-3.5" />
                )}
                {t('incomingCallToast.accept')}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  declineDmCall();
                }}
                className="flex items-center justify-center gap-1.5 bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/50 hover:border-rose-600 font-['Space_Grotesk'] font-bold text-xs tracking-wider uppercase py-2 transition-all cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                {t('app.decline')}
              </button>
            </div>
          </div>
        )}
    </>
  );
}
