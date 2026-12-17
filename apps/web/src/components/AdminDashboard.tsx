import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Users,
  Server as ServerIcon,
  MessageSquare,
  Activity,
  RefreshCw,
  AlertTriangle,
  Search,
  Database,
  Radio,
  ArrowLeft,
  Flag,
  Ban,
  ScrollText,
  FileText,
  Lock,
  Hash,
  Keyboard,
} from 'lucide-react';
import { ScrollRow } from './ScrollRow';
import { fetchWithAuth } from '../lib/api';
import { AdminUserPanel } from './AdminUserPanel';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import type {
  AdminTelemetry,
  AdminUserItem,
  AdminServerItem,
  AdminChannelItem,
  AdminReportItem,
  ReportStatus,
  AdminAuditEntry,
  AdminActivityItem,
  AdminFileItem,
  AdminRegistrationSettings,
  RegistrationMode,
} from '@kzzt/shared';
import { KeyboardSoundStudio } from './admin/KeyboardSoundStudio';
import { AdminAuditTab } from './admin/AdminAuditTab';
import { AdminReportsTab } from './admin/AdminReportsTab';
import { AdminChannelsTab } from './admin/AdminChannelsTab';
import { AdminServersTab } from './admin/AdminServersTab';
import {
  AdminUsersTab,
  USER_FILTERS,
  type UserFilterId,
  type UserSort,
} from './admin/AdminUsersTab';
import { AdminFilesTab } from './admin/AdminFilesTab';
import { AdminTelemetryTab } from './admin/AdminTelemetryTab';
import { FeedbackPanel } from './admin/FeedbackPanel';
import { useTranslation } from 'react-i18next';

interface AdminDashboardProps {
  isOpen: boolean;
  onClose: () => void;
  /** Opens the account settings on two-factor authentication (required for the console) */
  onRequireTwoFactor?: () => void;
}

export function AdminDashboard({ isOpen, onClose, onRequireTwoFactor }: AdminDashboardProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<
    | 'telemetry'
    | 'users'
    | 'servers'
    | 'channels'
    | 'files'
    | 'reports'
    | 'feedback'
    | 'audit'
    | 'sounds'
  >('telemetry');
  // Sound studio: tab for the platform owner only (also checked by the server)
  const [isPlatformOwner, setIsPlatformOwner] = useState(false);
  const [activity, setActivity] = useState<AdminActivityItem[]>([]);
  // Console locked until the administrator turns on two-factor authentication
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);
  const [resetTwoFactorId, setResetTwoFactorId] = useState<string | null>(null);
  const [purgeMessagesId, setPurgeMessagesId] = useState<string | null>(null);
  // Registration open or closed (closed: only the master code can create an account)
  const [registrations, setRegistrations] = useState<AdminRegistrationSettings | null>(null);
  const [dailyCapInput, setDailyCapInput] = useState('');
  const [isSavingRegistrations, setIsSavingRegistrations] = useState(false);
  const [resetQuotaId, setResetQuotaId] = useState<string | null>(null);
  // Users tab: quick filter, sort and open card
  const [userFilter, setUserFilter] = useState<UserFilterId>('all');
  const [userSort, setUserSort] = useState<UserSort>('recent');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  // Goes up on every data reload: the open card reloads too
  const [dataVersion, setDataVersion] = useState(0);
  const [filesList, setFilesList] = useState<AdminFileItem[]>([]);
  const [fileToDelete, setFileToDelete] = useState<string | null>(null);
  // Email addresses shown in clear on demand (every lookup is logged on the server)
  const [revealedEmails, setRevealedEmails] = useState<Record<string, string>>({});
  const [auditLog, setAuditLog] = useState<AdminAuditEntry[]>([]);
  const [reportsList, setReportsList] = useState<AdminReportItem[]>([]);
  const [reportFilter, setReportFilter] = useState<ReportStatus | 'ALL'>('OPEN');
  const [openReportsCount, setOpenReportsCount] = useState(0);
  // Feedback (bug, idea) to handle: tab badge, updated by the panel once opened
  const [openFeedbackCount, setOpenFeedbackCount] = useState(0);
  const [reportActionId, setReportActionId] = useState<string | null>(null);

  // Account suspension (from the Users tab or a report card)
  const [suspendTarget, setSuspendTarget] = useState<{
    userId: string;
    name: string;
    reportId?: string;
    defaultReason?: string;
  } | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendDuration, setSuspendDuration] = useState<1 | 7 | 30 | null>(7);
  const [isSuspending, setIsSuspending] = useState(false);

  const openSuspendDialog = (target: {
    userId: string;
    name: string;
    reportId?: string;
    defaultReason?: string;
  }) => {
    setSuspendTarget(target);
    setSuspendReason(target.defaultReason || '');
    setSuspendDuration(7);
  };
  const [telemetry, setTelemetry] = useState<AdminTelemetry | null>(null);
  const [usersList, setUsersList] = useState<AdminUserItem[]>([]);
  const [serversList, setServersList] = useState<AdminServerItem[]>([]);
  const [channelsList, setChannelsList] = useState<AdminChannelItem[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isCleaningUnverified, setIsCleaningUnverified] = useState(false);

  // Deletion confirmation modal
  const [confirmModal, setConfirmModal] = useState<{
    type: 'user' | 'server' | 'channel' | 'purge';
    id: string;
    name: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const API_BASE_URL =
    import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');
  useEffect(() => {
    fetchWithAuth(`${API_BASE_URL}/api/admin/feedback/open-count`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setOpenFeedbackCount(data?.count ?? 0))
      .catch(() => {});
  }, [API_BASE_URL]);

  // Load all the admin data
  useEffect(() => {
    let cancelled = false;
    fetchWithAuth(`${API_BASE_URL}/api/admin/keyboard-sounds/access`)
      .then((r) => (r.ok ? r.json() : { isOwner: false }))
      .then((d) => {
        if (!cancelled) setIsPlatformOwner(Boolean(d?.isOwner));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [API_BASE_URL]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [resTel, resUsers, resServers, resChannels, resActivity, resFiles, resRegistrations] =
        await Promise.all([
          fetchWithAuth(`${API_BASE_URL}/api/admin/telemetry`),
          fetchWithAuth(`${API_BASE_URL}/api/admin/users`),
          fetchWithAuth(`${API_BASE_URL}/api/admin/servers`),
          fetchWithAuth(`${API_BASE_URL}/api/admin/channels`),
          fetchWithAuth(`${API_BASE_URL}/api/admin/activity`),
          fetchWithAuth(`${API_BASE_URL}/api/admin/files`),
          fetchWithAuth(`${API_BASE_URL}/api/admin/settings/registrations`),
        ]);
      if (resRegistrations.ok) {
        const settings: AdminRegistrationSettings = await resRegistrations.json();
        setRegistrations(settings);
        setDailyCapInput(String(settings.dailyCap));
      }
      if (resActivity.ok) {
        setActivity(await resActivity.json());
      }
      if (resFiles.ok) {
        setFilesList(await resFiles.json());
      }

      if (resTel.status === 403) {
        const data = await resTel.json().catch(() => ({}));
        setTwoFactorRequired(data.code === 'TWO_FACTOR_REQUIRED');
        return;
      }
      setTwoFactorRequired(false);
      if (resTel.ok) {
        setTelemetry(await resTel.json());
      }
      if (resUsers.ok) {
        setUsersList(await resUsers.json());
      }
      setDataVersion((v) => v + 1);
      if (resServers.ok) {
        setServersList(await resServers.json());
      }
      if (resChannels.ok) {
        setChannelsList(await resChannels.json());
      }
    } catch (err: any) {
      toast.error(
        err.message || t('adminDashboard.couldNotLoadTheData'),
        t('adminDashboard.consoleError'),
      );
    } finally {
      setIsLoading(false);
    }
  }, [API_BASE_URL, toast, t]);

  useEffect(() => {
    if (isOpen) {
      loadData();
    }
  }, [isOpen, loadData]);

  // Reports: list filtered by status + open report count
  const loadReports = useCallback(async () => {
    try {
      const [resList, resOpen] = await Promise.all([
        fetchWithAuth(`${API_BASE_URL}/api/admin/reports?status=${reportFilter}`),
        reportFilter === 'OPEN'
          ? null
          : fetchWithAuth(`${API_BASE_URL}/api/admin/reports?status=OPEN`),
      ]);
      if (resList.ok) {
        const list: AdminReportItem[] = await resList.json();
        setReportsList(list);
        if (reportFilter === 'OPEN') setOpenReportsCount(list.length);
      }
      if (resOpen?.ok) setOpenReportsCount((await resOpen.json()).length);
    } catch (err: any) {
      toast.error(
        err.message || t('adminDashboard.couldNotLoadTheReports'),
        t('adminDashboard.consoleError'),
      );
    }
  }, [API_BASE_URL, reportFilter, toast, t]);

  useEffect(() => {
    if (isOpen) loadReports();
  }, [isOpen, loadReports]);

  const handleReportAction = async (
    report: AdminReportItem,
    action: 'REMOVE' | 'RESOLVED' | 'DISMISSED' | 'OPEN',
  ) => {
    setReportActionId(report.id);
    try {
      const res =
        action === 'REMOVE'
          ? await fetchWithAuth(`${API_BASE_URL}/api/admin/reports/${report.id}/remove-content`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({}),
            })
          : await fetchWithAuth(`${API_BASE_URL}/api/admin/reports/${report.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: action }),
            });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('adminDashboard.actionFailed'));
      const labels = {
        REMOVE: t('adminDashboard.contentRemovedReportHandled'),
        RESOLVED: t('adminDashboard.reportMarkedAsHandled'),
        DISMISSED: t('adminDashboard.reportDismissed'),
        OPEN: 'Signalement rouvert.',
      };
      toast.success(labels[action], t('reportModal.moderationReport'));
      await loadReports();
    } catch (err: any) {
      toast.error(err.message || t('adminDashboard.actionFailed'), t('app.moderationError'));
    } finally {
      setReportActionId(null);
    }
  };

  // Toggle email verification
  const handleDeleteUser = async (userId: string) => {
    setIsDeleting(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/users/${userId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || t('adminDashboard.couldNotDelete'));
      }
      setUsersList((prev) => prev.filter((u) => u.id !== userId));
      setConfirmModal(null);
      toast.success(t('adminDashboard.userDeletedFromTheNetwork'), t('adminDashboard.purgeDone'));
      loadData();
    } catch (err: any) {
      toast.error(err.message || t('serverSettingsModal.error'), t('adminDashboard.error'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Delete a server
  const handleDeleteServer = async (serverId: string) => {
    setIsDeleting(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/servers/${serverId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || t('adminDashboard.couldNotDelete'));
      }
      setServersList((prev) => prev.filter((s) => s.id !== serverId));
      setConfirmModal(null);
      toast.success(
        t('adminDashboard.serverAndItsDataDestroyed'),
        t('adminDashboard.serverDeleted'),
      );
      loadData();
    } catch (err: any) {
      toast.error(err.message || t('serverSettingsModal.error'), t('adminDashboard.error'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Delete a channel
  const handleDeleteChannel = async (channelId: string) => {
    setIsDeleting(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/channels/${channelId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || t('adminDashboard.couldNotDelete'));
      }
      setChannelsList((prev) => prev.filter((c) => c.id !== channelId));
      setConfirmModal(null);
      toast.success(t('adminDashboard.channelDeleted'), t('adminDashboard.channelDeleted2'));
      loadData();
    } catch (err: any) {
      toast.error(err.message || t('serverSettingsModal.error'), t('adminDashboard.error'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Purge every message in a channel
  const handlePurgeChannel = async (channelId: string) => {
    setIsDeleting(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/channels/${channelId}/purge`, {
        method: 'POST',
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || t('adminDashboard.couldNotPurge'));
      }
      setChannelsList((prev) =>
        prev.map((c) => (c.id === channelId ? { ...c, messageCount: 0 } : c)),
      );
      setConfirmModal(null);
      toast.success(
        t('adminDashboard.allTheChannelsMessagesWere'),
        t('adminDashboard.cleanupChannelEmptied'),
      );
      loadData();
    } catch (err: any) {
      toast.error(err.message || t('serverSettingsModal.error'), t('adminDashboard.error'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Clean up expired unverified accounts (>24h)
  const handleCleanupUnverified = async () => {
    setIsCleaningUnverified(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/cleanup-unverified`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('adminDashboard.cleanupFailed'));
      }
      toast.success(data.message, t('adminDashboard.automaticPurgeKzzt'));
      loadData();
    } catch (err: any) {
      toast.error(err.message || t('serverSettingsModal.error'), t('adminDashboard.error'));
    } finally {
      setIsCleaningUnverified(false);
    }
  };

  // Hooks declared BEFORE the early return below (React hooks rule: same order on every render)
  // Overview counters refreshed every 30 s while the console is open
  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/telemetry`);
        if (res.ok) setTelemetry(await res.json());
      } catch {}
    }, 30000);
    return () => clearInterval(timer);
  }, [isOpen, API_BASE_URL]);

  const loadAuditLog = useCallback(async () => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/audit-log`);
      if (res.ok) setAuditLog(await res.json());
    } catch {}
  }, [API_BASE_URL]);

  useEffect(() => {
    if (isOpen && activeTab === 'audit') loadAuditLog();
  }, [isOpen, activeTab, loadAuditLog]);

  if (!isOpen) return null;

  const handleSuspendUser = async () => {
    if (!suspendTarget) return;
    setIsSuspending(true);
    try {
      const res = await fetchWithAuth(
        `${API_BASE_URL}/api/admin/users/${suspendTarget.userId}/suspend`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason: suspendReason.trim() || null,
            durationDays: suspendDuration,
            reportId: suspendTarget.reportId ?? null,
          }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('adminDashboard.couldNotSuspendThisAccount'));
      toast.success(
        t('adminDashboard.accountSuspendedSessionsEnded', { name: suspendTarget.name }),
        t('adminDashboard.moderationSuspension'),
      );
      setSuspendTarget(null);
      await Promise.all([loadData(), loadReports()]);
    } catch (err: any) {
      toast.error(
        err.message || t('adminDashboard.couldNotSuspendThisAccount'),
        t('app.moderationError'),
      );
    } finally {
      setIsSuspending(false);
    }
  };

  const handleUnsuspendUser = async (u: AdminUserItem) => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/users/${u.id}/unsuspend`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('adminDashboard.couldNotLiftTheSuspension'));
      toast.success(
        t('adminDashboard.suspensionLiftedFor', {
          username: u.username,
          discriminator: u.discriminator,
        }),
        t('adminDashboard.moderationSuspension'),
      );
      await loadData();
    } catch (err: any) {
      toast.error(
        err.message || t('adminDashboard.couldNotLiftTheSuspension'),
        t('app.moderationError'),
      );
    }
  };

  const handleRevealEmail = async (userId: string) => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/users/${userId}/email`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('adminDashboard.couldNotShowTheAddress'));
      setRevealedEmails((prev) => ({ ...prev, [userId]: data.email }));
    } catch (err: any) {
      toast.error(
        err.message || t('adminDashboard.couldNotShowTheAddress'),
        t('adminDashboard.consoleError'),
      );
    }
  };

  const handleDeleteFile = async (file: AdminFileItem) => {
    if (fileToDelete !== file.id) {
      setFileToDelete(file.id);
      return;
    }
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/files/${file.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('adminDashboard.couldNotDeleteTheFile'));
      setFilesList((prev) => prev.filter((f) => f.id !== file.id));
      toast.success(
        t('adminDashboard.fileDeleted', { filename: file.filename }),
        t('adminDashboard.consoleFiles'),
      );
    } catch (err: any) {
      toast.error(
        err.message || t('adminDashboard.couldNotDeleteTheFile'),
        t('adminDashboard.consoleError'),
      );
    } finally {
      setFileToDelete(null);
    }
  };

  const saveRegistrations = async (change: { mode?: RegistrationMode; dailyCap?: number }) => {
    if (isSavingRegistrations) return;
    setIsSavingRegistrations(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/settings/registrations`, {
        method: 'PUT',
        body: JSON.stringify(change),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('adminDashboard.couldNotChangeSignUps'));
      setRegistrations(data);
      setDailyCapInput(String(data.dailyCap));
    } catch (err: any) {
      toast.error(
        err.message || t('adminDashboard.couldNotChangeSignUps'),
        t('adminDashboard.consoleError'),
      );
    } finally {
      setIsSavingRegistrations(false);
    }
  };

  const dailyCapValue = Number(dailyCapInput);
  const dailyCapValid =
    Number.isInteger(dailyCapValue) && dailyCapValue >= 1 && dailyCapValue <= 100_000;

  const handleResetInviteQuota = async (u: AdminUserItem) => {
    if (resetQuotaId !== u.id) {
      setResetQuotaId(u.id);
      return;
    }
    try {
      const res = await fetchWithAuth(
        `${API_BASE_URL}/api/admin/users/${u.id}/reset-invite-quota`,
        { method: 'POST' },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('adminDashboard.couldNotResetTheLimit'));
      toast.success(
        t('adminDashboard.canBringInPeopleAgain', {
          username: u.username,
          discriminator: u.discriminator,
          limit: u.inviteQuota.limit,
        }),
        t('adminDashboard.invitationsReset'),
      );
      await loadData();
    } catch (err: any) {
      toast.error(
        err.message || t('adminDashboard.couldNotResetTheLimit'),
        t('adminDashboard.consoleError'),
      );
    } finally {
      setResetQuotaId(null);
    }
  };

  const handleResetTwoFactor = async (u: AdminUserItem) => {
    if (resetTwoFactorId !== u.id) {
      setResetTwoFactorId(u.id);
      return;
    }
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/users/${u.id}/reset-2fa`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('adminDashboard.couldNotResetTwoFactor'));
      toast.success(
        t('adminDashboard.twoFactorAuthenticationResetFor', {
          username: u.username,
          discriminator: u.discriminator,
        }),
        t('twoFactorSettings.security2fa'),
      );
      await loadData();
    } catch (err: any) {
      toast.error(
        err.message || t('adminDashboard.couldNotResetTwoFactor'),
        t('adminDashboard.consoleError'),
      );
    } finally {
      setResetTwoFactorId(null);
    }
  };

  const handlePurgeMessages = async (u: AdminUserItem) => {
    if (purgeMessagesId !== u.id) {
      setPurgeMessagesId(u.id);
      return;
    }
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/users/${u.id}/purge-messages`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('adminDashboard.couldNotEraseTheMessages'));
      toast.success(
        t('adminDashboard.erasedChannelMessageSAnd', {
          channelMessages: data.channelMessages,
          directMessages: data.directMessages,
          username: u.username,
          discriminator: u.discriminator,
        }),
        t('adminDashboard.moderationMessages'),
      );
      await loadData();
    } catch (err: any) {
      toast.error(
        err.message || t('adminDashboard.couldNotEraseTheMessages'),
        t('adminDashboard.consoleError'),
      );
    } finally {
      setPurgeMessagesId(null);
    }
  };

  // Search filtering
  const q = searchQuery.toLowerCase().trim();
  const filteredUsers = usersList.filter(
    (u) =>
      u.username.toLowerCase().includes(q) ||
      u.emailMasked.toLowerCase().includes(q) ||
      (revealedEmails[u.id] || '').toLowerCase().includes(q),
  );
  const activeUserFilter = USER_FILTERS.find((f) => f.id === userFilter) ?? USER_FILTERS[0]!;
  const visibleUsers = filteredUsers.filter(activeUserFilter.test).sort((a, b) => {
    if (userSort === 'name') return a.username.localeCompare(b.username);
    if (userSort === 'messages') return b.messageCount - a.messageCount;
    if (userSort === 'invites') return b.inviteQuota.used - a.inviteQuota.used;
    return b.createdAt.localeCompare(a.createdAt);
  });
  const selectedUser = selectedUserId
    ? (usersList.find((u) => u.id === selectedUserId) ?? null)
    : null;

  const filteredServers = serversList.filter(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      s.owner.username.toLowerCase().includes(q) ||
      s.owner.emailMasked.toLowerCase().includes(q),
  );
  const filteredChannels = channelsList.filter(
    (c) => c.name.toLowerCase().includes(q) || c.serverName.toLowerCase().includes(q),
  );
  const filteredFiles = filesList.filter(
    (f) =>
      !q ||
      (f.filename || '').toLowerCase().includes(q) ||
      (f.uploader || '').toLowerCase().includes(q) ||
      (f.location || '').toLowerCase().includes(q),
  );
  const filteredReports = reportsList.filter(
    (r) =>
      !q ||
      (r.reporter?.username || '').toLowerCase().includes(q) ||
      (r.reportedUser?.username || '').toLowerCase().includes(q) ||
      (r.contentSnapshot || '').toLowerCase().includes(q) ||
      (r.context || '').toLowerCase().includes(q),
  );

  // Quick telemetry cards
  type AdminTab = typeof activeTab;
  const icon = 'w-4 h-4 shrink-0';
  const adminNav: {
    label: string;
    tabs: { id: AdminTab; label: string; icon: React.ReactNode; count?: number; badge?: number }[];
  }[] = [
    {
      label: t('adminDashboard.monitoring'),
      tabs: [
        {
          id: 'telemetry',
          label: t('adminDashboard.overview'),
          icon: <Activity className={icon} />,
        },
        { id: 'audit', label: t('serverSettingsModal.log'), icon: <ScrollText className={icon} /> },
      ],
    },
    {
      label: t('adminDashboard.moderation'),
      tabs: [
        {
          id: 'reports',
          label: t('adminDashboard.reports'),
          icon: <Flag className={icon} />,
          badge: openReportsCount,
        },
        {
          id: 'feedback',
          label: t('adminDashboard.feedback'),
          icon: <MessageSquare className={icon} />,
          badge: openFeedbackCount,
        },
      ],
    },
    {
      label: t('adminDashboard.content'),
      tabs: [
        {
          id: 'users',
          label: t('adminDashboard.users'),
          icon: <Users className={icon} />,
          count: usersList.length,
        },
        {
          id: 'servers',
          label: t('adminDashboard.servers'),
          icon: <ServerIcon className={icon} />,
          count: serversList.length,
        },
        {
          id: 'channels',
          label: t('adminDashboard.channelsPurge'),
          icon: <Hash className={icon} />,
          count: channelsList.length,
        },
        {
          id: 'files',
          label: t('adminDashboard.files'),
          icon: <FileText className={icon} />,
          count: filesList.length,
        },
      ],
    },
    ...(isPlatformOwner
      ? [
          {
            label: t('adminDashboard.tools'),
            tabs: [
              {
                id: 'sounds' as const,
                label: t('adminDashboard.soundWorkshop'),
                icon: <Keyboard className={icon} />,
              },
            ],
          },
        ]
      : []),
  ];

  const renderKpis = (layoutClass: string) => (
    <section className={`grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3 ${layoutClass}`}>
      <div className="bg-[#151822] border border-[#262a39] p-3 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-[#717588] text-[11px] font-mono">
          <span className="truncate">{t('adminDashboard.users2')}</span>
          <Users className="w-3.5 h-3.5 shrink-0 text-[#00f59b]" />
        </div>
        <div className="mt-2 flex items-baseline gap-2 min-w-0">
          <span className="text-xl font-bold font-['Space_Grotesk'] text-white">
            {telemetry?.users.total ?? '...'}
          </span>
        </div>
        <div className="text-[10px] font-mono text-[#717588] truncate">
          <span className="text-[#00f59b]">+{telemetry?.users.new24h ?? 0}</span>{' '}
          {t('adminDashboard.in24H')}
          {telemetry?.users.new7d ?? 0} {t('adminDashboard.in7D')}
        </div>
      </div>
      <div className="bg-[#151822] border border-[#262a39] p-3 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-[#717588] text-[11px] font-mono">
          <span className="truncate">{t('adminDashboard.online')}</span>
          <Radio className="w-3.5 h-3.5 shrink-0 text-[#00f59b]" />
        </div>
        <div className="mt-2 flex items-baseline gap-2 min-w-0">
          <span className="text-xl font-bold font-['Space_Grotesk'] text-white">
            {telemetry?.users.online ?? '...'}
          </span>
        </div>
        <div className="text-[10px] font-mono text-[#717588] truncate">
          {telemetry?.system.connectedSockets ?? 0} {t('adminDashboard.liveConnectionS')}
        </div>
      </div>
      <div className="bg-[#151822] border border-[#262a39] p-3 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-[#717588] text-[11px] font-mono">
          <span className="truncate">{t('adminDashboard.servers2')}</span>
          <ServerIcon className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
        </div>
        <div className="mt-2 flex items-baseline gap-2 min-w-0">
          <span className="text-xl font-bold font-['Space_Grotesk'] text-white">
            {telemetry?.servers.total ?? '...'}
          </span>
        </div>
        <div className="text-[10px] font-mono text-[#717588] truncate">
          +{telemetry?.servers.new7d ?? 0} {t('adminDashboard.in7D2')}{' '}
          {telemetry?.channels.total ?? 0} {t('commandPalette.channels')}
        </div>
      </div>
      <div className="bg-[#151822] border border-[#262a39] p-3 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-[#717588] text-[11px] font-mono">
          <span className="truncate">{t('adminDashboard.messages')}</span>
          <Activity className="w-3.5 h-3.5 shrink-0 text-amber-400" />
        </div>
        <div className="mt-2 flex items-baseline gap-2 min-w-0">
          <span className="text-xl font-bold font-['Space_Grotesk'] text-white">
            {telemetry?.messages.total ?? '...'}
          </span>
        </div>
        <div className="text-[10px] font-mono text-[#717588] truncate">
          +{telemetry?.messages.last24h ?? 0} {t('adminDashboard.in24H2')}
        </div>
      </div>
      <div className="bg-[#151822] border border-[#262a39] p-3 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-[#717588] text-[11px] font-mono">
          <span className="truncate">{t('channelPanelHeader.privateMessages')}</span>
          <MessageSquare className="w-3.5 h-3.5 shrink-0 text-indigo-400" />
        </div>
        <div className="mt-2 flex items-baseline gap-2 min-w-0">
          <span className="text-xl font-bold font-['Space_Grotesk'] text-white">
            {telemetry?.directMessages.total ?? '...'}
          </span>
        </div>
        <div className="text-[10px] font-mono text-[#717588] truncate">
          +{telemetry?.directMessages.last24h ?? 0} {t('adminDashboard.in24H2')}
        </div>
      </div>
      <div className="bg-[#151822] border border-[#262a39] p-3 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-[#717588] text-[11px] font-mono">
          <span className="truncate">{t('adminDashboard.filesUploaded')}</span>
          <Database className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
        </div>
        <div className="mt-2 flex items-baseline gap-2 min-w-0">
          <span className="text-xl font-bold font-['Space_Grotesk'] text-white">
            {telemetry?.files.count ?? '...'}
          </span>
        </div>
        <div className="text-[10px] font-mono text-[#717588] truncate">
          {telemetry?.files.diskMB ?? 0} {t('adminDashboard.mbOnDisk')}
        </div>
      </div>
      <div className="bg-[#151822] border border-[#262a39] p-3 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between text-[#717588] text-[11px] font-mono">
          <span className="truncate">{t('adminDashboard.moderation2')}</span>
          <Flag className="w-3.5 h-3.5 shrink-0 text-amber-400" />
        </div>
        <div className="mt-2 flex items-baseline gap-2 min-w-0">
          <span className="text-xl font-bold font-['Space_Grotesk'] text-white">
            {telemetry?.reports.open ?? '...'}
          </span>
        </div>
        <div className="text-[10px] font-mono text-[#717588] truncate">
          {t('adminDashboard.toHandle')} {telemetry?.users.suspended ?? 0}{' '}
          {t('adminDashboard.suspended')}
        </div>
      </div>
    </section>
  );

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-[#0d0f15] text-[#d6d8e2] font-['Inter',sans-serif] animate-fade-smooth select-none overflow-hidden">
      {/* Header bar */}
      <header className="min-h-16 bg-[#13151f] border-b border-[#262a39] px-4 sm:px-6 py-2 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 shrink-0 border border-[#00f59b] bg-[#00f59b]/15 flex items-center justify-center text-[#00f59b] shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.3)]">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-['Space_Grotesk'] font-bold text-white text-base tracking-wider truncate">
                KZZT<span className="text-[#00f59b]">&gt;&gt;</span> CONSOLE
                <span className="hidden sm:inline"> {t('adminDashboard.system')}</span>
              </span>
              <span className="hidden sm:inline bg-[#00f59b]/10 text-[#00f59b] border border-[#00f59b]/30 px-2 py-0.5 text-[10px] font-mono uppercase tracking-widest">
                ADMIN ROOT
              </span>
            </div>
            <p className="hidden md:block text-[11px] font-mono text-[#717588]">
              {t('adminDashboard.telemetryAccessControlNetworkCleanup')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="btn-cyber-interactive flex items-center gap-2 px-3 py-1.5 border border-[#262a39] hover:border-[#00f59b] bg-[#1a1d28] hover:bg-[#202534] text-xs font-mono text-white cursor-pointer"
            title={t('adminDashboard.refreshTheData')}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#00f59b] ${isLoading ? 'animate-spin' : ''}`}
            />
            <span className="hidden sm:inline">{t('adminDashboard.refresh')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="btn-cyber-interactive flex items-center gap-2 px-4 py-1.5 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider cursor-pointer shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.3)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('adminDashboard.backToTheTerminal')}</span>
            <span className="sm:hidden">{t('app.back')}</span>
          </button>
        </div>
      </header>

      {/* Locked console: two-factor authentication required */}
      {twoFactorRequired && (
        <main className="flex-1 overflow-y-auto p-6 flex items-center justify-center">
          <div className="max-w-md w-full bg-[#141620] border border-amber-400/50 p-6 space-y-4 font-mono text-xs">
            <div className="flex items-center gap-2.5 text-amber-400 font-['Space_Grotesk'] font-bold text-base uppercase">
              <Lock className="w-5 h-5 shrink-0" />
              <span>{t('adminDashboard.twoFactorAuthenticationRequired')}</span>
            </div>
            <p className="text-[#a1a4b6] leading-relaxed">
              {t('adminDashboard.theAdminConsoleGivesAccess')}
            </p>
            <p className="text-[#717588] leading-relaxed">
              {t('adminDashboard.turnItOnInSettings')}
            </p>
            {onRequireTwoFactor && (
              <button
                type="button"
                onClick={onRequireTwoFactor}
                className="btn-cyber-interactive w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider cursor-pointer shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.3)]"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{t('adminDashboard.turnOnTwoFactorAuthentication')}</span>
              </button>
            )}
          </div>
        </main>
      )}

      {!twoFactorRequired && (
        <>
          {/* Quick telemetry strip: above the tabs on desktop; on mobile, only in the
          overview and it scrolls with the page (otherwise it took half the screen) */}
          {renderKpis('hidden md:grid bg-[#10121a] border-b border-[#202330] px-6 py-4 shrink-0')}

          {/* Navigation: grouped column on the left (scrolling row on phones), like the settings */}
          <div className="flex-1 min-h-0 flex flex-col md:flex-row">
            <aside className="md:w-56 bg-[#13151f] border-b md:border-b-0 md:border-r border-[#262a39] p-3 md:p-4 shrink-0 md:overflow-y-auto">
              <nav aria-label={t('adminDashboard.adminConsole')}>
                <ScrollRow
                  innerClassName="flex md:flex-col gap-1 pb-2 md:pb-0"
                  arrowClassName="bg-[#13151f]"
                >
                  {adminNav.map((group, gi) => (
                    <React.Fragment key={group.label}>
                      <span
                        className={`hidden md:block px-3 pb-1 font-mono text-[10px] uppercase tracking-widest text-[#555869] ${gi > 0 ? 'pt-4' : ''}`}
                      >
                        {group.label}
                      </span>
                      {group.tabs.map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          className={`whitespace-nowrap flex items-center gap-2 md:gap-3 px-3 py-2.5 md:py-2 text-xs font-mono transition shrink-0 min-w-0 cursor-pointer ${
                            activeTab === tab.id
                              ? 'bg-[#00f59b]/15 text-[#00f59b] border-b-2 md:border-b-0 md:border-l-2 border-[#00f59b] font-bold'
                              : 'text-[#85899c] hover:text-white hover:bg-[#1e2230]'
                          }`}
                        >
                          {tab.icon}
                          <span className="md:flex-1 text-left">{tab.label}</span>
                          {tab.badge ? (
                            <span className="px-1.5 py-0.5 bg-amber-400 text-black text-[10px] font-bold leading-none">
                              {tab.badge}
                            </span>
                          ) : tab.count !== undefined ? (
                            <span className="text-[10px] text-[#555869]">{tab.count}</span>
                          ) : null}
                        </button>
                      ))}
                    </React.Fragment>
                  ))}
                </ScrollRow>
              </nav>
            </aside>

            <div className="flex-1 min-w-0 min-h-0 flex flex-col">
              {activeTab !== 'telemetry' && activeTab !== 'sounds' && activeTab !== 'feedback' && (
                <div className="w-full md:w-72 md:self-end px-3 sm:px-6 pt-3 sm:pt-4">
                  <div className="relative flex items-center">
                    <Search className="w-3.5 h-3.5 absolute left-3 text-[#717588]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('adminDashboard.search')}
                      className="w-full bg-[#181a24] border border-[#2c3144] focus:border-[#00f59b] pl-9 pr-3 py-1.5 text-xs text-white placeholder-[#585b6a] outline-none font-mono"
                    />
                  </div>
                </div>
              )}

              <main className="flex-1 overflow-y-auto p-3 sm:p-6">
                {activeTab === 'sounds' && isPlatformOwner && <KeyboardSoundStudio />}
                {activeTab === 'feedback' && (
                  <FeedbackPanel onOpenCountChange={setOpenFeedbackCount} />
                )}

                {/* Tab 1: overview & global actions */}
                {activeTab === 'telemetry' && (
                  <AdminTelemetryTab
                    activity={activity}
                    dailyCapInput={dailyCapInput}
                    dailyCapValid={dailyCapValid}
                    dailyCapValue={dailyCapValue}
                    handleCleanupUnverified={handleCleanupUnverified}
                    isCleaningUnverified={isCleaningUnverified}
                    isSavingRegistrations={isSavingRegistrations}
                    registrations={registrations}
                    renderKpis={renderKpis}
                    saveRegistrations={saveRegistrations}
                    setDailyCapInput={setDailyCapInput}
                    telemetry={telemetry}
                  />
                )}

                {/* Tab 5: uploaded files */}
                {activeTab === 'files' && (
                  <AdminFilesTab
                    fileToDelete={fileToDelete}
                    filteredFiles={filteredFiles}
                    handleDeleteFile={handleDeleteFile}
                  />
                )}

                {/* Tab 2: user management */}
                {activeTab === 'users' && (
                  <AdminUsersTab
                    registrations={registrations}
                    setSelectedUserId={setSelectedUserId}
                    setUserFilter={setUserFilter}
                    setUserSort={setUserSort}
                    userFilter={userFilter}
                    userSort={userSort}
                    usersList={usersList}
                    visibleUsers={visibleUsers}
                  />
                )}

                {/* Tab 3: server management */}
                {activeTab === 'servers' && (
                  <AdminServersTab
                    filteredServers={filteredServers}
                    setConfirmModal={setConfirmModal}
                  />
                )}

                {/* Tab 4: channels & test purge */}
                {activeTab === 'channels' && (
                  <AdminChannelsTab
                    filteredChannels={filteredChannels}
                    setConfirmModal={setConfirmModal}
                  />
                )}

                {/* Tab 5: reports */}
                {activeTab === 'reports' && (
                  <AdminReportsTab
                    filteredReports={filteredReports}
                    handleReportAction={handleReportAction}
                    loadReports={loadReports}
                    openSuspendDialog={openSuspendDialog}
                    reportActionId={reportActionId}
                    reportFilter={reportFilter}
                    setReportFilter={setReportFilter}
                  />
                )}

                {/* Tab 6: admin action log */}
                {activeTab === 'audit' && (
                  <AdminAuditTab auditLog={auditLog} loadAuditLog={loadAuditLog} q={q} />
                )}
              </main>
            </div>
          </div>
        </>
      )}

      {/* Account suspension modal */}
      {suspendTarget && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/55 animate-modal-backdrop"
          onClick={() => !isSuspending && setSuspendTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md bg-[#161824] border border-amber-400/50 p-6 shadow-2xl animate-modal-content"
          >
            <div className="flex items-center gap-2.5 text-amber-400 mb-3 font-['Space_Grotesk'] font-bold text-base uppercase">
              <Ban className="w-5 h-5 shrink-0" />
              <span>
                {t('adminDashboard.suspend')} {suspendTarget.name}
              </span>
            </div>

            <p className="text-xs text-[#a1a4b6] font-mono leading-relaxed mb-4">
              {t('adminDashboard.theAccountWillNoLonger')}
            </p>

            <div className="space-y-3 mb-6 font-mono text-xs">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#717588] mb-1.5">
                  {t('adminDashboard.duration')}
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      [1, '24 H'],
                      [7, '7 JOURS'],
                      [30, '30 JOURS'],
                      [null, t('adminDashboard.indefinite')],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setSuspendDuration(value)}
                      className={`px-2 py-1.5 border transition cursor-pointer ${
                        suspendDuration === value
                          ? 'border-amber-400 text-amber-400 bg-amber-400/10 font-bold'
                          : 'border-[#2c3144] text-[#717588] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#717588] mb-1.5">
                  {t('adminDashboard.reasonShownToThePerson')}
                </label>
                <input
                  type="text"
                  maxLength={255}
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder={t('adminDashboard.eGRepeatedHarassment')}
                  className="w-full bg-[#181a24] border border-[#2c3144] focus:border-amber-400 px-3 py-2 text-white placeholder-[#585b6a] outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 font-mono text-xs">
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                disabled={isSuspending}
                className="btn-cyber-interactive px-4 py-2 border border-[#2c3144] hover:bg-[#1f2331] text-white cursor-pointer disabled:opacity-50"
              >
                {t('dmCallPanel.cancel')}
              </button>
              <button
                type="button"
                onClick={handleSuspendUser}
                disabled={isSuspending}
                className="btn-cyber-interactive px-4 py-2 bg-amber-400 hover:bg-white text-black font-bold cursor-pointer disabled:opacity-50"
              >
                {isSuspending
                  ? t('adminDashboard.suspending')
                  : t('adminDashboard.confirmTheSuspension')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Account card (below the confirmation and suspension dialogs) */}
      {selectedUser && (
        <AdminUserPanel
          user={selectedUser}
          version={dataVersion}
          isSelf={selectedUser.id === user?.id}
          revealedEmail={revealedEmails[selectedUser.id]}
          resetTwoFactorPending={resetTwoFactorId === selectedUser.id}
          resetQuotaPending={resetQuotaId === selectedUser.id}
          purgeMessagesPending={purgeMessagesId === selectedUser.id}
          onClose={() => setSelectedUserId(null)}
          onRevealEmail={() => handleRevealEmail(selectedUser.id)}
          onSuspend={() =>
            openSuspendDialog({
              userId: selectedUser.id,
              name: `${selectedUser.username}#${selectedUser.discriminator}`,
            })
          }
          onUnsuspend={() => handleUnsuspendUser(selectedUser)}
          onResetTwoFactor={() => handleResetTwoFactor(selectedUser)}
          onResetQuota={() => handleResetInviteQuota(selectedUser)}
          onPurgeMessages={() => handlePurgeMessages(selectedUser)}
          onDelete={() =>
            setConfirmModal({
              type: 'user',
              id: selectedUser.id,
              name: `${selectedUser.username}#${selectedUser.discriminator}`,
            })
          }
          onOpenUser={(id) => setSelectedUserId(id)}
        />
      )}

      {/* Destruction confirmation modal */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/55 animate-modal-backdrop"
          onClick={() => setConfirmModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md bg-[#161824] border border-rose-500/50 p-6 shadow-2xl animate-modal-content"
          >
            <div className="flex items-center gap-2.5 text-rose-400 mb-3 font-['Space_Grotesk'] font-bold text-base uppercase">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{t('adminDashboard.confirmationDestructiveAction')}</span>
            </div>

            <p className="text-xs text-[#a1a4b6] font-mono leading-relaxed mb-6">
              {t('adminDashboard.areYouSureYouWant')}{' '}
              {confirmModal.type === 'purge'
                ? t('adminDashboard.purgeAllTheMessagesOf', { name: confirmModal.name })
                : t('adminDashboard.permanentlyDelete', {
                    v1:
                      confirmModal.type === 'user'
                        ? "l'utilisateur"
                        : confirmModal.type === 'server'
                          ? t('adminDashboard.theServer')
                          : t('adminDashboard.theChannel'),
                    name: confirmModal.name,
                  })}{' '}
              {t('adminDashboard.thisHappensImmediatelyAndCannot')}
            </p>

            <div className="flex items-center justify-end gap-3 font-mono text-xs">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="btn-cyber-interactive px-4 py-2 border border-[#2c3144] hover:bg-[#1f2331] text-white cursor-pointer"
              >
                {t('dmCallPanel.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmModal.type === 'user') handleDeleteUser(confirmModal.id);
                  if (confirmModal.type === 'server') handleDeleteServer(confirmModal.id);
                  if (confirmModal.type === 'channel') handleDeleteChannel(confirmModal.id);
                  if (confirmModal.type === 'purge') handlePurgeChannel(confirmModal.id);
                }}
                disabled={isDeleting}
                className="btn-cyber-interactive px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? t('adminDashboard.deleting') : t('adminDashboard.confirmTheDeletion')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
