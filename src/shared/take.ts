// src/shared/take.ts — "Post your take": a player's pre-race comment, posted AS THE PLAYER (only from an
// explicit button, after they tipped, while tips are open) as a reply to the app's pinned takes comment.
// The first line is built from the stored tip, never from the client; the player may add one line of their own.
// Pure: the server posts it, the client shows the same text as a preview.

export const TAKE_NOTE_MAX = 200;

/** The player's own line: one line, trimmed, at most TAKE_NOTE_MAX characters, no links. Empty = no note. */
export function cleanNote(raw: unknown): { note: string } | { error: string } {
  if (raw === undefined || raw === null) return { note: '' };
  if (typeof raw !== 'string') return { error: 'Invalid take.' };
  const note = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (note.length > TAKE_NOTE_MAX) return { error: `Keep your take under ${TAKE_NOTE_MAX} characters.` };
  if (/https?:|www\.|\]\(/i.test(note)) return { error: 'No links in takes.' };
  return { note };
}

export type TakeInput = {
  horseName: string;
  action?: { kind: 'carrot' | 'bell'; horseName: string };
  note?: string;
};

/** The comment text. Markdown-safe: names and the note can't open links, headings or spoilers. */
export function takeText({ horseName, action, note }: TakeInput): string {
  const act = action ? (action.kind === 'carrot' ? ` 🥕 carrot for ${md(action.horseName)}` : ` 🔔 bell on ${md(action.horseName)}`) : '';
  const lines = [`🏇 My tip: **${md(horseName)}**${act}`];
  if (note) lines.push('', `> ${md(note)}`);
  return lines.join('\n');
}

/** Escapes the characters Reddit markdown would act on. */
function md(text: string): string {
  return text.replace(/[\\`*_~^>#|[\]()!<]/g, (c) => `\\${c}`);
}
