import { Phone, PhoneIncoming, PhoneMissed, PhoneOff, PhoneOutgoing, Video, X } from 'lucide-react';
import { formatCallDuration, type DirectMessage, type DmCallEvent } from '@kzzt/shared';
import { formatMessageTimestamp } from '../lib/formatTime';
import { useTranslation } from 'react-i18next';

/** Private call row in the conversation: missed (pink, to call back), declined, or ended with its duration. */
export function DmCallEventRow({
  msg,
  event,
  selfId,
  peerName,
  canCallBack,
  onCallBack,
  onDismiss,
}: {
  msg: DirectMessage;
  event: DmCallEvent;
  selfId: string | undefined;
  /** Name of the conversation partner */
  peerName: string;
  /** False during another call */
  canCallBack: boolean;
  onCallBack: (video: boolean) => void;
  /** Deletes the row (for both participants) */
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const iAmCaller = msg.senderId === selfId;
  const kind = event.video ? 'video' : 'voice';
  const missedForMe = event.outcome === 'missed' && !iAmCaller;

  let label: string;
  let Icon = iAmCaller ? PhoneOutgoing : PhoneIncoming;
  if (event.outcome === 'ended') {
    label = t(`dmCall.${kind}.ended`, { duration: formatCallDuration(event.durationSec ?? 0) });
  } else if (event.outcome === 'declined') {
    label = iAmCaller
      ? t(`dmCall.${kind}.declinedByPeer`, { peerName })
      : t(`dmCall.${kind}.declinedByMe`, { peerName });
    Icon = PhoneOff;
  } else {
    label = iAmCaller
      ? t(`dmCall.${kind}.noAnswer`, { peerName })
      : t(`dmCall.${kind}.missed`, { peerName });
    Icon = PhoneMissed;
  }
  // Call back: after a call that did not go through (not when you declined it yourself)
  const showCallBack = event.outcome === 'missed' || (event.outcome === 'declined' && iAmCaller);

  return (
    <div
      id={`message-${msg.id}`}
      className={`flex items-center gap-3 py-1.5 px-2.5 sm:px-3 border ${
        missedForMe ? 'border-rose-500/30 bg-rose-500/5' : 'border-transparent'
      }`}
    >
      <div
        className={`w-8 h-8 flex items-center justify-center rounded-xs shrink-0 ${
          missedForMe
            ? 'bg-rose-500/15 text-rose-400'
            : event.outcome === 'ended'
              ? 'bg-[#00f59b]/10 text-[#00f59b]'
              : 'bg-[#222533] text-[#8e92a4]'
        }`}
      >
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2">
        <span
          className={`font-mono text-xs font-bold ${missedForMe ? 'text-rose-300' : 'text-[#c4c7d4]'}`}
        >
          {label}
        </span>
        <span className="font-mono text-[10px] text-[#717588] shrink-0">
          {formatMessageTimestamp(msg.createdAt)}
        </span>
      </div>
      {showCallBack && (
        <button
          type="button"
          onClick={() => onCallBack(event.video)}
          disabled={!canCallBack}
          className="flex items-center gap-1.5 px-3 py-1.5 border border-[#2e3449] hover:border-[#00f59b] bg-[#1a1d29] hover:bg-[#00f59b]/10 text-[#a0a3b5] hover:text-[#00f59b] font-mono text-xs font-bold transition cursor-pointer touch-manipulation shrink-0 disabled:opacity-40 disabled:pointer-events-none"
        >
          {event.video ? (
            <Video className="w-3.5 h-3.5 text-[#00f59b]" />
          ) : (
            <Phone className="w-3.5 h-3.5 text-[#00f59b]" />
          )}
          <span>{t('dmCallEventRow.callBack')}</span>
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        title={t('dmCallEventRow.clearThisRow')}
        aria-label={t('dmCallEventRow.clearThisCallRow')}
        className="p-2 border border-[#2e3449] hover:border-rose-500/50 bg-[#1a1d29] hover:bg-rose-500/10 text-[#717588] hover:text-rose-400 transition cursor-pointer touch-manipulation shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
