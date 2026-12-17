import React, { useState } from 'react';
import { X, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import { fetchWithAuth } from '../lib/api';
import { ServerIconUpload } from './ServerIconUpload';
import { useTranslation } from 'react-i18next';

interface CreateServerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onServerCreated: (server: any) => void;
}

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

export function CreateServerModal({ isOpen, onClose, onServerCreated }: CreateServerModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setError(null);
    setIsSubmitting(true);

    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/api/servers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || undefined,
          iconUrl: iconUrl || undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || t('createServerModal.couldNotCreateTheServer'));
      }

      onServerCreated(data);
      setName('');
      setDescription('');
      setIconUrl(null);
      onClose();
    } catch (err: any) {
      setError(err.message || t('createServerModal.couldNotCreateTheServer2'));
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
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#1a1d29] border border-[#2c3144] p-5 sm:p-8 shadow-2xl animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Neon top accent */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />

        <button
          onClick={onClose}
          className="absolute right-5 top-5 text-[#737686] hover:text-[#00f59b] transition"
          title={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00f59b] animate-pulse shadow-[0_0_8px_#00f59b]" />
            <span className="font-mono text-[10px] tracking-widest uppercase text-[#00f59b]">
              {t('createServerModal.spaceCreationCloudNetwork')}
            </span>
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase">
            {t('createServerModal.createAServer')}
          </h2>
          <p className="text-[#848796] text-xs mt-1">
            {t('createServerModal.setUpYourPrivateHub')}
          </p>
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
              {t('createServerModal.serverName')} <span className="text-[#00f59b]">*</span>
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={64}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('createServerModal.eGCyberCore01')}
              className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
            />
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
              {t('createServerModal.descriptionOptional')}
            </label>
            <textarea
              rows={2}
              maxLength={255}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('createServerModal.aShortDescriptionOfThe')}
              className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-sm text-white placeholder-[#585b6a] outline-none transition focus:ring-1 focus:ring-[#00f59b] resize-none"
            />
          </div>

          <ServerIconUpload
            iconUrl={iconUrl}
            serverName={name}
            onChange={(url) => setIconUrl(url)}
            disabled={isSubmitting}
          />

          {/* Chamfered geometric button */}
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
                  <span>{t('createServerModal.bootTheHub')}</span>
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
