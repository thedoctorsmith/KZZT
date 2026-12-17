import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import {
  Check,
  AlertCircle,
  Info,
  AlertTriangle,
  X,
  Download,
  Loader2,
  type LucideIcon,
} from 'lucide-react';
import i18n from '../i18n';

export type ToastType = 'success' | 'error' | 'info' | 'warning' | 'update';

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
  loading?: boolean;
  loadingText?: string;
}

export interface ToastOptions {
  autoClose?: boolean;
  duration?: number;
  action?: ToastAction;
  onClose?: () => void;
  /** "update" toast: icon instead of the download one (dot and button) */
  icon?: LucideIcon;
}

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  title?: string;
  autoClose?: boolean;
  action?: ToastAction;
  onClose?: () => void;
  icon?: LucideIcon;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType, title?: string, options?: ToastOptions) => string;
  removeToast: (id: string) => void;
  toast: {
    success: (message: string, title?: string) => string;
    error: (message: string, title?: string) => string;
    info: (message: string, title?: string) => string;
    warning: (message: string, title?: string) => string;
    update: (message: string, title?: string, options?: ToastOptions) => string;
  };
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

function ToastActionButton({
  action,
  icon: Icon = Download,
}: {
  action: NonNullable<ToastItem['action']>;
  icon?: LucideIcon;
}) {
  const [isBusy, setIsBusy] = useState(false);

  const handleClick = async () => {
    setIsBusy(true);
    try {
      await action.onClick();
    } catch {
      setIsBusy(false);
    }
  };

  const isLoading = action.loading || isBusy;

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isLoading}
      className="px-3.5 py-1.5 bg-[#00f59b] hover:bg-[#00d688] text-black font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.5)] active:scale-95 disabled:opacity-75 disabled:cursor-not-allowed"
    >
      {isLoading ? (
        <>
          <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
          <span>{action.loadingText || i18n.t('toastContext.installing')}</span>
        </>
      ) : (
        <>
          <Icon className="w-3.5 h-3.5 text-black" />
          <span>{action.label || i18n.t('updateContext.update')}</span>
        </>
      )}
    </button>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = 'info', title?: string, options?: ToastOptions): string => {
      const id = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      // "update" toasts never disappear on their own (the close button must be clicked)
      const autoClose = options?.autoClose !== undefined ? options.autoClose : type !== 'update';

      const newToast: ToastItem = {
        id,
        type,
        message,
        title,
        autoClose,
        action: options?.action,
        onClose: options?.onClose,
        icon: options?.icon,
      };

      setToasts((prev) => [...prev.slice(-3), newToast]); // Keep at most 4 toasts at once

      if (autoClose) {
        setTimeout(() => {
          removeToast(id);
        }, options?.duration || 3800);
      }

      return id;
    },
    [removeToast],
  );

  const toast = useMemo(
    () => ({
      success: (msg: string, title?: string) => showToast(msg, 'success', title),
      error: (msg: string, title?: string) => showToast(msg, 'error', title),
      info: (msg: string, title?: string) => showToast(msg, 'info', title),
      warning: (msg: string, title?: string) => showToast(msg, 'warning', title),
      update: (msg: string, title?: string, options?: ToastOptions) =>
        showToast(msg, 'update', title || 'MISE À JOUR // SYSTÈME', {
          autoClose: false,
          ...options,
        }),
    }),
    [showToast],
  );

  const contextValue = useMemo(
    () => ({ showToast, removeToast, toast }),
    [showToast, removeToast, toast],
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}

      {/* Floating toast container (bottom of the screen; at the top on phones so it does not hide the composer) */}
      <div className="fixed top-[calc(4rem+env(safe-area-inset-top,0px))] sm:top-auto sm:bottom-6 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 pointer-events-none px-4 w-full max-w-xl">
        {toasts.map((t) => {
          const isUpdate = t.type === 'update';
          const isSuccess = t.type === 'success';
          const isError = t.type === 'error';
          const isWarning = t.type === 'warning';
          const isInfo = t.type === 'info';

          if (isUpdate) {
            const Icon = t.icon ?? Download;
            return (
              <div
                key={t.id}
                className="pointer-events-auto border-2 border-[#00f59b] bg-[#0c0e17]/98 backdrop-blur-xl px-4 py-3 sm:px-5 sm:py-3.5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 w-full shadow-[0_0_35px_rgba(var(--theme-color-rgb,0,245,155),0.35)] animate-in fade-in duration-200 relative overflow-hidden clip-chamfer-sm ring-1 ring-[#00f59b]/50"
              >
                {/* Decorative glow */}
                <div className="absolute top-0 right-0 w-32 h-32 bg-[#00f59b]/10 blur-2xl pointer-events-none" />

                {/* Left: icon + message */}
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 aspect-square flex items-center justify-center bg-[#00f59b] text-black shadow-[0_0_15px_#00f59b]">
                    <Icon className="w-4 h-4 sm:w-5 sm:h-5 text-black" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#00f59b] animate-pulse" />
                      <span className="font-mono text-[9px] sm:text-[10px] font-bold tracking-widest uppercase text-[#00f59b]">
                        {t.title || i18n.t('updateContext.updateSystem')}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] sm:text-xs text-white/90 mt-0.5 leading-snug">
                      {t.message}
                    </p>
                  </div>
                </div>

                {/* Right: action button + close button */}
                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0 mt-1 sm:mt-0">
                  {t.action && <ToastActionButton action={t.action} icon={t.icon} />}

                  <button
                    type="button"
                    onClick={() => {
                      t.onClose?.();
                      removeToast(t.id);
                    }}
                    className="w-8 h-8 flex items-center justify-center text-[#8e92a4] hover:text-white hover:bg-[#1a1d29] transition cursor-pointer border border-[#2a2e42]"
                    title={
                      t.icon
                        ? i18n.t('common.close')
                        : i18n.t('toastContext.closeTheUpdateStaysAvailable')
                    }
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          }

          const borderColor = isSuccess
            ? 'border-[#00f59b]/60 shadow-[0_0_24px_rgba(var(--theme-color-rgb,0,245,155),0.25)]'
            : isError
              ? 'border-rose-500/60 shadow-[0_0_24px_rgba(244,63,94,0.3)]'
              : isWarning
                ? 'border-amber-400/60 shadow-[0_0_24px_rgba(251,191,36,0.25)]'
                : 'border-cyan-400/60 shadow-[0_0_24px_rgba(34,211,238,0.25)]';

          const tagColor = isSuccess
            ? 'text-[#00f59b]'
            : isError
              ? 'text-rose-400'
              : isWarning
                ? 'text-amber-400'
                : 'text-cyan-400';

          return (
            <div
              key={t.id}
              className={`pointer-events-auto clip-chamfer-sm border ${borderColor} bg-[#141622]/95 backdrop-blur-md px-4 py-3 text-white flex items-center gap-3.5 w-full shadow-2xl animate-toast transition-all`}
            >
              {/* Status icon */}
              <div
                className={`w-7 h-7 shrink-0 aspect-square flex items-center justify-center border ${
                  isSuccess
                    ? 'border-[#00f59b]/40 bg-[#00f59b]/10 text-[#00f59b]'
                    : isError
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                      : isWarning
                        ? 'border-amber-400/40 bg-amber-400/10 text-amber-400'
                        : 'border-cyan-400/40 bg-cyan-400/10 text-cyan-400'
                }`}
              >
                {isSuccess && <Check className="w-4 h-4" />}
                {isError && <AlertCircle className="w-4 h-4" />}
                {isWarning && <AlertTriangle className="w-4 h-4" />}
                {isInfo && <Info className="w-4 h-4" />}
              </div>

              {/* Contenu textuel */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-mono text-[9px] font-bold tracking-widest uppercase ${tagColor}`}
                  >
                    {t.title ||
                      (isSuccess
                        ? i18n.t('toastContext.successSystem')
                        : isError
                          ? i18n.t('toastContext.errorSystem')
                          : i18n.t('toastContext.infoSystem'))}
                  </span>
                </div>
                <p className="font-mono text-[11px] sm:text-xs text-[#d6d8e2] mt-0.5 break-words leading-relaxed">
                  {t.message}
                </p>
              </div>

              {/* Bouton fermeture rapide */}
              <button
                type="button"
                onClick={() => {
                  t.onClose?.();
                  removeToast(t.id);
                }}
                className="text-[#686c7f] hover:text-white p-1 transition cursor-pointer shrink-0"
                title={i18n.t('toastContext.closeTheNotification')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast doit être utilisé à l'intérieur d'un ToastProvider");
  }
  return context;
}
