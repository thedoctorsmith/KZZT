import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchWithAuth, getAvatarUrl } from '../lib/api';
import type { Server, ServerBan, ServerMember, ServerAuditEntry } from '@kzzt/shared';
import {
  X,
  Settings,
  Trash2,
  LogOut,
  Check,
  Loader2,
  AlertCircle,
  Gavel,
  Users,
  ScrollText,
  Search,
} from 'lucide-react';
import { ScrollRow } from './ScrollRow';
import { ServerIconUpload } from './ServerIconUpload';
import i18n, { label } from '../i18n';
import { useTranslation } from 'react-i18next';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

interface ServerSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  server: Server;
  onServerUpdated: (updatedServer: Server) => void;
  onServerDeleted: (serverId: string) => void;
  onServerLeft: (serverId: string) => void;
  /** Opens a member's card (role, kick, ban) from the MEMBRES tab */
  onOpenMember?: (member: ServerMember) => void;
}

type ServerSettingsTab = 'general' | 'members' | 'bans' | 'journal';

export function ServerSettingsModal({
  isOpen,
  onClose,
  server,
  onServerUpdated,
  onServerDeleted,
  onServerLeft,
  onOpenMember,
}: ServerSettingsModalProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isOwner = user?.id === server.ownerId;
  const isModerator =
    isOwner || server.members?.some((m) => m.userId === user?.id && m.role === 'ADMIN');

  const [name, setName] = useState(server.name);
  const [description, setDescription] = useState(server.description || '');
  const [iconUrl, setIconUrl] = useState(server.iconUrl || '');

  const [isSaving, setIsSaving] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ServerSettingsTab>('general');
  useEffect(() => {
    if (isOpen) {
      setActiveTab('general');
      setName(server.name);
      setDescription(server.description || '');
      setIconUrl(server.iconUrl || '');
      setErrorMessage(null);
      setSuccessMessage(null);
      setIsSuccess(false);
      setIsSaving(false);
      setConfirmDelete(false);
      setConfirmLeave(false);
    }
  }, [server.id, isOpen]);

  useEffect(() => {
    if (confirmDelete) {
      const timer = setTimeout(() => setConfirmDelete(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [confirmDelete]);

  useEffect(() => {
    if (confirmLeave) {
      const timer = setTimeout(() => setConfirmLeave(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [confirmLeave]);

  // Save the server changes (OWNER)
  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSaving(true);
    setIsSuccess(false);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/servers/${server.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          iconUrl: iconUrl.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('serverSettingsModal.couldNotUpdateTheServer'));
      }

      setIsSaving(false);
      setIsSuccess(true);
      setSuccessMessage(t('serverSettingsModal.serverUpdated'));
      onServerUpdated(data);

      setTimeout(() => {
        onClose();
      }, 550);
    } catch (err: any) {
      setErrorMessage(err.message || t('serverSettingsModal.unknownError'));
      setIsSaving(false);
    }
  };

  // Permanently delete the server (OWNER)
  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }

    setIsDeleting(true);
    setErrorMessage(null);

    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/servers/${server.id}`, {
        method: 'DELETE',
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('serverSettingsModal.couldNotDeleteTheServer'));
      }

      onServerDeleted(server.id);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || t('channelSettingsModal.couldNotDelete'));
      setIsDeleting(false);
      setConfirmDelete(false);
    }
  };

  // Leave the server (non-OWNER member)
  const handleLeave = async () => {
    if (!confirmLeave) {
      setConfirmLeave(true);
      return;
    }

    setIsLeaving(true);
    setErrorMessage(null);

    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/servers/${server.id}/leave`, {
        method: 'POST',
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('serverSettingsModal.couldNotLeaveTheServer'));
      }

      onServerLeft(server.id);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || t('serverSettingsModal.error'));
      setIsLeaving(false);
      setConfirmLeave(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/55 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg max-h-[80vh] flex flex-col bg-[#1a1d29] border border-[#2c3144] shadow-[0_25px_70px_rgba(0,0,0,0.7)] p-6 clip-chamfer-modal animate-modal-content"
      >
        {/* Neon top accent */}
        <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />

        <div className="flex items-center justify-between pb-4 border-b border-[#262a39] mb-4 shrink-0">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#00f59b]" />
            <h2 className="font-['Space_Grotesk'] text-base font-bold text-white uppercase tracking-wider">
              {isOwner
                ? t('serverSettingsModal.serverSettings')
                : t('serverSettingsModal.serverOptions')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#6a6e82] hover:text-[#00f59b] transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Management tabs (owner and admins): same style as the account settings */}
        {isModerator && (
          <ScrollRow
            className="mb-4 shrink-0"
            innerClassName="flex gap-1 pb-3 border-b border-[#262a39]"
            arrowClassName="bg-[#1a1d29]"
          >
            {(
              [
                { id: 'general', label: t('shortcuts.groups.general'), icon: Settings },
                {
                  id: 'members',
                  label: t('serverSettingsModal.members', { v1: server.members?.length ?? 0 }),
                  icon: Users,
                },
                { id: 'bans', label: t('serverSettingsModal.banned'), icon: Gavel },
                { id: 'journal', label: t('serverSettingsModal.log'), icon: ScrollText },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`whitespace-nowrap flex items-center gap-2 px-3 py-2 text-xs font-mono transition shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#00f59b]/15 text-[#00f59b] border-b-2 border-[#00f59b] font-bold'
                    : 'text-[#85899c] hover:text-white hover:bg-[#1e2230]'
                }`}
              >
                <tab.icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            ))}
          </ScrollRow>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto chat-scrollbar pr-1">
          {activeTab === 'general' && errorMessage && (
            <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs font-mono flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {activeTab === 'general' && successMessage && (
            <div className="mb-4 p-3 bg-[#00f59b]/10 border border-[#00f59b]/40 text-[#00f59b] text-xs font-mono flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {activeTab !== 'general' ? null : isOwner ? (
            <form onSubmit={handleUpdate} className="space-y-4">
              <div>
                <label className="block font-mono text-xs uppercase text-[#85899c] mb-1.5">
                  {t('serverSettingsModal.serverName')}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3 py-2 text-sm text-white font-mono outline-none"
                  required
                  maxLength={64}
                />
              </div>

              <div>
                <label className="block font-mono text-xs uppercase text-[#85899c] mb-1.5">
                  {t('serverSettingsModal.descriptionOptional')}
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  placeholder={t('serverSettingsModal.eGCommunityChatHub')}
                  className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3 py-2 text-xs text-white font-mono outline-none resize-none"
                  maxLength={255}
                />
              </div>

              <ServerIconUpload
                iconUrl={iconUrl || null}
                serverName={name}
                onChange={(url) => setIconUrl(url || '')}
                disabled={isSaving || isDeleting}
              />

              <div className="pt-2 flex items-center justify-between border-t border-[#262a39]">
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isDeleting || isSaving}
                  className={`clip-chamfer-sm border font-mono text-xs uppercase px-4 py-2 whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                    confirmDelete
                      ? 'border-rose-500 bg-rose-600 text-white animate-pulse shadow-[0_0_15px_rgba(244,63,94,0.4)]'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500 hover:text-white hover:border-rose-500'
                  }`}
                >
                  {isDeleting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  {/* Short label on phones: the button keeps the height of "Enregistrer" */}
                  <span className="sm:hidden">
                    {confirmDelete ? t('memberProfileModal.confirm') : t('deleteAccount.word')}
                  </span>
                  <span className="hidden sm:inline">
                    {confirmDelete
                      ? t('channelSettingsModal.confirmDeletion')
                      : t('serverSettingsModal.deleteTheServer')}
                  </span>
                </button>

                <button
                  type="submit"
                  disabled={isSaving || isDeleting || isSuccess || !name.trim()}
                  className={`clip-chamfer-sm border border-transparent font-['Space_Grotesk'] font-bold text-xs uppercase px-4 py-2 whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
                    isSuccess
                      ? 'bg-[#00f59b] text-black shadow-[0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.6)]'
                      : 'bg-[#00f59b] hover:bg-white text-black neon-glow disabled:opacity-40'
                  }`}
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t('profileSettingsTab.saving')}</span>
                    </>
                  ) : isSuccess ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{t('channelSettingsModal.saved')}</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{t('skinSettings.save')}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-3 bg-[#141622] border border-[#262a39] font-mono text-xs text-[#85899c]">
                <p>
                  {t('serverSettingsModal.youAreAMemberOf')}{' '}
                  <strong className="text-white">{server.name}</strong>.
                </p>
                <p className="text-[11px] text-[#5e6275] mt-1">
                  {t('serverSettingsModal.onlyTheOwnerCanChange')}
                </p>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                {confirmLeave ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmLeave(false)}
                      className="clip-chamfer-sm border border-[#2c3144] hover:border-[#3d445e] text-[#8e92a4] hover:text-white font-mono text-xs uppercase px-4 py-2 transition cursor-pointer"
                    >
                      {t('dmCallPanel.cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={handleLeave}
                      disabled={isLeaving}
                      className="clip-chamfer-sm bg-rose-600 hover:bg-rose-500 text-white font-mono text-xs uppercase px-4 py-2 transition cursor-pointer flex items-center gap-2 font-bold shadow-[0_0_15px_rgba(225,29,72,0.4)] animate-pulse"
                    >
                      {isLeaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LogOut className="w-3.5 h-3.5" />
                      )}
                      <span>{t('serverSettingsModal.confirmLeaving')}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleLeave}
                    disabled={isLeaving}
                    className="clip-chamfer-sm bg-rose-500/20 border border-rose-500/50 hover:bg-rose-500 text-rose-300 hover:text-white font-mono text-xs uppercase px-4 py-2 transition cursor-pointer flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('serverSettingsModal.leaveThisServer')}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {isModerator && activeTab === 'members' && (
            <ServerMembersSection
              server={server}
              currentUserId={user?.id}
              onOpenMember={onOpenMember}
            />
          )}
          {isModerator && activeTab === 'bans' && (
            <ServerBansSection serverId={server.id} isOpen={isOpen} />
          )}
          {isModerator && activeTab === 'journal' && (
            <ServerJournalSection serverId={server.id} isOpen={isOpen} />
          )}
        </div>
      </div>
    </div>
  );
}

const ROLE_ORDER: Record<ServerMember['role'], number> = { OWNER: 0, ADMIN: 1, MEMBER: 2 };

/**
 * Server members (owner and admins): roles visible at a glance, search, and access to the
 * member card to appoint an admin, kick or ban (same rules as the member list).
 */
function ServerMembersSection({
  server,
  currentUserId,
  onOpenMember,
}: {
  server: Server;
  currentUserId?: string;
  onOpenMember?: (member: ServerMember) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const myRole =
    server.ownerId === currentUserId
      ? 'OWNER'
      : server.members?.find((m) => m.userId === currentUserId)?.role;
  const q = query.trim().toLowerCase();
  const members = [...(server.members || [])]
    .map((m) => ({ ...m, role: m.userId === server.ownerId ? ('OWNER' as const) : m.role }))
    .filter((m) => !q || m.user.username.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.user.username.localeCompare(b.user.username),
    );

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#585c6e]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('serverSettingsModal.searchForAMember')}
          className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] text-white text-xs pl-8 pr-3 py-2 rounded-sm outline-none font-mono placeholder:text-[#525566]"
        />
      </div>

      {members.length === 0 ? (
        <p className="font-mono text-[11px] text-[#585c6e]">
          {t('serverSettingsModal.noMatchingMembers')}
        </p>
      ) : (
        <div className="space-y-2">
          {members.map((m) => {
            const canManage =
              m.userId !== currentUserId &&
              m.role !== 'OWNER' &&
              (myRole === 'OWNER' || (myRole === 'ADMIN' && m.role === 'MEMBER'));
            return (
              <div
                key={m.userId}
                className="flex items-center justify-between gap-3 p-2.5 bg-[#141622] border border-[#262a39]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {m.user.avatarUrl ? (
                    <img
                      src={getAvatarUrl(m.user.avatarUrl)}
                      alt=""
                      className="w-7 h-7 rounded-full object-cover border border-[#00f59b]/50 shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full border border-[#00f59b]/50 bg-[#222636] flex items-center justify-center font-['Space_Grotesk'] font-bold text-xs text-[#00f59b] shrink-0">
                      {m.user.username.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-['Space_Grotesk'] font-bold text-xs text-white uppercase truncate">
                      {m.user.username}{' '}
                      <span className="font-mono text-[10px] text-[#717486] normal-case">
                        #{m.user.discriminator}
                      </span>
                    </p>
                    <p className="font-mono text-[10px] text-[#717588] truncate">
                      {t('serverSettingsModal.memberSince')}{' '}
                      {new Date(m.joinedAt).toLocaleDateString(i18n.language)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`font-mono text-[8px] px-1 py-0.5 uppercase border rounded-sm ${
                      m.role === 'OWNER'
                        ? 'border-[#00f59b]/40 bg-[#00f59b]/10 text-[#00f59b]'
                        : m.role === 'ADMIN'
                          ? 'border-amber-400/40 bg-amber-400/10 text-amber-400'
                          : 'border-[#2d3042] text-[#7a7d8d]'
                    }`}
                  >
                    {m.role === 'OWNER'
                      ? 'OWNER'
                      : m.role === 'ADMIN'
                        ? 'ADMIN'
                        : t('membersSidebar.member')}
                  </span>
                  {canManage && onOpenMember && (
                    <button
                      type="button"
                      onClick={() => onOpenMember(m)}
                      className="clip-chamfer-sm border border-[#2c3144] hover:border-[#00f59b] bg-[#1a1d29] hover:bg-[#00f59b]/10 text-[#a0a3b5] hover:text-[#00f59b] font-mono text-[10px] font-bold uppercase px-2.5 py-1.5 transition cursor-pointer"
                    >
                      {t('serverSettingsModal.manage')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Server moderation log (owner and admins): who did what, when.
 * Deleted messages only appear by author and channel, never by their text.
 */
function ServerJournalSection({ serverId, isOpen }: { serverId: string; isOpen: boolean }) {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<ServerAuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setEntries(null);
    setError(null);
    fetchWithAuth(`${API_BASE_URL}/api/servers/${serverId}/audit-log`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok)
          throw new Error(data?.error || i18n.t('serverSettingsModal.couldNotLoadTheLog'));
        setEntries(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || i18n.t('serverSettingsModal.couldNotLoadTheLog'));
      });
    return () => {
      cancelled = true;
    };
  }, [serverId, isOpen]);

  return (
    <div className="space-y-3">
      {error && (
        <div className="p-2.5 bg-rose-500/10 border border-rose-500/40 text-rose-300 text-[11px] font-mono flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {entries === null && !error ? (
        <div className="flex justify-center py-3 text-[#00f59b]">
          <Loader2 className="w-4 h-4 animate-spin" />
        </div>
      ) : entries && entries.length === 0 ? (
        <p className="font-mono text-[11px] text-[#585c6e]">
          {t('serverSettingsModal.noActionsRecordedYet')}
        </p>
      ) : (
        <div className="space-y-2">
          {(entries || []).map((e) => (
            <div
              key={e.id}
              className="p-2.5 bg-[#141622] border border-[#262a39] space-y-1 min-w-0"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-['Space_Grotesk'] font-bold text-xs text-[#00f59b] uppercase truncate">
                  {label('serverAudit', e.action)}
                </span>
                <span className="font-mono text-[10px] text-[#717588] whitespace-nowrap">
                  {new Date(e.createdAt).toLocaleString(i18n.language, {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </span>
              </div>
              <p className="font-mono text-[11px] text-[#a1a4b6] break-words">
                <span className="text-white">
                  {e.actor
                    ? `${e.actor.username}#${e.actor.discriminator}`
                    : t('serverSettingsModal.accountDeleted')}
                </span>
                {e.targetLabel && (
                  <>
                    {' '}
                    → <span className="text-white">{e.targetLabel}</span>
                  </>
                )}
              </p>
              {e.details && (
                <p className="font-mono text-[10px] text-[#717588] break-words">
                  {Object.entries(e.details)
                    .map(([k, v]) => t('common.keyValue', { k, v }))
                    .join(' · ')}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * List of the server's banned users (owner and admins), with unbanning.
 */
function ServerBansSection({ serverId, isOpen }: { serverId: string; isOpen: boolean }) {
  const { t } = useTranslation();
  const [bans, setBans] = useState<ServerBan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unbanningId, setUnbanningId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setBans(null);
    setError(null);
    fetchWithAuth(`${API_BASE_URL}/api/servers/${serverId}/bans`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok)
          throw new Error(data?.error || i18n.t('serverSettingsModal.couldNotLoadTheBans'));
        setBans(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || i18n.t('serverSettingsModal.couldNotLoadTheBans'));
      });
    return () => {
      cancelled = true;
    };
  }, [serverId, isOpen]);

  const handleUnban = async (ban: ServerBan) => {
    setUnbanningId(ban.userId);
    setError(null);
    try {
      const res = await fetchWithAuth(
        `${API_BASE_URL}/api/servers/${serverId}/bans/${ban.userId}`,
        { method: 'DELETE' },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('serverSettingsModal.couldNotLiftThisBan'));
      setBans((prev) => (prev || []).filter((b) => b.userId !== ban.userId));
    } catch (err: any) {
      setError(err.message || t('serverSettingsModal.couldNotLiftThisBan'));
    } finally {
      setUnbanningId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Gavel className="w-4 h-4 text-amber-400" />
          <h3 className="font-['Space_Grotesk'] text-xs font-bold text-white uppercase tracking-wider">
            {t('serverSettingsModal.bannedMembers')}
          </h3>
        </div>
        <span className="font-mono text-[10px] text-[#717588]">{bans ? bans.length : '…'}</span>
      </div>

      {error && (
        <div className="p-2.5 bg-rose-500/10 border border-rose-500/40 text-rose-300 text-[11px] font-mono flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {bans === null && !error ? (
        <div className="flex justify-center py-3 text-[#00f59b]">
          <Loader2 className="w-4 h-4 animate-spin" />
        </div>
      ) : bans && bans.length === 0 ? (
        <p className="font-mono text-[11px] text-[#585c6e]">
          {t('serverSettingsModal.noBannedMembers')}
        </p>
      ) : (
        <div className="space-y-2">
          {(bans || []).map((ban) => (
            <div
              key={ban.userId}
              className="flex items-center justify-between gap-3 p-2.5 bg-[#141622] border border-[#262a39]"
            >
              <div className="min-w-0">
                <p className="font-['Space_Grotesk'] font-bold text-xs text-white uppercase truncate">
                  {ban.username}{' '}
                  <span className="font-mono text-[10px] text-[#717486] normal-case">
                    #{ban.discriminator}
                  </span>
                </p>
                <p className="font-mono text-[10px] text-[#717588] truncate">
                  {t('serverSettingsModal.bannedOn')}{' '}
                  {new Date(ban.bannedAt).toLocaleDateString(i18n.language)}
                  {ban.reason ? t('serverSettingsModal.text', { reason: ban.reason }) : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleUnban(ban)}
                disabled={unbanningId === ban.userId}
                className="clip-chamfer-sm shrink-0 border border-[#2c3144] hover:border-[#00f59b] bg-[#1a1d29] hover:bg-[#00f59b]/10 text-[#a0a3b5] hover:text-[#00f59b] font-mono text-[10px] font-bold uppercase px-2.5 py-1.5 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {unbanningId === ban.userId ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Check className="w-3 h-3" />
                )}
                <span>{t('serverSettingsModal.lift')}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
