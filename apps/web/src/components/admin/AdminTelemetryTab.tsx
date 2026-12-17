import type { AdminActivityType } from '@kzzt/shared';

import type { Dispatch, ReactElement, SetStateAction } from 'react';
import { INVITE_QUOTA_LIMIT, INVITE_QUOTA_WINDOW_DAYS } from '@kzzt/shared';
import type {
  AdminActivityItem,
  AdminRegistrationSettings,
  AdminTelemetry,
  RegistrationMode,
} from '@kzzt/shared';
import { Activity, Cpu, Database, Eraser, Sparkles, UserPlus } from 'lucide-react';
import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';

// How events in the "ACTIVITÉ RÉCENTE" feed are presented
const ACTIVITY_META: Record<AdminActivityType, { label: string; className: string }> = {
  USER_REGISTERED: {
    get label() {
      return i18n.t('adminTelemetryTab.signUp');
    },
    className: 'border-[#00f59b]/40 text-[#00f59b] bg-[#00f59b]/10',
  },
  ACCOUNT_DELETED: {
    get label() {
      return i18n.t('labels.adminAction.DELETE /users/:userId');
    },
    className: 'border-[#2d3447] text-[#717588]',
  },
  ACCOUNT_SUSPENDED: {
    get label() {
      return i18n.t('adminTelemetryTab.suspension');
    },
    className: 'border-rose-500/40 text-rose-400 bg-rose-500/10',
  },
  SERVER_CREATED: {
    get label() {
      return i18n.t('adminTelemetryTab.serverCreated');
    },
    className: 'border-cyan-400/40 text-cyan-400 bg-cyan-400/10',
  },
  FILE_UPLOADED: {
    get label() {
      return i18n.t('adminTelemetryTab.file');
    },
    className: 'border-indigo-400/40 text-indigo-400 bg-indigo-400/10',
  },
  REPORT_CREATED: {
    get label() {
      return i18n.t('adminTelemetryTab.report');
    },
    className: 'border-amber-400/40 text-amber-400 bg-amber-400/10',
  },
  SERVER_BAN: {
    get label() {
      return i18n.t('adminTelemetryTab.ban');
    },
    className: 'border-rose-500/40 text-rose-400 bg-rose-500/10',
  },
};

/** Admin console > Télémétrie. */
export function AdminTelemetryTab({
  activity,
  dailyCapInput,
  dailyCapValid,
  dailyCapValue,
  handleCleanupUnverified,
  isCleaningUnverified,
  isSavingRegistrations,
  registrations,
  renderKpis,
  saveRegistrations,
  setDailyCapInput,
  telemetry,
}: {
  activity: AdminActivityItem[];
  dailyCapInput: string;
  dailyCapValid: boolean;
  dailyCapValue: number;
  handleCleanupUnverified: () => Promise<void>;
  isCleaningUnverified: boolean;
  isSavingRegistrations: boolean;
  registrations: AdminRegistrationSettings | null;
  renderKpis: (layoutClass: string) => ReactElement;
  saveRegistrations: (change: {
    mode?: RegistrationMode | undefined;
    dailyCap?: number | undefined;
  }) => Promise<void>;
  setDailyCapInput: Dispatch<SetStateAction<string>>;
  telemetry: AdminTelemetry | null;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {renderKpis('md:hidden')}

      {/* Network access: registration mode and 24 h cap */}
      <div className="bg-[#141620] border border-[#262a39] p-5">
        <div className="flex items-center gap-2 mb-2">
          <UserPlus className="w-4 h-4 text-[#00f59b]" />
          <h3 className="font-['Space_Grotesk'] text-sm font-bold uppercase tracking-wider text-white">
            {t('adminTelemetryTab.networkAccessSignUps')}
          </h3>
        </div>
        <p className="text-xs text-[#848796] font-mono mb-4">
          {registrations?.mode === 'open' && t('adminTelemetryTab.anyoneCanCreateAnAccount')}
          {registrations?.mode === 'invite' &&
            t('adminTelemetryTab.aMembersLinkIsNeeded', {
              INVITE_QUOTA_LIMIT,
              INVITE_QUOTA_WINDOW_DAYS,
            })}
          {registrations?.mode === 'closed' && t('adminTelemetryTab.onlyTheMasterCodeCan')}
        </p>
        <div className="flex flex-wrap gap-1.5 font-mono text-xs mb-5">
          {(
            [
              ['open', t('adminTelemetryTab.openToEveryone')],
              ['invite', t('adminTelemetryTab.byInvitation')],
              ['closed', t('adminTelemetryTab.closed')],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => registrations?.mode !== value && saveRegistrations({ mode: value })}
              disabled={!registrations || isSavingRegistrations}
              aria-pressed={registrations?.mode === value}
              className={`px-3 py-1.5 border transition cursor-pointer disabled:opacity-50 ${
                registrations?.mode === value
                  ? 'border-[#00f59b] text-[#00f59b] bg-[#00f59b]/10 font-bold'
                  : 'border-[#2c3144] text-[#717588] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <label
          htmlFor="daily-registration-cap"
          className="block font-mono text-[10px] uppercase tracking-wider text-[#717588] mb-1.5"
        >
          {t('adminTelemetryTab.maxNewAccountsOver24')}
        </label>
        <form
          className="flex flex-wrap items-center gap-3 font-mono text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            if (dailyCapValid) saveRegistrations({ dailyCap: dailyCapValue });
          }}
        >
          <input
            id="daily-registration-cap"
            type="number"
            min={1}
            max={100000}
            value={dailyCapInput}
            onChange={(e) => setDailyCapInput(e.target.value)}
            disabled={!registrations}
            className="w-28 bg-[#181a24] border border-[#2c3144] focus:border-[#00f59b] px-3 py-2 text-white outline-none"
          />
          <button
            type="submit"
            disabled={
              !registrations ||
              isSavingRegistrations ||
              !dailyCapValid ||
              dailyCapValue === registrations.dailyCap
            }
            className="btn-cyber-interactive px-4 py-2 border border-[#2c3144] hover:bg-[#1f2331] text-white cursor-pointer disabled:opacity-50"
          >
            {t('skinSettings.save')}
          </button>
          {registrations && (
            <span className="text-[#848796]">
              {registrations.last24h} / {registrations.dailyCap}{' '}
              {t('adminTelemetryTab.inTheLast24H')}
            </span>
          )}
        </form>
      </div>

      {/* Quick cleanup tools */}
      <div className="bg-[#141620] border border-[#262a39] p-5">
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="w-4 h-4 text-[#00f59b]" />
          <h3 className="font-['Space_Grotesk'] text-sm font-bold uppercase tracking-wider text-white">
            {t('adminTelemetryTab.maintenance')}
          </h3>
        </div>
        <p className="text-xs text-[#848796] font-mono mb-4">
          {t('adminTelemetryTab.accountsNeverConfirmedAreDeleted')}
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleCleanupUnverified}
            disabled={isCleaningUnverified}
            className="btn-cyber-interactive flex items-center gap-2 px-4 py-2 bg-[#1b1f2d] hover:bg-[#252b3e] border border-[#343b52] hover:border-[#00f59b] text-white text-xs font-mono cursor-pointer"
          >
            <Eraser className="w-4 h-4 text-[#00f59b]" />
            <span>{t('adminTelemetryTab.cleanUpExpiredUnverifiedAccounts')}</span>
          </button>
        </div>
      </div>

      {/* System & telemetry details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#141620] border border-[#262a39] p-5 font-mono text-xs space-y-3">
          <div className="flex items-center gap-2 text-white font-bold border-b border-[#262a39] pb-2">
            <Database className="w-4 h-4 text-[#00f59b]" />
            <span>{t('adminTelemetryTab.infrastructureDatabase')}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#1b1e2a]">
            <span className="text-[#717588]">{t('adminTelemetryTab.postgres')}</span>
            <span
              className={`font-bold ${telemetry?.system.dbStatus === 'ok' ? 'text-[#00f59b]' : 'text-rose-400'}`}
            >
              {telemetry?.system.dbStatus === 'ok'
                ? t('adminTelemetryTab.okMs', { v1: telemetry.system.dbLatencyMs ?? '?' })
                : t('adminDashboard.error')}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#1b1e2a]">
            <span className="text-[#717588]">{t('adminTelemetryTab.redis')}</span>
            <span className="text-cyan-400 font-bold">
              {telemetry?.system.redisStatus.toUpperCase()}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#1b1e2a]">
            <span className="text-[#717588]">{t('adminTelemetryTab.totalInvitations')}</span>
            <span className="text-white">{telemetry?.invites.total ?? 0}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#1b1e2a]">
            <span className="text-[#717588]">{t('adminTelemetryTab.invitationsStillValid')}</span>
            <span className="text-[#00f59b]">{telemetry?.invites.active ?? 0}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-[#717588]">
              {t('adminTelemetryTab.accountsWaitingForVerification')}
            </span>
            <span className={telemetry?.users.unverified ? 'text-amber-400' : 'text-white'}>
              {telemetry?.users.unverified ?? 0}
            </span>
          </div>
        </div>

        <div className="bg-[#141620] border border-[#262a39] p-5 font-mono text-xs space-y-3">
          <div className="flex items-center gap-2 text-white font-bold border-b border-[#262a39] pb-2">
            <Cpu className="w-4 h-4 text-[#00f59b]" />
            <span>{t('adminTelemetryTab.apiProcessSocketIo')}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#1b1e2a]">
            <span className="text-[#717588]">{t('adminTelemetryTab.apiUptime')}</span>
            <span className="text-white font-bold">
              {telemetry
                ? telemetry.system.uptimeSeconds >= 86400
                  ? `${Math.floor(telemetry.system.uptimeSeconds / 86400)} j ${Math.floor((telemetry.system.uptimeSeconds % 86400) / 3600)} h`
                  : t('adminTelemetryTab.hMin', {
                      v1: Math.floor(telemetry.system.uptimeSeconds / 3600),
                      v2: Math.floor((telemetry.system.uptimeSeconds % 3600) / 60),
                    })
                : '...'}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#1b1e2a]">
            <span className="text-[#717588]">{t('adminTelemetryTab.ramHeapUsed')}</span>
            <span className="text-[#00f59b] font-bold">
              {telemetry?.system.memoryHeapUsedMB} MB
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#1b1e2a]">
            <span className="text-[#717588]">{t('adminTelemetryTab.totalRamRss')}</span>
            <span className="text-white font-bold">{telemetry?.system.memoryRssMB} MB</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-[#717588]">
              {t('adminTelemetryTab.connectedWebsocketClients')}
            </span>
            <span className="text-cyan-400 font-bold">{telemetry?.system.connectedSockets}</span>
          </div>
        </div>
      </div>

      {/* Recent platform activity */}
      <div className="bg-[#141620] border border-[#262a39] p-5 font-mono text-xs">
        <div className="flex items-center gap-2 text-white font-bold border-b border-[#262a39] pb-2 mb-2">
          <Activity className="w-4 h-4 text-[#00f59b]" />
          <span>{t('adminTelemetryTab.recentActivity')}</span>
          <span className="ml-auto text-[10px] font-normal text-[#717588]">
            {t('adminTelemetryTab.last60Events')}
          </span>
        </div>
        {activity.length === 0 ? (
          <p className="py-3 text-[#717588]">{t('adminTelemetryTab.noActivityYet')}</p>
        ) : (
          <ul className="divide-y divide-[#1b1e2a] max-h-96 overflow-y-auto chat-scrollbar">
            {activity.map((event, index) => {
              const meta = ACTIVITY_META[event.type];
              return (
                <li
                  key={`${event.type}-${event.at}-${index}`}
                  className="py-2 flex flex-wrap items-baseline gap-x-3 gap-y-1"
                >
                  <span className="text-[#585c6e] w-32 shrink-0">
                    {new Date(event.at).toLocaleString(i18n.language, {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 border text-[10px] uppercase shrink-0 ${meta.className}`}
                  >
                    {meta.label}
                  </span>
                  {event.actor && <span className="text-white">{event.actor}</span>}
                  {event.subject && (
                    <span className="text-[#a1a4b6] break-words min-w-0">{event.subject}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
