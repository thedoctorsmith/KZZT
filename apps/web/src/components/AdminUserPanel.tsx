import { useEffect, useState } from 'react';
import {
  X,
  Eye,
  Lock,
  Ban,
  Trash2,
  Loader2,
  AlertCircle,
  Server as ServerIcon,
  UserPlus,
  Flag,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import type { AdminUserDetail, AdminUserItem, ReportStatus } from '@kzzt/shared';
import { fetchWithAuth, getMediaUrl } from '../lib/api';
import i18n, { label } from '../i18n';
import { useTranslation } from 'react-i18next';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

const STATUS_LABELS: Record<ReportStatus, { label: string; className: string }> = {
  OPEN: {
    get label() {
      return i18n.t('adminUserPanel.open');
    },
    className: 'text-amber-400 border-amber-400/40 bg-amber-400/10',
  },
  RESOLVED: {
    get label() {
      return i18n.t('adminUserPanel.handled');
    },
    className: 'text-[#00f59b] border-[#00f59b]/30 bg-[#00f59b]/10',
  },
  DISMISSED: {
    get label() {
      return i18n.t('adminUserPanel.dismissed');
    },
    className: 'text-[#717588] border-[#2d3447]',
  },
};

const VIA_LABELS: Record<string, string> = {
  get FRIEND() {
    return i18n.t('adminUserPanel.friendLink');
  },
  get SERVER() {
    return i18n.t('adminUserPanel.serverLink');
  },
  get MASTER() {
    return i18n.t('adminUserPanel.masterCode');
  },
};

interface AdminUserPanelProps {
  /** Account shown (refreshed after each action, from the console's list) */
  user: AdminUserItem;
  /** Changes after every console reload: the card reloads too */
  version: number;
  isSelf: boolean;
  revealedEmail?: string;
  resetTwoFactorPending: boolean;
  resetQuotaPending: boolean;
  purgeMessagesPending: boolean;
  onClose: () => void;
  onRevealEmail: () => void;
  onSuspend: () => void;
  onUnsuspend: () => void;
  onResetTwoFactor: () => void;
  onResetQuota: () => void;
  onPurgeMessages: () => void;
  onDelete: () => void;
  onOpenUser: (userId: string) => void;
}

/**
 * An account's card in the console: identity, origin, activity, servers, invited people,
 * reports against it, and every admin action in one place.
 */
export function AdminUserPanel({
  user,
  version,
  isSelf,
  revealedEmail,
  resetTwoFactorPending,
  resetQuotaPending,
  purgeMessagesPending,
  onClose,
  onRevealEmail,
  onSuspend,
  onUnsuspend,
  onResetTwoFactor,
  onResetQuota,
  onPurgeMessages,
  onDelete,
  onOpenUser,
}: AdminUserPanelProps) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    fetchWithAuth(`${API_BASE_URL}/api/admin/users/${user.id}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok)
          throw new Error(data?.error || i18n.t('adminUserPanel.couldNotLoadTheProfile'));
        setDetail(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || i18n.t('adminUserPanel.couldNotLoadTheProfile'));
      });
    return () => {
      cancelled = true;
    };
  }, [user.id, version]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const loaded = detail && detail.user.id === user.id ? detail : null;
  const quota = user.inviteQuota;

  return (
    <div
      className="fixed inset-0 z-[105] flex justify-end bg-black/55 animate-modal-backdrop"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md h-full bg-[#13151f] border-l border-[#262a39] flex flex-col shadow-2xl select-text"
        aria-label={t('adminUserPanel.sProfile', { username: user.username })}
      >
        {/* Header */}
        <header className="p-4 border-b border-[#262a39] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 shrink-0 bg-[#202534] border border-[#2e3346] flex items-center justify-center text-white font-bold">
              {user.avatarUrl ? (
                <img
                  src={getMediaUrl(user.avatarUrl)}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                user.username.slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <p className="font-['Space_Grotesk'] font-bold text-white text-base truncate">
                {user.username}
                <span className="font-mono text-xs text-[#717588]">#{user.discriminator}</span>
              </p>
              <div className="mt-1 flex flex-wrap gap-1.5 font-mono text-[10px]">
                {user.isAdmin && (
                  <span className="px-1.5 py-0.5 border border-[#00f59b]/30 bg-[#00f59b]/10 text-[#00f59b]">
                    ADMIN ROOT
                  </span>
                )}
                {user.twoFactorEnabled && (
                  <span className="px-1.5 py-0.5 border border-[#00f59b]/30 bg-[#00f59b]/10 text-[#00f59b] inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" /> 2FA
                  </span>
                )}
                {user.emailVerified ? (
                  <span className="px-1.5 py-0.5 border border-[#00f59b]/30 bg-[#00f59b]/10 text-[#00f59b] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {t('adminUserPanel.verified')}
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 border border-amber-400/30 bg-amber-400/10 text-amber-400 inline-flex items-center gap-1">
                    <XCircle className="w-3 h-3" /> {t('adminUserPanel.eMailPending')}
                  </span>
                )}
                {user.suspension && (
                  <span className="px-1.5 py-0.5 border border-rose-500/30 bg-rose-500/10 text-rose-400 inline-flex items-center gap-1">
                    <Ban className="w-3 h-3" /> {t('adminUserPanel.suspended')}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
            title={t('common.close')}
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto chat-scrollbar p-4 space-y-5 font-mono text-xs">
          {/* Identity and origin */}
          <section className="space-y-2">
            <Row label={t('auth.field.email')}>
              {revealedEmail ? (
                <span className="text-white break-all">{revealedEmail}</span>
              ) : (
                <span className="inline-flex items-center gap-2 text-[#a1a4b6]">
                  {user.emailMasked}
                  <button
                    type="button"
                    onClick={onRevealEmail}
                    className="text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                    title={t('adminUserPanel.showTheFullAddressAccess')}
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
            </Row>
            <Row label={t('adminUserPanel.signUp')}>
              {new Date(user.createdAt).toLocaleDateString(i18n.language)}
            </Row>
            <Row label={t('adminUserPanel.invitedBy')}>
              {user.invitedBy ? (
                <button
                  type="button"
                  onClick={() => onOpenUser(user.invitedBy!.id)}
                  className="text-white hover:text-[#00f59b] transition cursor-pointer"
                >
                  {user.invitedBy.username}
                  <span className="text-[#717588]">#{user.invitedBy.discriminator}</span>
                </button>
              ) : (
                <span className="text-[#717588]">
                  {user.invitedVia === 'MASTER'
                    ? t('adminUserPanel.masterCode')
                    : t('adminUserPanel.beforeTracking')}
                </span>
              )}
              {user.invitedVia && user.invitedVia !== 'MASTER' && (
                <span className="ml-2 text-[10px] text-[#717588]">
                  {VIA_LABELS[user.invitedVia]}
                </span>
              )}
            </Row>
            <Row label={t('adminUserPanel.activity')}>
              {i18n.t('adminUserPanel.servers', { count: user.serverCount })} ·{' '}
              {i18n.t('adminUserPanel.channelMessages', { count: user.messageCount })}
              {loaded &&
                ` · ${i18n.t('adminUserPanel.directMessages', { count: loaded.directMessagesSent })}`}
            </Row>
            <Row label={t('adminUserPanel.invitations7D')}>
              {quota.unlimited ? (
                <span className="text-[#717588]">
                  {quota.used} {t('adminUserPanel.noLimit')}
                </span>
              ) : (
                <span
                  className={quota.used >= quota.limit ? 'text-amber-400 font-bold' : 'text-white'}
                >
                  {quota.used} / {quota.limit}
                </span>
              )}
            </Row>
            {user.suspension && (
              <Row label={t('adminUserPanel.suspension')}>
                <span className="text-rose-400">
                  {user.suspension.suspendedUntil
                    ? t('adminUserPanel.until', {
                        v1: new Date(user.suspension.suspendedUntil).toLocaleDateString(
                          i18n.language,
                        ),
                      })
                    : t('adminUserPanel.indefinite')}
                  {user.suspension.reason
                    ? t('serverSettingsModal.text', { reason: user.suspension.reason })
                    : ''}
                </span>
              </Row>
            )}
          </section>

          {error && (
            <div className="p-2.5 bg-rose-500/10 border border-rose-500/40 text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {!loaded && !error && (
            <div className="flex justify-center py-3 text-[#00f59b]">
              <Loader2 className="w-4 h-4 animate-spin" />
            </div>
          )}

          {loaded && (
            <>
              <Section
                icon={<ServerIcon className="w-3.5 h-3.5 text-cyan-400" />}
                title={t('adminDashboard.servers2')}
                count={loaded.servers.length}
              >
                {loaded.servers.length === 0 ? (
                  <Empty>{t('adminUserPanel.noServers')}</Empty>
                ) : (
                  loaded.servers.map((s) => (
                    <Item key={s.id}>
                      <span className="text-white truncate">{s.name}</span>
                      <RoleBadge role={s.role} />
                    </Item>
                  ))
                )}
              </Section>

              <Section
                icon={<UserPlus className="w-3.5 h-3.5 text-[#00f59b]" />}
                title={t('adminUserPanel.peopleInvited')}
                count={loaded.invitedUsers.length}
              >
                {loaded.invitedUsers.length === 0 ? (
                  <Empty>{t('adminUserPanel.nobodyYet')}</Empty>
                ) : (
                  loaded.invitedUsers.map((u) => (
                    <Item key={u.id}>
                      <button
                        type="button"
                        onClick={() => onOpenUser(u.id)}
                        className="text-white hover:text-[#00f59b] transition cursor-pointer truncate text-left"
                      >
                        {u.username}
                        <span className="text-[#717588]">#{u.discriminator}</span>
                      </button>
                      <span className="text-[10px] text-[#717588] whitespace-nowrap">
                        {u.via ? `${VIA_LABELS[u.via]} · ` : ''}
                        {new Date(u.createdAt).toLocaleDateString(i18n.language)}
                      </span>
                    </Item>
                  ))
                )}
              </Section>

              <Section
                icon={<Flag className="w-3.5 h-3.5 text-amber-400" />}
                title={t('adminUserPanel.reportsAgainstThem')}
                count={loaded.reportsAgainst.length}
              >
                {loaded.reportsAgainst.length === 0 ? (
                  <Empty>{t('adminUserPanel.noReports')}</Empty>
                ) : (
                  loaded.reportsAgainst.map((r) => (
                    <Item key={r.id}>
                      <span className="text-white truncate">{label('reportReason', r.reason)}</span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] text-[#717588]">
                          {new Date(r.createdAt).toLocaleDateString(i18n.language)}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 border text-[9px] ${STATUS_LABELS[r.status].className}`}
                        >
                          {STATUS_LABELS[r.status].label}
                        </span>
                      </span>
                    </Item>
                  ))
                )}
                <p className="text-[10px] text-[#717588] pt-1">
                  {t('adminUserPanel.reportsSentByThisAccount')} {loaded.reportsFiled}
                </p>
              </Section>
            </>
          )}
        </div>

        {/* Actions */}
        {!isSelf && (
          <footer className="p-4 border-t border-[#262a39] grid grid-cols-2 gap-2 shrink-0 font-mono text-[11px]">
            {!user.isAdmin &&
              (user.suspension ? (
                <ActionButton tone="green" onClick={onUnsuspend}>
                  {t('adminUserPanel.liftTheSuspension')}
                </ActionButton>
              ) : (
                <ActionButton tone="amber" onClick={onSuspend}>
                  <Ban className="w-3.5 h-3.5" /> {t('adminUserPanel.suspend')}
                </ActionButton>
              ))}
            {!quota.unlimited && quota.used > 0 && (
              <ActionButton tone={resetQuotaPending ? 'confirm' : 'neutral'} onClick={onResetQuota}>
                {resetQuotaPending
                  ? t('adminUserPanel.confirmInvitationsTo0')
                  : t('adminUserPanel.invitationsTo0')}
              </ActionButton>
            )}
            {user.twoFactorEnabled && (
              <ActionButton
                tone={resetTwoFactorPending ? 'confirm' : 'neutral'}
                onClick={onResetTwoFactor}
              >
                {resetTwoFactorPending
                  ? t('adminUserPanel.confirmReset2fa')
                  : t('adminUserPanel.reset2fa')}
              </ActionButton>
            )}
            <ActionButton tone={purgeMessagesPending ? 'confirm' : 'red'} onClick={onPurgeMessages}>
              {purgeMessagesPending
                ? t('adminUserPanel.confirmEraseEverything')
                : t('adminUserPanel.eraseTheirMessages')}
            </ActionButton>
            <ActionButton tone="red" onClick={onDelete}>
              <Trash2 className="w-3.5 h-3.5" /> {t('adminUserPanel.deleteTheAccount')}
            </ActionButton>
          </footer>
        )}
      </aside>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 items-baseline">
      <span className="text-[10px] text-[#717588]">{label}</span>
      <span className="text-[#d6d8e2] min-w-0">{children}</span>
    </div>
  );
}

function Section({
  icon,
  title,
  count,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        {icon}
        <h3 className="font-['Space_Grotesk'] text-xs font-bold uppercase tracking-wider text-white">
          {title}
        </h3>
        <span className="ml-auto text-[10px] text-[#717588]">{count}</span>
      </div>
      <div className="space-y-1.5">{children}</div>
    </section>
  );
}

function Item({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-2.5 py-2 bg-[#141620] border border-[#262a39] min-w-0">
      {children}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] text-[#585c6e]">// {children}</p>;
}

function RoleBadge({ role }: { role: 'OWNER' | 'ADMIN' | 'MEMBER' }) {
  const { t } = useTranslation();
  return (
    <span
      className={`text-[8px] px-1 py-0.5 uppercase border rounded-sm shrink-0 ${
        role === 'OWNER'
          ? 'border-[#00f59b]/40 bg-[#00f59b]/10 text-[#00f59b]'
          : role === 'ADMIN'
            ? 'border-amber-400/40 bg-amber-400/10 text-amber-400'
            : 'border-[#2d3042] text-[#7a7d8d]'
      }`}
    >
      {role === 'OWNER' ? 'OWNER' : role === 'ADMIN' ? 'ADMIN' : t('membersSidebar.member')}
    </span>
  );
}

function ActionButton({
  tone,
  onClick,
  children,
}: {
  tone: 'neutral' | 'amber' | 'red' | 'green' | 'confirm';
  onClick: () => void;
  children: React.ReactNode;
}) {
  const tones = {
    neutral: 'bg-[#1a1e2b] hover:bg-[#252a3d] border-[#2d3447] text-white',
    amber: 'bg-amber-400/10 hover:bg-amber-400/25 border-amber-400/30 text-amber-400',
    red: 'bg-rose-500/10 hover:bg-rose-500/25 border-rose-500/30 text-rose-400',
    green: 'bg-[#00f59b]/10 hover:bg-[#00f59b]/25 border-[#00f59b]/30 text-[#00f59b]',
    confirm: 'bg-amber-400 border-amber-400 text-black font-bold',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={`btn-cyber-interactive flex items-center justify-center gap-1.5 px-2 py-2 border cursor-pointer ${tones[tone]}`}
    >
      {children}
    </button>
  );
}
