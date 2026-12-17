import React, { useContext, useMemo } from 'react';
import { MENTION_TOKEN_REGEX, mentionsToText } from '@kzzt/shared';
import { EditedMark } from './MessageEditForm';
import { MentionContext, type MentionDisplay } from '../lib/mentions';
import { CyberCodeBlock } from './CyberCodeBlock';
import { JammedText } from './JammedText';
import { LinkPreviewEmbed } from './LinkPreviewEmbed';
import { openUserLink } from '../lib/linkGuard';

// Regular expression matching Unicode emojis (plain, modifiers, ZWJ, flags)
// One complete emoji: a flag (two regional letters), an emoji followed by its modifiers (variant, skin tone,
// ZWJ sequences, region flags), or a keycap (1️⃣ #️⃣ *️⃣). A single capturing group: split()
// returns each emoji of a run, without splitting a flag into two letters or dropping a keycap.
const EMOJI_REGEX =
  /((?:\p{Regional_Indicator}{2}|[\p{Extended_Pictographic}\p{Regional_Indicator}])(?:\uFE0F|\u20E3|[\u{E0020}-\u{E007F}]|\u200D[\p{Extended_Pictographic}\p{Regional_Indicator}]\uFE0F?|[\u{1F3FB}-\u{1F3FF}])*|[\d#*]\uFE0F?\u20E3)/gu;
const CODE_BLOCK_REGEX = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
const INLINE_CODE_REGEX = /`([^`\n]+)`/g;
const URL_SPLIT_REGEX = /(https?:\/\/[^\s<>"'`]+)/gi;

interface FormattedMessageTextProps {
  content: string;
  isJammed?: boolean;
  /** Edit date: shows "(modifié)" at the end of the text */
  editedAt?: string | null;
}

/**
 * Cleans a raw URL by stripping sentence-ending punctuation
 * (periods, commas, unmatched parentheses, etc.)
 */
function cleanUrl(raw: string): { url: string; trailing: string } {
  let url = raw;
  let trailing = '';
  while (url.length > 0 && /[.,;:!?)]$/.test(url)) {
    if (url.endsWith(')')) {
      const openCount = (url.match(/\(/g) || []).length;
      const closeCount = (url.match(/\)/g) || []).length;
      if (closeCount <= openCount) {
        break;
      }
    }
    trailing = url.slice(-1) + trailing;
    url = url.slice(0, -1);
  }
  return { url, trailing };
}

/**
 * Strict link protocol check (http and https only)
 */
function isSafeUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Turns the URLs in a plain text string into safe, clickable HTML links
 */
function renderTextWithLinks(text: string) {
  if (!text.includes('http://') && !text.includes('https://')) {
    return text;
  }

  const parts = text.split(URL_SPLIT_REGEX);
  return parts.map((part, i) => {
    if (i % 2 === 1) {
      const { url, trailing } = cleanUrl(part);
      if (isSafeUrl(url)) {
        const isSpotify = url.includes('spotify.');
        const isYouTube = url.includes('youtube.') || url.includes('youtu.be');
        const colorClass = isSpotify
          ? 'text-[#1db954] hover:text-[#1ed760]'
          : isYouTube
            ? 'text-[#00b0f4] hover:text-[#ff0000]'
            : 'text-[#00b0f4] hover:text-[#38bdf8]';

        return (
          <React.Fragment key={i}>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              data-user-link
              className={`${colorClass} hover:underline break-all inline cursor-pointer font-medium select-text`}
              onClick={(e) => openUserLink(url, e)}
            >
              {url}
            </a>
            {trailing}
          </React.Fragment>
        );
      }
      return part;
    }
    return part;
  });
}

/** <@id> mentions shown as an @NAME tag (more prominent when it is you). */
function renderTextWithMentions(text: string, mentions: MentionDisplay | null) {
  if (!text.includes('<@')) return renderTextWithLinks(text);
  return text.split(MENTION_TOKEN_REGEX).map((part, idx) => {
    if (idx % 2 === 0)
      return <React.Fragment key={idx}>{renderTextWithLinks(part)}</React.Fragment>;
    const isSelf = part === mentions?.selfId;
    return (
      <span
        key={idx}
        className={`px-1 rounded-xs font-semibold ${isSelf ? 'bg-[#00f59b]/30 text-white' : 'bg-[#00f59b]/15 text-[#00f59b]'}`}
      >
        @{mentions?.nameOf(part) ?? 'inconnu'}
      </span>
    );
  });
}

function renderTextWithEmojisAndInlineCode(text: string, mentions: MentionDisplay | null = null) {
  // Split on inline code `...`
  const inlineParts = text.split(INLINE_CODE_REGEX);

  return inlineParts.map((part, idx) => {
    // Odd indexes are the content captured between backticks
    if (idx % 2 === 1) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded-xs bg-[#171c28] text-[#00ffff] border border-[#2f3b54] font-mono text-[12px] font-semibold selection:bg-[#2f3b54]"
        >
          {part}
        </code>
      );
    }

    // Even indexes: regular text with emojis and clickable links
    const emojiParts = part.split(EMOJI_REGEX).filter(Boolean);
    return (
      <React.Fragment key={idx}>
        {emojiParts.map((subPart, subIdx) => {
          const isEmoji = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3]/u.test(subPart);
          if (isEmoji) {
            return (
              <span
                key={subIdx}
                className="text-[19px] leading-none inline-block align-[-2px] mx-[0.5px]"
              >
                {subPart}
              </span>
            );
          }
          return (
            <React.Fragment key={subIdx}>
              {renderTextWithMentions(subPart, mentions)}
            </React.Fragment>
          );
        })}
      </React.Fragment>
    );
  });
}

export function FormattedMessageText({
  content,
  isJammed = false,
  editedAt,
}: FormattedMessageTextProps) {
  const mentions = useContext(MentionContext);

  // Extract URLs outside code blocks to build the preview cards
  const extractedUrls = useMemo(() => {
    if (isJammed || !content) return [];
    // Strip markdown code blocks ```...```
    const withoutCodeBlocks = content.replace(CODE_BLOCK_REGEX, '');
    // Strip inline backticks `...`
    const withoutInlineCode = withoutCodeBlocks.replace(INLINE_CODE_REGEX, '');

    const urls: string[] = [];
    const matches = withoutInlineCode.match(/https?:\/\/[^\s<>"'`]+/gi) || [];
    for (const raw of matches) {
      const { url } = cleanUrl(raw);
      if (isSafeUrl(url) && !urls.includes(url)) {
        urls.push(url);
      }
    }
    // At most 3 previews per message so the screen does not fill up
    return urls.slice(0, 3);
  }, [content, isJammed]);

  if (!content) return null;

  if (isJammed) {
    const plain = mentions ? mentionsToText(content, mentions.nameOf) : content;
    return <JammedText text={plain} className="text-[11px] sm:text-xs" glow={false} />;
  }

  const trimmed = content.trim();

  // The message is a SINGLE emoji only: shown large (jumbo emoji)
  if (!content.includes('```') && typeof Intl !== 'undefined' && (Intl as any).Segmenter) {
    try {
      const segmenter = new (Intl as any).Segmenter('en', { granularity: 'grapheme' });
      const segments = [...segmenter.segment(trimmed)];
      const first = segments[0];
      if (
        segments.length === 1 &&
        first &&
        /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(first.segment)
      ) {
        return (
          <div>
            <div className="text-[44px] sm:text-[48px] leading-tight my-1 select-text inline-block">
              {first.segment}
            </div>
            {editedAt && <EditedMark at={editedAt} />}
          </div>
        );
      }
    } catch {}
  }

  // Markdown code blocks ```lang ... ```
  if (content.includes('```')) {
    const blocks: Array<{ type: 'text' | 'code'; text: string; language?: string }> = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    CODE_BLOCK_REGEX.lastIndex = 0;
    while ((match = CODE_BLOCK_REGEX.exec(content)) !== null) {
      if (match.index > lastIndex) {
        blocks.push({
          type: 'text',
          text: content.slice(lastIndex, match.index),
        });
      }

      blocks.push({
        type: 'code',
        language: match[1]?.trim() || undefined,
        // The line break before the closing ``` is not a line of code
        text: (match[2] || '').replace(/\n$/, ''),
      });

      lastIndex = CODE_BLOCK_REGEX.lastIndex;
    }

    if (lastIndex < content.length) {
      blocks.push({
        type: 'text',
        text: content.slice(lastIndex),
      });
    }

    return (
      <div className="space-y-1">
        {blocks.map((block, idx) => {
          if (block.type === 'code') {
            return <CyberCodeBlock key={idx} code={block.text} language={block.language} />;
          }
          if (!block.text.trim()) return null;
          return (
            <p
              key={idx}
              className="text-sm text-[#cfd2de] leading-relaxed select-text font-normal break-words whitespace-pre-wrap"
            >
              {renderTextWithEmojisAndInlineCode(block.text, mentions)}
            </p>
          );
        })}
        {editedAt && <EditedMark at={editedAt} />}

        {extractedUrls.length > 0 && (
          <div className="pt-1 space-y-2">
            {extractedUrls.map((url) => (
              <LinkPreviewEmbed key={url} url={url} />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Plain text (with inline code, emojis and link previews)
  return (
    <div className="space-y-1">
      <p className="text-sm text-[#cfd2de] leading-relaxed select-text font-normal break-words whitespace-pre-wrap">
        {renderTextWithEmojisAndInlineCode(content, mentions)}
        {editedAt && <EditedMark at={editedAt} />}
      </p>

      {extractedUrls.length > 0 && (
        <div className="pt-1 space-y-2">
          {extractedUrls.map((url) => (
            <LinkPreviewEmbed key={url} url={url} />
          ))}
        </div>
      )}
    </div>
  );
}
