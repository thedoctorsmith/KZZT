import type { Dispatch, SetStateAction } from 'react';
import { getMediaUrl } from '../../lib/api';
import type { AdminRegistrationSettings, AdminUserItem } from '@kzzt/shared';
import { ChevronRight } from 'lucide-react';
import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';

export type UserFilterId = 'all' | 'suspended' | 'unverified' | 'admins' | 'quota';
export type UserSort = 'recent' | 'name' | 'messages' | 'invites';
export const USER_FILTERS: {
  id: UserFilterId;
  label: string;
  test: (u: AdminUserItem) => boolean;
}[] = [
  {
    id: 'all',
    get label() {
      return i18n.t('adminUsersTab.all');
    },
    test: () => true,
  },
  {
    id: 'suspended',
    get label() {
      return i18n.t('adminUsersTab.suspended');
    },
    test: (u) => Boolean(u.suspension),
  },
  {
    id: 'unverified',
    get label() {
      return i18n.t('adminUsersTab.eMailPending');
    },
    test: (u) => !u.emailVerified,
  },
  {
    id: 'admins',
    get label() {
      return i18n.t('adminUsersTab.admins');
    },
    test: (u) => u.isAdmin,
  },
  {
    id: 'quota',
    get label() {
      return i18n.t('adminUsersTab.limitReached');
    },
    test: (u) => !u.inviteQuota.unlimited && u.inviteQuota.used >= u.inviteQuota.limit,
  },
];

/** Admin console > Utilisateurs. */
export function AdminUsersTab({
  registrations,
  setSelectedUserId,
  setUserFilter,
  setUserSort,
  userFilter,
  userSort,
  usersList,
  visibleUsers,
}: {
  registrations: AdminRegistrationSettings | null;
  setSelectedUserId: Dispatch<SetStateAction<string | null>>;
  setUserFilter: Dispatch<SetStateAction<UserFilterId>>;
  setUserSort: Dispatch<SetStateAction<UserSort>>;
  userFilter: UserFilterId;
  userSort: UserSort;
  usersList: AdminUserItem[];
  visibleUsers: AdminUserItem[];
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      {/* Quick filters and sort */}
      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
        {USER_FILTERS.map((f) => {
          const n = usersList.filter(f.test).length;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setUserFilter(f.id)}
              className={`px-2.5 py-1.5 border uppercase cursor-pointer transition ${
                userFilter === f.id
                  ? 'border-[#00f59b] bg-[#00f59b]/10 text-[#00f59b] font-bold'
                  : 'border-[#2c3144] text-[#848796] hover:text-white hover:border-[#3e4560]'
              }`}
            >
              {f.label} <span className="opacity-70">({n})</span>
            </button>
          );
        })}
        <label className="ml-auto flex items-center gap-2 text-[#717588]">
          <span className="hidden sm:inline">{t('adminUsersTab.sortBy')}</span>
          <select
            value={userSort}
            onChange={(e) => setUserSort(e.target.value as UserSort)}
            className="bg-[#181a24] border border-[#2c3144] focus:border-[#00f59b] px-2 py-1.5 text-white outline-none cursor-pointer"
          >
            <option value="recent">{t('adminUsersTab.newestSignUp')}</option>
            <option value="name">{t('adminUsersTab.username')}</option>
            <option value="messages">{t('adminUsersTab.messages')}</option>
            <option value="invites">{t('adminUsersTab.invitations7D')}</option>
          </select>
        </label>
      </div>

      {/* Compact list: a click opens the account card */}
      <div className="bg-[#141620] border border-[#262a39] font-mono text-xs">
        <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_90px_100px_28px] gap-3 px-3.5 py-2.5 bg-[#0f1118] text-[#717588] text-[11px] border-b border-[#262a39]">
          <span>{t('adminUsersTab.identity')}</span>
          <span>{t('adminUserPanel.invitedBy')}</span>
          <span>{t('adminUserPanel.activity')}</span>
          <span>{t('adminUsersTab.invitations')}</span>
          <span>{t('adminUserPanel.signUp')}</span>
          <span />
        </div>
        {visibleUsers.length === 0 ? (
          <p className="p-6 text-center text-[#717588]">
            {t('adminUsersTab.noMatchingUsersFound')}
          </p>
        ) : (
          <ul className="divide-y divide-[#1e2230]">
            {visibleUsers.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  onClick={() => setSelectedUserId(u.id)}
                  className="w-full text-left grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_90px_100px_28px] gap-x-3 gap-y-1 items-center px-3.5 py-2.5 hover:bg-[#1a1d29] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 h-7 shrink-0 bg-[#202534] border border-[#2e3346] flex items-center justify-center text-white font-bold">
                      {u.avatarUrl ? (
                        <img
                          src={getMediaUrl(u.avatarUrl)}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        u.username.slice(0, 2).toUpperCase()
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">
                        <span className="text-white font-bold">{u.username}</span>
                        <span className="text-[#717588]">#{u.discriminator}</span>
                      </span>
                      <span className="flex flex-wrap gap-1 mt-0.5 text-[9px]">
                        {u.isAdmin && (
                          <span className="px-1 border border-[#00f59b]/30 bg-[#00f59b]/10 text-[#00f59b]">
                            ADMIN
                          </span>
                        )}
                        {u.twoFactorEnabled && (
                          <span className="px-1 border border-[#00f59b]/30 text-[#00f59b]">
                            2FA
                          </span>
                        )}
                        {!u.emailVerified && (
                          <span className="px-1 border border-amber-400/30 bg-amber-400/10 text-amber-400">
                            {t('adminUserPanel.eMailPending')}
                          </span>
                        )}
                        {u.suspension && (
                          <span className="px-1 border border-rose-500/30 bg-rose-500/10 text-rose-400">
                            {t('adminUserPanel.suspended')}
                          </span>
                        )}
                      </span>
                    </span>
                  </span>
                  <span className="md:hidden text-[#717588]">
                    <ChevronRight className="w-4 h-4" />
                  </span>
                  <span className="col-span-2 md:col-span-1 truncate text-[#a1a4b6]">
                    <span className="md:hidden text-[#717588]">
                      {t('adminUsersTab.invitedBy')}{' '}
                    </span>
                    {u.invitedBy
                      ? `${u.invitedBy.username}#${u.invitedBy.discriminator}`
                      : u.invitedVia === 'MASTER'
                        ? t('adminUsersTab.masterCode')
                        : '—'}
                  </span>
                  <span className="hidden md:block text-[#a1a4b6] truncate">
                    {u.serverCount} srv · {u.messageCount} msg
                  </span>
                  <span className="hidden md:block">
                    {/* Open to all: the limit blocks nobody, only the count matters */}
                    {u.inviteQuota.unlimited || registrations?.mode === 'open' ? (
                      <span className="text-[#717588]">{u.inviteQuota.used} · ∞</span>
                    ) : (
                      <span
                        className={
                          u.inviteQuota.used >= u.inviteQuota.limit
                            ? 'text-amber-400 font-bold'
                            : 'text-white'
                        }
                      >
                        {u.inviteQuota.used} / {u.inviteQuota.limit}
                      </span>
                    )}
                  </span>
                  <span className="hidden md:block text-[#717588]">
                    {new Date(u.createdAt).toLocaleDateString(i18n.language)}
                  </span>
                  <span className="hidden md:flex justify-end text-[#717588]">
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
