import './i18n';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { MusicPlayerHost } from './components/music/MusicPlayerHost';
import { NativeTitleTooltips } from './components/NativeTitleTooltips';
import './index.css';
import { keyboardSound } from './lib/keyboardSound';
import { startDesktopAudioKeepAlive } from './lib/desktopAudioKeepAlive';
import { captureQrLinkFromUrl } from './lib/qrLogin';

// QR sign-in link (/app/qr#…): read it before the app cleans up the URL
captureQrLinkFromUrl();

// Set up the keyboard typing sound manager
keyboardSound.initListener();
startDesktopAudioKeepAlive();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <MusicPlayerHost />
    <NativeTitleTooltips />
  </React.StrictMode>,
);
