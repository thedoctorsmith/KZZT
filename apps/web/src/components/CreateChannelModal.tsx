import React, { useState } from 'react';
import { X, Hash, Volume2, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import { fetchWithAuth } from '../lib/api';
import { formatChannelName } from '@kzzt/shared';
import { useTranslation } from 'react-i18next';

interface CreateChannelModalProps {
  isOpen: boolean;
  serverId: string;
  onClose: () => void;
  onChannelCreated: (channel: any) => void;
  defaultType?: 'TEXT' | 'VOICE';
}

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

export function CreateChannelModal({
  isOpen,
  serverId,
  onClose,
  onChannelCreated,
  defaultType = 'TEXT',
}: CreateChannelModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [type, setType] = useState<'TEXT' | 'VOICE'>(defaultType);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setType(defaultType);
      setName('');
      setError(null);
    }
  }, [isOpen, defaultType]);

  if (!isOpen) return null;

  const handleTypeChange = (newType: 'TEXT' | 'VOICE') => {
    setType(newType);
    if (newType === 'TEXT') {
      setName((prev) => formatChannelName(prev));
    }
  };

  const handleNameChange = (val: string) => {
    if (type === 'TEXT') {
      setName(formatChannelName(val));
    } else {
      setName(val);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    const formattedName = type === 'TEXT' ? formatChannelName(trimmed).replace(/-+$/, '') : trimmed;

    if (!formattedName) return;

    setError(null);
    setIsSubmitting(true);

    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/api/servers/${serverId}/channels`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: formattedName, type }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || t('createChannelModal.couldNotCreateTheChannel'));
      }

      onChannelCreated(data);
      setName('');
      onClose();
    } catch (err: any) {
      setError(err.message || t('createChannelModal.couldNotCreateTheChannel2'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[90vh] overflow-y-auto bg-[#1a1d29] border border-[#2c3144] p-5 sm:p-7 shadow-2xl animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />

        <button
          onClick={onClose}
          className="absolute right-5 top-5 text-[#737686] hover:text-[#00f59b] transition"
          title={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-5">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00f59b] shadow-[0_0_8px_#00f59b]" />
            <span className="font-mono text-[10px] tracking-widest uppercase text-[#00f59b]">
              {t('createChannelModal.setupChannel')}
            </span>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase">
            {t('createChannelModal.createAChannel')}
          </h2>
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-2">
              {t('createChannelModal.channelType')}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleTypeChange('TEXT')}
                className={`p-3 border flex flex-col items-center gap-1.5 transition text-xs font-mono uppercase cursor-pointer ${
                  type === 'TEXT'
                    ? 'border-[#00f59b] bg-[#00f59b]/10 text-white shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.15)]'
                    : 'border-[#2c3144] bg-[#202434] text-[#737686] hover:border-[#383b4e]'
                }`}
              >
                <Hash className="w-5 h-5 text-[#00f59b]" />
                <span className="font-bold">{t('createChannelModal.text')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleTypeChange('VOICE')}
                className={`p-3 border flex flex-col items-center gap-1.5 transition text-xs font-mono uppercase cursor-pointer ${
                  type === 'VOICE'
                    ? 'border-[#00f59b] bg-[#00f59b]/10 text-white shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.15)]'
                    : 'border-[#2c3144] bg-[#202434] text-[#737686] hover:border-[#383b4e]'
                }`}
              >
                <Volume2 className="w-5 h-5 text-[#00f59b]" />
                <span className="font-bold">{t('shortcuts.groups.voice')}</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
              {t('createChannelModal.channelName')} <span className="text-[#00f59b]">*</span>
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-[#585b6a] font-mono text-sm flex items-center justify-center pointer-events-none">
                {type === 'TEXT' ? '#' : <Volume2 className="w-4 h-4" />}
              </span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={64}
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder={
                  type === 'TEXT' ? 'annonces-officielles' : t('createChannelModal.generalVoice')
                }
                className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] pl-8 pr-3.5 py-2.5 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className="w-full clip-chamfer group relative flex items-center justify-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-sm tracking-wider uppercase py-3 transition-all duration-200 cursor-pointer disabled:opacity-40 disabled:pointer-events-none neon-glow"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>{t('createChannelModal.addTheChannel')}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
