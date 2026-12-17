import { useRef, useState } from 'react';
import { Upload, Trash2, Check, Loader2, AlertCircle } from 'lucide-react';
import { fetchWithAuth, getMediaUrl } from '../lib/api';
import { ImageCropModal } from './ImageCropModal';
import { useTranslation } from 'react-i18next';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

interface ServerIconUploadProps {
  iconUrl: string | null;
  serverName: string;
  onChange: (url: string | null) => void;
  disabled?: boolean;
}

export function ServerIconUpload({
  iconUrl,
  serverName,
  onChange,
  disabled = false,
}: ServerIconUploadProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);

  const initials = (serverName.trim().slice(0, 2) || '??').toUpperCase();

  const handleFileSelect = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setUploadError(t('serverIconUpload.selectAValidImageFile'));
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setUploadError(t('serverIconUpload.theImageMustNotBe'));
      return;
    }

    // A cropped GIF would lose its animation: it is uploaded as is
    if (file.type !== 'image/gif') {
      setUploadError(null);
      setCropFile(file);
      return;
    }
    await upload(file);
  };

  const upload = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetchWithAuth(`${API_BASE_URL}/api/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || t('serverIconUpload.imageUploadFailed'));
      }

      const data = await res.json();
      onChange(data.url);
    } catch (err: any) {
      setUploadError(err.message || t('serverIconUpload.imageUploadFailed2'));
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div>
      <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
        {t('serverIconUpload.serverIconOptional')}
      </label>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        disabled={isUploading || disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileSelect(file);
          e.target.value = '';
        }}
      />

      {iconUrl ? (
        <div className="flex items-center gap-3.5 p-3 bg-[#161824] border border-[#2c3144]">
          {/* Square cropped preview */}
          <div className="relative w-16 h-16 aspect-square shrink-0 border border-[#00f59b]/60 bg-[#12141d] overflow-hidden shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.2)]">
            <img
              src={getMediaUrl(iconUrl)}
              alt={serverName || t('serverIconUpload.icon')}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-mono text-[#00f59b] font-bold">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{t('serverIconUpload.serverPictureSet')}</span>
            </div>

            <div className="flex items-center gap-2 mt-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading || disabled}
                className="px-2.5 py-1 text-xs font-mono border border-[#2c3144] hover:border-[#00f59b] bg-[#1f2331] text-white hover:text-[#00f59b] transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {isUploading ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Upload className="w-3 h-3" />
                )}
                <span>{t('serverIconUpload.replace')}</span>
              </button>
              <button
                type="button"
                onClick={() => onChange(null)}
                disabled={isUploading || disabled}
                className="px-2.5 py-1 text-xs font-mono border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500 hover:text-white text-rose-300 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                title={t('serverIconUpload.removeThePictureAndShow')}
              >
                <Trash2 className="w-3 h-3" />
                <span>{t('serverIconUpload.remove')}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          onClick={() => !isUploading && !disabled && fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled && !isUploading) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (disabled || isUploading) return;
            const file = e.dataTransfer.files?.[0];
            if (file) handleFileSelect(file);
          }}
          className={`group p-3 border border-dashed transition flex items-center gap-3.5 cursor-pointer ${
            isDragging
              ? 'border-[#00f59b] bg-[#00f59b]/10'
              : 'border-[#2c3144] hover:border-[#00f59b]/60 bg-[#161824] hover:bg-[#1b1e2c]'
          } ${disabled ? 'opacity-40 pointer-events-none' : ''}`}
        >
          {/* Square showing the initials when there is no picture */}
          <div className="w-16 h-16 aspect-square shrink-0 border border-[#2c3144] group-hover:border-[#00f59b]/50 bg-[#1f2331] flex flex-col items-center justify-center text-white font-['Space_Grotesk'] font-bold text-base transition">
            <span>{initials}</span>
            <span className="text-[8px] font-mono text-[#626678] tracking-wider mt-0.5">
              {t('serverIconUpload.initials')}
            </span>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-white group-hover:text-[#00f59b] transition">
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#00f59b]" />
                  <span className="text-[#00f59b]">{t('serverIconUpload.uploading')}</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 text-[#00f59b]" />
                  <span>{t('serverIconUpload.uploadAPicture')}</span>
                </>
              )}
            </div>
            <p className="text-[11px] text-[#717588] font-mono mt-1">
              {t('serverIconUpload.clickOrDropAnImage')}
            </p>
          </div>
        </div>
      )}

      {cropFile && (
        <ImageCropModal
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onConfirm={(cropped) => {
            setCropFile(null);
            void upload(cropped);
          }}
        />
      )}

      {uploadError && (
        <div className="mt-2 flex items-center gap-1.5 text-xs font-mono text-rose-400 border border-rose-500/30 bg-rose-500/10 p-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}
    </div>
  );
}
