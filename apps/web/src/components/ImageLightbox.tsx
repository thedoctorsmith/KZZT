import { X } from 'lucide-react';
import { getMediaUrl } from '../lib/api';
import type { StateSetter } from '../lib/uiTypes';
import { useTranslation } from 'react-i18next';

/** Image enlarged over the app (click or button to close). */
export function ImageLightbox({
  lightboxImage,
  setLightboxImage,
}: {
  lightboxImage: string | null;
  setLightboxImage: StateSetter<string | null>;
}) {
  const { t } = useTranslation();
  return (
    <>
      {/* Lightbox to zoom in on an image */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4 animate-in fade-in cursor-zoom-out"
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img
              src={getMediaUrl(lightboxImage)}
              alt={t('imageLightbox.enlargedPreview')}
              className="max-h-[85vh] max-w-full object-contain border border-[#00f59b]/40 shadow-2xl neon-glow-strong"
            />
            <button
              onClick={() => setLightboxImage(null)}
              className="absolute -top-10 right-0 text-[#9ea1b2] hover:text-[#00f59b] font-mono text-xs flex items-center gap-1"
            >
              <X className="w-4 h-4" /> {t('imageLightbox.closeEsc')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
