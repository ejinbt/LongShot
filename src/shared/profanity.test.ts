import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOffensive } from './profanity.ts';
import { ROSTER } from './roster.ts';
import { GUESTS } from './guests.ts';

test('profanity: slurs and obscene words are caught, also disguised', () => {
  for (const bad of ['Captain Nigga', 'N 1 g g a Express', 'niiigga', 'Big Faggot', 'F.U.C.K', 'Fuckboy', 'Mr Cunt', 'Hitler Jr', 'Spic', 'Rape Train', 'KKK Rider', 'n1gger'])
    assert.ok(isOffensive(bad), bad);
});

test('profanity: normal names pass (no Scunthorpe problem)', () => {
  const ok = ['Grape Escape', 'Spice Girl', 'Raccoon Express', 'Scunthorpe', 'Cockatoo', 'Moby Swift', 'Niger Delta', 'Snowflake', 'Dickens', 'Alen Joby', 'John papi', 'Doctor Doom', 'Antigua', 'Cumberland', 'Peacock', 'Shitake'];
  for (const name of ok) assert.ok(!isOffensive(name), name);
  for (const h of ROSTER) assert.ok(!isOffensive(h.name), h.name);
});

test('profanity: none of the guest horses trip it', () => {
  for (const g of GUESTS) assert.ok(!isOffensive(g.name), g.name);
});
