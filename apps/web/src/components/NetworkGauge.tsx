import React from 'react';
import i18n from '../i18n';

export interface NetworkGaugeProps {
  ping?: number | null;
  status?: 'ONLINE' | 'IDLE' | 'DND' | 'OFFLINE';
  showText?: boolean;
  className?: string;
  labelPrefix?: string;
}

/** Connection quality based on latency (null = unknown or offline). */
export function latencyQuality(ping: number | null | undefined): {
  label: string;
  textColor: string;
} {
  if (ping === null || ping === undefined)
    return { label: i18n.t('networkGauge.unknown'), textColor: 'text-[#63677b]' };
  if (ping > 120) return { label: i18n.t('networkGauge.unstable'), textColor: 'text-rose-400' };
  if (ping > 60) return { label: i18n.t('networkGauge.fair'), textColor: 'text-amber-400' };
  return { label: i18n.t('networkGauge.optimal'), textColor: 'text-[#00f59b]' };
}

export const NetworkGauge: React.FC<NetworkGaugeProps> = ({
  ping = 24,
  status = 'ONLINE',
  showText = true,
  className = '',
  labelPrefix,
}) => {
  const isOffline = status === 'OFFLINE' || ping === null;
  const isHigh = !isOffline && (ping ?? 0) > 120;
  const isMedium = !isOffline && (ping ?? 0) > 60 && (ping ?? 0) <= 120;

  // Colors of the 3 bars
  const bar1Color = isOffline
    ? 'bg-[#374151]'
    : isHigh
      ? 'bg-rose-500 shadow-[0_0_4px_#f43f5e]'
      : isMedium
        ? 'bg-amber-400 shadow-[0_0_4px_#fbbf24]'
        : 'bg-[#00f59b] shadow-[0_0_4px_#00f59b]';

  const bar2Color =
    isOffline || isHigh
      ? 'bg-[#2b3144]'
      : isMedium
        ? 'bg-amber-400 shadow-[0_0_4px_#fbbf24]'
        : 'bg-[#00f59b] shadow-[0_0_4px_#00f59b]';

  const bar3Color =
    isOffline || isHigh || isMedium ? 'bg-[#2b3144]' : 'bg-[#00f59b] shadow-[0_0_4px_#00f59b]';

  const textColor = isOffline ? 'text-[#63677b]' : latencyQuality(ping).textColor;

  return (
    <div className={`inline-flex items-center gap-1 select-none ${className}`}>
      {/* Small signal bars (3 growing bars) */}
      <div className="inline-flex items-end gap-[1.5px] h-[9px] shrink-0">
        <span className={`w-[2px] h-[3.5px] rounded-xs ${bar1Color}`} />
        <span className={`w-[2px] h-[6px] rounded-xs ${bar2Color}`} />
        <span className={`w-[2px] h-[9px] rounded-xs ${bar3Color}`} />
      </div>

      {/* Text in milliseconds */}
      {showText && (
        <span className={`font-mono text-[9px] font-bold leading-none ${textColor}`}>
          {labelPrefix ? `${labelPrefix} ` : ''}
          {isOffline ? '--' : `${ping}ms`}
        </span>
      )}
    </div>
  );
};
