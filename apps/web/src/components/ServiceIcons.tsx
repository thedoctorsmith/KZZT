import React, { useState } from 'react';
import { Globe } from 'lucide-react';

export const YouTubeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-label="YouTube">
    <path
      d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"
      fill="#FF0000"
    />
    <path d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z" fill="#FFFFFF" />
  </svg>
);

export const SpotifyIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-label="Spotify">
    <circle cx="12" cy="12" r="12" fill="#1DB954" />
    <path
      d="M17.9 10.87c-3.55-2.11-9.4-2.31-12.78-1.28a.9.9 0 0 1-.52-1.72c3.9-1.18 10.36-.95 14.47 1.5a.9.9 0 0 1-.95 1.5l-.22.1zm-.1 3.24a.75.75 0 0 1-1.03.25c-2.9-1.78-7.33-2.3-10.77-1.25a.75.75 0 0 1-.44-1.44c3.93-1.19 8.8-.62 12.1 1.41a.75.75 0 0 1 .25 1.03h-.11zm-1.2 3.12a.6.6 0 0 1-.83.2c-2.54-1.55-5.74-1.9-9.5-1.04a.6.6 0 1 1-.27-1.17c4.12-.94 7.66-.54 10.48 1.18a.6.6 0 0 1 .2.83h-.08z"
      fill="#FFFFFF"
    />
  </svg>
);

export const TwitchIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-label="Twitch">
    <path
      d="M11.571 4.714h1.715v5.143H11.57zm4.715 0h1.714v5.143h-1.714zM4.714 2L2 4.714v13.715h5.143V22l3.429-3.571H14.57L22 11V2H4.714zm15.429 8.143l-3.429 3.428H13.71L11.143 16v-2.429H7.286V3.714h12.857v6.429z"
      fill="#9146FF"
    />
  </svg>
);

export const TwitterIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-label="X">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

export const GitHubIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-label="GitHub">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
    />
  </svg>
);

interface ProviderLogoProps {
  provider?: string;
  url?: string;
  className?: string;
}

export const ProviderLogo: React.FC<ProviderLogoProps> = ({
  provider,
  url,
  className = 'w-4 h-4',
}) => {
  const [faviconError, setFaviconError] = useState(false);

  let hostname = '';
  if (url) {
    try {
      hostname = new URL(url).hostname;
    } catch {}
  }

  const p = (provider || '').toLowerCase();

  if (p === 'youtube' || hostname.includes('youtube.') || hostname.includes('youtu.be')) {
    return <YouTubeIcon className={className} />;
  }
  if (p === 'spotify' || hostname.includes('spotify.')) {
    return <SpotifyIcon className={className} />;
  }
  if (p === 'twitch' || hostname.includes('twitch.tv')) {
    return <TwitchIcon className={className} />;
  }
  if (p === 'twitter' || hostname.includes('twitter.com') || hostname.includes('x.com')) {
    return <TwitterIcon className={className} />;
  }
  if (p === 'github' || hostname.includes('github.com')) {
    return <GitHubIcon className={className} />;
  }

  // For generic sites, show the real favicon
  if (hostname && !faviconError) {
    return (
      <img
        src={`https://www.google.com/s2/favicons?domain=${hostname}&sz=32`}
        alt=""
        className={`${className} rounded-xs object-contain`}
        onError={() => setFaviconError(true)}
      />
    );
  }

  return <Globe className={`${className} text-gray-400`} />;
};
