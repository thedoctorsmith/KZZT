import { useState } from 'react';
import { AlertCircle, MessageSquareLock } from 'lucide-react';
import type { DmPolicy } from '@kzzt/shared';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL, fetchWithAuth, getErrorMessage } from '../lib/api';
import { CyberSelect } from './CyberSelect';
import { useTranslation } from 'react-i18next';

/** Who can start a private message, in Settings > Account & Security. */
export function DmPrivacySettings() {
  const { t } = useTranslation();
  const { user, updateUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const policy: DmPolicy = user?.dmPolicy ?? 'servers';

  const save = async (next: DmPolicy) => {
    if (!user || next === policy) return;
    setError(null);
    updateUser({ ...user, dmPolicy: next });
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/account/dm-policy`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dmPolicy: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
    } catch (err) {
      updateUser({ ...user, dmPolicy: policy });
      setError(getErrorMessage(err, t('dmPrivacySettings.couldNotSaveThisSetting')));
    }
  };

  return (
    <div className="space-y-4 pt-6 border-t border-[#262a39]">
      <div className="flex items-center gap-2 border-b border-[#262a39] pb-3">
        <MessageSquareLock className="w-4 h-4 text-[#00f59b]" />
        <h3 className="font-['Space_Grotesk'] text-sm font-bold text-white uppercase tracking-wider">
          {t('app.privateMessages')}
        </h3>
      </div>

      {error && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-400 font-mono text-xs flex items-center gap-2 animate-in fade-in">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
          {t('dmPrivacySettings.whoCanMessageMe')}
        </label>
        <CyberSelect
          ariaLabel={t('dmPrivacySettings.whoCanSendMePrivate')}
          value={policy}
          onChange={(v) => void save(v as DmPolicy)}
          options={[
            { value: 'servers', label: t('dmPrivacySettings.myFriendsAndTheMembers') },
            { value: 'friends', label: t('dmPrivacySettings.myFriendsOnly') },
          ]}
        />
      </div>
    </div>
  );
}
