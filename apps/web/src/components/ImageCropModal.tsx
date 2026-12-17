import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const VIEW = 256; // side of the displayed frame (px)
const OUT = 512; // side of the uploaded image (px)
const MAX_ZOOM = 4;

interface Props {
  file: File;
  /** Round frame (avatar): the image stays square, only the preview is rounded */
  round?: boolean;
  onCancel: () => void;
  onConfirm: (file: File) => void;
}

/** Square crop of an image before upload: drag to position, slider to zoom. */
export function ImageCropModal({ file, round = false, onCancel, onConfirm }: Props) {
  const { t } = useTranslation();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  // The parent often passes a function recreated on every render: do not reload the image because of it
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const s = VIEW / Math.min(image.naturalWidth, image.naturalHeight);
      setPos({ x: (VIEW - image.naturalWidth * s) / 2, y: (VIEW - image.naturalHeight * s) / 2 });
      setImg(image);
    };
    image.onerror = () => cancelRef.current();
    image.src = url;
    return () => {
      image.onload = image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      cancelRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const scaleFor = (z: number) =>
    img ? (VIEW / Math.min(img.naturalWidth, img.naturalHeight)) * z : 1;
  // The image must always cover the whole frame
  const clamp = (x: number, y: number, s: number) => ({
    x: Math.min(0, Math.max(VIEW - (img?.naturalWidth ?? 0) * s, x)),
    y: Math.min(0, Math.max(VIEW - (img?.naturalHeight ?? 0) * s, y)),
  });

  const scale = scaleFor(zoom);

  const changeZoom = (z: number) => {
    // Centered zoom: the point in the middle of the frame stays in the middle
    const cx = (VIEW / 2 - pos.x) / scale;
    const cy = (VIEW / 2 - pos.y) / scale;
    const s = scaleFor(z);
    setZoom(z);
    setPos(clamp(VIEW / 2 - cx * s, VIEW / 2 - cy * s, s));
  };

  const confirm = () => {
    if (!img) return;
    setSaving(true);
    const canvas = document.createElement('canvas');
    canvas.width = OUT;
    canvas.height = OUT;
    canvas
      .getContext('2d')!
      .drawImage(img, -pos.x / scale, -pos.y / scale, VIEW / scale, VIEW / scale, 0, 0, OUT, OUT);
    // WebKit cannot encode WebP: it falls back to PNG (actual type read from the blob)
    canvas.toBlob(
      (blob) => {
        if (!blob) return onCancel();
        const ext = blob.type === 'image/webp' ? 'webp' : 'png';
        onConfirm(
          new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.${ext}`, { type: blob.type }),
        );
      },
      'image/webp',
      0.9,
    );
  };

  // Portal: an animated parent (transform) would offset a "fixed" window
  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-modal-backdrop"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-labelledby="image-crop-title"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm bg-[#111622] border border-[#00f59b]/50 shadow-[0_0_40px_rgba(var(--theme-color-rgb,0,245,155),0.2)] p-6 clip-chamfer animate-modal-content"
      >
        <h2
          id="image-crop-title"
          className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase mb-4"
        >
          {t('imageCropModal.cropTheImage')}
        </h2>

        <div
          className={`relative mx-auto overflow-hidden bg-[#12141d] border border-[#2c3144] touch-none select-none cursor-grab active:cursor-grabbing ${round ? 'rounded-full' : ''}`}
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) setPos(clamp(d.x + e.clientX - d.px, d.y + e.clientY - d.py, scale));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {img ? (
            <img
              src={img.src}
              alt=""
              draggable={false}
              className="absolute max-w-none pointer-events-none"
              style={{
                left: pos.x,
                top: pos.y,
                width: img.naturalWidth * scale,
                height: img.naturalHeight * scale,
              }}
            />
          ) : (
            <Loader2 className="absolute inset-0 m-auto w-6 h-6 animate-spin text-[#00f59b]" />
          )}
        </div>

        <label className="block mt-4">
          <span className="sr-only">{t('imageCropModal.zoom')}</span>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            disabled={!img}
            onChange={(e) => changeZoom(Number(e.target.value))}
            className="w-full accent-[#00f59b] bg-[#222738] h-1.5 cursor-pointer"
          />
        </label>

        <div className="mt-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white transition cursor-pointer"
          >
            {t('imageCropModal.cancel')}
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={!img || saving}
            className="px-4 py-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider transition cursor-pointer disabled:opacity-50 clip-chamfer-sm"
          >
            {t('imageCropModal.confirm')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
