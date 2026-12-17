import React, { useState, useEffect } from 'react';
import { Play, X } from 'lucide-react';
import type { LinkPreviewMetadata } from '@kzzt/shared';
import { API_BASE_URL, fetchWithAuth, getMediaUrl } from '../lib/api';
import { openUserLink } from '../lib/linkGuard';
import { ProviderLogo } from './ServiceIcons';
import { useTranslation } from 'react-i18next';

interface LinkPreviewEmbedProps {
  url: string;
}

// Local in-memory preview cache, to avoid needless refetching
const previewCache = new Map<string, LinkPreviewMetadata | null>();
const activeRequests = new Map<string, Promise<LinkPreviewMetadata | null>>();

async function fetchLinkPreview(targetUrl: string): Promise<LinkPreviewMetadata | null> {
  if (previewCache.has(targetUrl)) {
    return previewCache.get(targetUrl) ?? null;
  }

  if (activeRequests.has(targetUrl)) {
    return activeRequests.get(targetUrl)!;
  }

  const reqPromise = (async () => {
    try {
      const res = await fetchWithAuth(
        `${API_BASE_URL}/api/link-preview?url=${encodeURIComponent(targetUrl)}`,
        {
          signal: AbortSignal.timeout(5000),
        },
      );

      if (!res.ok) {
        previewCache.set(targetUrl, null);
        return null;
      }

      const data: LinkPreviewMetadata = await res.json();
      previewCache.set(targetUrl, data);
      return data;
    } catch {
      previewCache.set(targetUrl, null);
      return null;
    } finally {
      activeRequests.delete(targetUrl);
    }
  })();

  activeRequests.set(targetUrl, reqPromise);
  return reqPromise;
}

export const LinkPreviewEmbed: React.FC<LinkPreviewEmbedProps> = ({ url }) => {
  const { t } = useTranslation();
  const [preview, setPreview] = useState<LinkPreviewMetadata | null>(
    () => previewCache.get(url) ?? null,
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isLoaded, setIsLoaded] = useState(() => previewCache.has(url));

  // Instant adjustment (no animation): useChatScroll ignores it if the reader is not at the bottom
  const triggerScrollToBottom = (smooth = false) => {
    window.dispatchEvent(new CustomEvent('chat:scroll-to-bottom', { detail: { smooth } }));
  };

  useEffect(() => {
    if (previewCache.has(url)) {
      setPreview(previewCache.get(url) ?? null);
      setIsLoaded(true);
      return;
    }

    let isMounted = true;
    fetchLinkPreview(url).then((data) => {
      if (isMounted) {
        setPreview(data);
        setIsLoaded(true);
        if (data && (data.imageUrl || data.title)) {
          setTimeout(() => triggerScrollToBottom(), 50);
        }
      }
    });

    return () => {
      isMounted = false;
    };
  }, [url]);

  if (isDismissed || !isLoaded || !preview) {
    return null;
  }

  // Do not show anything if no meaningful content was found
  if (!preview.title && !preview.imageUrl && !preview.description) {
    return null;
  }

  const isSpotify =
    preview.provider === 'spotify' || url.includes('spotify.') || preview.url.includes('spotify.');
  const isYouTube =
    preview.provider === 'youtube' || url.includes('youtube.') || url.includes('youtu.be');

  // Side border color
  let accentColor = preview.themeColor;
  if (isSpotify) {
    accentColor = '#1db954';
  } else if (!accentColor) {
    if (isYouTube) accentColor = '#ff0000';
    else if (preview.provider === 'twitch') accentColor = '#9146ff';
    else if (preview.provider === 'twitter') accentColor = '#1d9bf0';
    else if (preview.provider === 'github') accentColor = '#f0f6fc';
    else accentColor = '#38bdf8';
  }

  const titleColorClass = isSpotify
    ? 'text-[#1db954] hover:text-[#1ed760]'
    : 'text-[#00b0f4] hover:text-[#38bdf8]';

  return (
    <div
      className="relative group mt-2 max-w-[480px] w-full rounded-r-md rounded-l-xs bg-[#23272f]/90 hover:bg-[#2b2d31]/95 transition-colors border border-[#2f3542]/70 shadow-md select-text overflow-hidden"
      style={{
        borderLeftWidth: '4px',
        borderLeftColor: accentColor,
      }}
    >
      {/* Button to close / hide the preview */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsDismissed(true);
        }}
        title={t('linkPreviewEmbed.hideThePreview')}
        className="absolute top-2 right-2 p-1 text-gray-400 hover:text-white rounded hover:bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity z-10 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>

      <div className="p-3.5 sm:p-4 space-y-1.5">
        {/* Service name with its official logo */}
        <div className="flex items-center gap-1.5">
          <ProviderLogo
            provider={preview.provider}
            url={preview.url || url}
            className="w-3.5 h-3.5 shrink-0"
          />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            {preview.siteName || (isSpotify ? 'Spotify' : isYouTube ? 'YouTube' : 'Web')}
          </span>
        </div>

        {/* Author / channel */}
        {preview.author && (
          <div className="text-[13px] font-bold text-gray-200">{preview.author}</div>
        )}

        {/* Link title */}
        {preview.title && (
          <a
            href={preview.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`text-[14px] sm:text-[15px] font-bold ${titleColorClass} hover:underline block leading-snug break-words cursor-pointer`}
            data-user-link
            onClick={(e) => openUserLink(preview.url, e)}
          >
            {preview.title}
          </a>
        )}

        {/* Description (for websites / articles) */}
        {preview.description && !isYouTube && (
          <p className="text-[12px] text-gray-300 leading-relaxed line-clamp-3 pt-0.5 font-normal">
            {preview.description}
          </p>
        )}

        {/* Video player / thumbnail (YouTube) */}
        {isYouTube || preview.mediaType === 'video' ? (
          isPlaying && preview.iframeUrl ? (
            <div className="relative mt-2.5 rounded-md overflow-hidden aspect-video bg-black border border-white/10 shadow-lg">
              <iframe
                src={preview.iframeUrl}
                title={preview.title || t('linkPreviewEmbed.video')}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          ) : preview.imageUrl ? (
            <div
              onClick={() => setIsPlaying(true)}
              className="relative mt-2.5 rounded-md overflow-hidden aspect-video bg-black/60 group/video cursor-pointer border border-white/10 shadow-md"
            >
              <img
                src={getMediaUrl(preview.imageUrl)}
                alt={preview.title || t('linkPreviewEmbed.videoThumbnail')}
                className="w-full h-full object-cover transition-transform duration-200 group-hover/video:scale-[1.02]"
                loading="lazy"
                onLoad={() => triggerScrollToBottom()}
              />
              <div className="absolute inset-0 bg-black/25 group-hover/video:bg-black/10 transition-colors flex items-center justify-center">
                <div className="w-12 h-12 rounded-full bg-black/75 border border-white/20 backdrop-blur-xs flex items-center justify-center text-white shadow-xl transition-all group-hover/video:scale-110 group-hover/video:bg-[#ff0000]">
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </div>
              </div>
            </div>
          ) : null
        ) : null}

        {/* Lecteur Spotify */}
        {isSpotify && preview.iframeUrl && (
          <div className="mt-2.5 rounded-md overflow-hidden border border-[#1db954]/20 bg-black/30">
            <iframe
              src={preview.iframeUrl}
              width="100%"
              height="80"
              frameBorder="0"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
              className="border-0 block"
              onLoad={() => triggerScrollToBottom()}
            />
          </div>
        )}

        {/* Generic image for other links */}
        {!isYouTube && !isSpotify && preview.imageUrl && (
          <a
            href={preview.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block mt-2.5 rounded-md overflow-hidden max-h-[260px] bg-black/20 border border-white/10 group/img cursor-pointer"
            data-user-link
            onClick={(e) => openUserLink(preview.url, e)}
          >
            <img
              src={getMediaUrl(preview.imageUrl)}
              alt={preview.title || t('messageComposer.preview')}
              className="w-full h-auto max-h-[260px] object-cover transition-transform duration-200 group-hover/img:scale-[1.01]"
              loading="lazy"
              onLoad={() => triggerScrollToBottom()}
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = 'none';
              }}
            />
          </a>
        )}
      </div>
    </div>
  );
};
