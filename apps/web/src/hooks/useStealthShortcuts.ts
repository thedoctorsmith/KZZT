import React, { useCallback, useEffect } from 'react';
import { useToast } from '../context/ToastContext';
import { soundEffects } from '../lib/soundEffects';
import i18n from '../i18n';

interface StealthShortcutsOptions {
  hasStealthKey: boolean | undefined;
  activeDiscussionId: string | null;
  isCurrentDiscussionJammed: boolean;
  setJammedDiscussions: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setIsStealthUnlockOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsStealthTerminalOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

/**
 * Global stealth mode keyboard shortcuts:
 * - CTRL/⌘ + SHIFT + H: stealth scrambling of the active conversation
 * - CTRL/⌘ + SHIFT + S: terminal disguise
 * Returns `toggleJam` to trigger scrambling without a keyboard (mobile button).
 */
export function useStealthShortcuts({
  hasStealthKey,
  activeDiscussionId,
  isCurrentDiscussionJammed,
  setJammedDiscussions,
  setIsStealthUnlockOpen,
  setIsStealthTerminalOpen,
}: StealthShortcutsOptions) {
  const { toast } = useToast();

  const toggleJam = useCallback(() => {
    // The stealth key is not set up yet in Account & Security
    if (!hasStealthKey) {
      toast.warning(
        i18n.t('useStealthShortcuts.scramblingProtocolNotSetUp'),
        i18n.t('useStealthShortcuts.stealthSecurity'),
      );
      return;
    }

    // No conversation selected
    if (!activeDiscussionId) {
      toast.info(
        i18n.t('useStealthShortcuts.selectAChannelOrA'),
        i18n.t('useStealthShortcuts.scramblingProtocol'),
      );
      return;
    }

    // The conversation is already scrambled: show the decryption modal
    if (isCurrentDiscussionJammed) {
      setIsStealthUnlockOpen(true);
    } else {
      // Turn scrambling on right away
      setJammedDiscussions((prev) => ({
        ...prev,
        [activeDiscussionId]: true,
      }));
      soundEffects.playAction();
    }
  }, [activeDiscussionId, isCurrentDiscussionJammed, hasStealthKey, toast]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'H' || e.key === 'h')) {
        e.preventDefault();
        toggleJam();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleJam]);

  useEffect(() => {
    const handleStealthTerminalShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'S' || e.key === 's')) {
        e.preventDefault();
        e.stopPropagation();
        setIsStealthTerminalOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleStealthTerminalShortcut, true);
    return () => window.removeEventListener('keydown', handleStealthTerminalShortcut, true);
  }, []);

  return { toggleJam };
}
