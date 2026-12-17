import { UserPlus } from 'lucide-react';
import type { InviteQuota } from '@kzzt/shared';
import { useTranslation } from 'react-i18next';

/** New accounts the member can still bring in with their links (nothing for the administration). */
export function InviteQuotaNote({ quota }: { quota: InviteQuota | null }) {
  const { t } = useTranslation();
  if (!quota || quota.unlimited) return null;
  const reached = quota.used >= quota.limit;
  return (
    <span
      className={`flex items-center gap-1.5 text-[11px] font-mono ${reached ? 'text-amber-400' : 'text-[#686c7f]'}`}
      title={t('inviteQuotaNote.eachMemberCanBringIn', {
        limit: quota.limit,
        windowDays: quota.windowDays,
      })}
    >
      <UserPlus className="w-3.5 h-3.5 shrink-0" />
      <span>
        {reached
          ? t('inviteQuotaNote.limitReachedSignUpsOver', {
              used: quota.used,
              limit: quota.limit,
              windowDays: quota.windowDays,
            })
          : t('inviteQuotaNote.signUpsOverDays', {
              used: quota.used,
              limit: quota.limit,
              windowDays: quota.windowDays,
            })}
      </span>
    </span>
  );
}
