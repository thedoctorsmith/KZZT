import { useMemo } from 'react';
import { Check, X, ShieldCheck, Terminal, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface PasswordStrengthGaugeProps {
  password: string;
  confirmPassword?: string;
  showConfirmCheck?: boolean;
}

export function PasswordStrengthGauge({
  password,
  confirmPassword,
  showConfirmCheck = false,
}: PasswordStrengthGaugeProps) {
  const { t } = useTranslation();
  const analysis = useMemo(() => {
    const hasMinLength = password.length >= 8;
    const hasLower = /[a-z]/.test(password);
    const hasUpper = /[A-Z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[^a-zA-Z0-9]/.test(password);

    const criteria = [
      { id: 'len', label: t('password.criteria.length'), met: hasMinLength },
      { id: 'lower', label: t('password.criteria.lower'), met: hasLower },
      { id: 'upper', label: t('password.criteria.upper'), met: hasUpper },
      { id: 'number', label: t('password.criteria.number'), met: hasNumber },
      { id: 'special', label: t('password.criteria.special'), met: hasSpecial },
    ];

    const metCount = criteria.filter((c) => c.met).length;
    const isComplete = metCount === 5;

    // Strength ranks based on entropy
    let rank = t('password.rank.critical');
    let subtitle = t('password.subtitle.critical');
    let colorClass = 'text-rose-400';
    let barColor = 'bg-rose-500';
    let segments = 0;

    if (!password) {
      rank = t('password.rank.empty');
      subtitle = '';
      colorClass = 'text-[#717588]';
      barColor = 'bg-[#262a39]';
      segments = 0;
    } else if (metCount <= 1) {
      rank = t('password.rank.critical');
      subtitle = t('password.subtitle.critical');
      colorClass = 'text-rose-400';
      barColor = 'bg-rose-500';
      segments = 1;
    } else if (metCount === 2) {
      rank = t('password.rank.basic');
      subtitle = t('password.subtitle.basic');
      colorClass = 'text-rose-400';
      barColor = 'bg-rose-500';
      segments = 1;
    } else if (metCount === 3) {
      rank = t('password.rank.standard');
      subtitle = t('password.subtitle.standard');
      colorClass = 'text-amber-400';
      barColor = 'bg-amber-400';
      segments = 2;
    } else if (metCount === 4) {
      rank = t('password.rank.strong');
      subtitle = t('password.subtitle.strong');
      colorClass = 'text-cyan-400';
      barColor = 'bg-cyan-400';
      segments = 3;
    } else if (metCount === 5) {
      rank = t('password.rank.max');
      subtitle = t('password.subtitle.max');
      colorClass = 'text-[#00f59b]';
      barColor = 'bg-[#00f59b] shadow-[0_0_8px_#00f59b]';
      segments = 4;
    }

    const passwordsMatch =
      showConfirmCheck && confirmPassword !== undefined && confirmPassword.length > 0
        ? password === confirmPassword
        : null;

    return {
      criteria,
      metCount,
      isComplete,
      rank,
      subtitle,
      colorClass,
      barColor,
      segments,
      passwordsMatch,
    };
  }, [password, confirmPassword, showConfirmCheck, t]);

  return (
    <div className="mt-2.5 p-3 bg-[#13151f] border border-[#262a39] rounded space-y-2.5 select-none animate-in fade-in duration-150">
      {/* Header Cyberpunk Hacking */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 min-w-0">
          <Terminal className={`w-3.5 h-3.5 shrink-0 ${analysis.colorClass}`} />
          <span
            className={`font-mono text-[11px] font-bold uppercase tracking-wider truncate ${analysis.colorClass}`}
          >
            {analysis.rank}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {analysis.isComplete ? (
            <ShieldCheck className="w-3.5 h-3.5 text-[#00f59b]" />
          ) : (
            <Zap className={`w-3 h-3 ${analysis.colorClass}`} />
          )}
          <span className="font-mono text-[10px] text-[#8e92a4]">{analysis.metCount}/5</span>
        </div>
      </div>

      {/* Segmented strength bar */}
      <div className="grid grid-cols-4 gap-1.5 h-2">
        {[0, 1, 2, 3].map((idx) => {
          const isFilled = idx < analysis.segments;
          return (
            <div
              key={idx}
              className={`h-full rounded-xs transition-all duration-300 ${
                isFilled ? analysis.barColor : 'bg-[#202434]'
              }`}
            />
          );
        })}
      </div>

      {analysis.subtitle && (
        <p className="font-mono text-[10px] text-[#717588] italic">// {analysis.subtitle}</p>
      )}

      {/* Individual criteria */}
      <div className="flex flex-wrap gap-1.5 pt-1">
        {analysis.criteria.map((c) => (
          <span
            key={c.id}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono tracking-tight rounded border transition-colors ${
              c.met
                ? 'bg-[#00f59b]/10 border-[#00f59b]/40 text-[#00f59b]'
                : 'bg-[#1a1d29] border-[#2c3144] text-[#5c6072]'
            }`}
          >
            {c.met ? (
              <Check className="w-2.5 h-2.5 shrink-0" />
            ) : (
              <X className="w-2.5 h-2.5 shrink-0 opacity-40" />
            )}
            <span>{c.label}</span>
          </span>
        ))}
      </div>

      {/* Confirmation match check */}
      {showConfirmCheck && confirmPassword !== undefined && confirmPassword.length > 0 && (
        <div
          className={`flex items-center gap-1.5 font-mono text-[11px] pt-1 border-t border-[#222638] ${
            analysis.passwordsMatch ? 'text-[#00f59b]' : 'text-rose-400'
          }`}
        >
          {analysis.passwordsMatch ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>{t('password.match')}</span>
            </>
          ) : (
            <>
              <X className="w-3.5 h-3.5" />
              <span>{t('password.mismatch')}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
