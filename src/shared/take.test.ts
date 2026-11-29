import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAKE_NOTE_MAX, cleanNote, takeText } from './take.ts';

test('take: the tip line comes from the tip, the note is one clean line', () => {
  assert.equal(takeText({ horseName: 'Sir Biscuit' }), '🏇 My tip: **Sir Biscuit**');
  assert.equal(
    takeText({ horseName: 'Sir Biscuit', action: { kind: 'carrot', horseName: 'Sir Biscuit' }, note: 'Mud day, easy money' }),
    '🏇 My tip: **Sir Biscuit** 🥕 carrot for Sir Biscuit\n\n> Mud day, easy money',
  );
  assert.match(takeText({ horseName: 'Duke Thunder', action: { kind: 'bell', horseName: 'Bella Rose' } }), /🔔 bell on Bella Rose$/);
});

test('take: notes are trimmed, limited, and cannot inject markdown or links', () => {
  assert.deepEqual(cleanNote('  mud   day  '), { note: 'mud day' });
  assert.deepEqual(cleanNote(undefined), { note: '' });
  assert.deepEqual(cleanNote('line one\nline two'), { note: 'line one line two' });
  assert.ok('error' in cleanNote('a'.repeat(TAKE_NOTE_MAX + 1)));
  for (const bad of ['see https://x.io', 'www.site.com', '[click](x)']) assert.ok('error' in cleanNote(bad), bad);
  assert.ok('error' in cleanNote(42));
  // Spoilers, headings and bold can't break out of the quote.
  const text = takeText({ horseName: 'X', note: '>!spoiler!< # big **bold**' });
  assert.ok(!text.includes('>!s') && text.includes(String.raw`\*\*bold\*\*`) && text.includes(String.raw`\#`), text);
});
