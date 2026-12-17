import { createContext } from 'react';

/** Member that can be offered in the mention menu */
export interface MentionCandidate {
  id: string;
  name: string;
  discriminator: string;
}

/** Names of the displayed server's members, to turn <@id> into @NAME */
export interface MentionDisplay {
  nameOf: (userId: string) => string | undefined;
  selfId: string | undefined;
}
export const MentionContext = createContext<MentionDisplay | null>(null);

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "@start" right before the cursor (at the start of the text or after a space), otherwise null. */
export function mentionQueryAt(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const match = /(^|\s)@([^\s@]{0,32})$/.exec(text.slice(0, caret));
  if (!match) return null;
  return { start: caret - match[2]!.length - 1, query: match[2]! };
}

/** Members whose name matches (name prefix first), at most 6. */
export function filterMentionCandidates(
  candidates: MentionCandidate[],
  query: string,
): MentionCandidate[] {
  const q = normalize(query);
  return candidates
    .map((c) => ({ c, at: normalize(c.name).indexOf(q) }))
    .filter((r) => r.at >= 0)
    .sort((a, b) => a.at - b.at || a.c.name.localeCompare(b.c.name))
    .slice(0, 6)
    .map((r) => r.c);
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Mention recognized in the text being typed: "@NAME" from start to end, member id. */
export interface MentionRange {
  start: number;
  end: number;
  id: string;
}

/**
 * Mentions in the typed text: the ones picked in the menu, then the @names typed by hand when only one
 * member has that name. Used for sending (<@id>) and for the composer's tags.
 */
export function findMentions(
  text: string,
  picked: Map<string, string>,
  candidates: MentionCandidate[],
): MentionRange[] {
  const ranges: MentionRange[] = [];
  const add = (start: number, end: number, id: string) => {
    if (!ranges.some((r) => start < r.end && r.start < end)) ranges.push({ start, end, id });
  };
  // Longest names first: "@BOB" must not cut "@BOBBY"
  for (const [name, id] of [...picked].sort((a, b) => b[0].length - a[0].length)) {
    for (const m of text.matchAll(
      new RegExp(`(^|\\s)@${escapeRegExp(name)}(?=$|[\\s.,;:!?)])`, 'g'),
    )) {
      const start = m.index + m[1]!.length;
      add(start, start + 1 + name.length, id);
    }
  }
  for (const m of text.matchAll(/(^|\s)@([^\s@<>]{1,32})(?=$|[\s.,;:!?)])/g)) {
    const same = candidates.filter((c) => normalize(c.name) === normalize(m[2]!));
    const start = m.index + m[1]!.length;
    if (same.length === 1) add(start, start + 1 + m[2]!.length, same[0]!.id);
  }
  return ranges.sort((a, b) => a.start - b.start);
}

/** Text to send: each recognized mention becomes <@id>. */
export function encodeMentions(
  text: string,
  picked: Map<string, string>,
  candidates: MentionCandidate[],
): string {
  let out = '';
  let last = 0;
  for (const r of findMentions(text, picked, candidates)) {
    out += `${text.slice(last, r.start)}<@${r.id}>`;
    last = r.end;
  }
  return out + text.slice(last);
}
