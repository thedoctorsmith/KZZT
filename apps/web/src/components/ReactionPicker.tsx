import { EmojiGifPicker } from './EmojiGifPicker';
import { useTranslation } from 'react-i18next';

interface ReactionPickerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectEmoji: (emoji: string) => void;
  recentEmojis?: string[];
  anchorRect?: { top: number; right: number; bottom: number; left: number } | null;
}

export function ReactionPicker({
  isOpen,
  onClose,
  onSelectEmoji,
  anchorRect,
}: ReactionPickerProps) {
  const { t } = useTranslation();
  return (
    <EmojiGifPicker
      isOpen={isOpen}
      onClose={onClose}
      onSelectEmoji={onSelectEmoji}
      hideGifs={true}
      anchorRect={anchorRect}
      title={t('reactionPicker.reactEmojis')}
    />
  );
}
