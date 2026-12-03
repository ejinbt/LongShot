// src/shared/profanity.ts — Blocks slurs and obscene words in horse names (Mod Studio names, Stable Shop name
// claims, and any bad name already stored). Catches spacing, punctuation, repeats and look-alike characters
// ("N 1 g g a", "f.u.c.k", "niiigga"). Kept short and specific so normal names never trip it.

/** Blocked anywhere inside the name, even split by spaces or punctuation ("f.u.c.k", "N 1 g g a"). */
const ANYWHERE = ['nigg', 'nigr', 'niglet', 'fagg', 'faggot', 'fuck', 'motherf', 'kkk'];
/** The same, checked after repeated letters are squeezed ("niiigga" -> "niga"). Only forms that stay distinctive. */
const ANYWHERE_SQUEEZED = ['niga', 'fagot', 'fuck'];
/** Blocked as a whole word only (they hide inside normal words: "grape", "spice", "raccoon", "Scunthorpe"). */
const WORDS = new Set([
  'nig', 'niga', 'cunt', 'cunts', 'fag', 'fags', 'spic', 'spics', 'chink', 'chinks', 'kike', 'kikes', 'coon', 'coons', 'gook', 'gooks',
  'wetback', 'beaner', 'tranny', 'trannies', 'retard', 'retards', 'retarded', 'rape', 'raped', 'rapist', 'nazi',
  'nazis', 'hitler', 'whore', 'slut', 'sluts', 'cock', 'dick', 'pussy', 'porn', 'cum', 'jizz', 'twat', 'wank',
  'dyke', 'paki', 'shemale', 'molest', 'pedo', 'pedophile', 'incest',
]);

const LOOKALIKE: Record<string, string> = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b', '9': 'g' };

const plain = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents
    .toLowerCase()
    .replace(/[0-9!|@$]/g, (c) => LOOKALIKE[c] ?? c);
const squeeze = (s: string) => s.replace(/(.)\1+/g, '$1'); // "niiigga" -> "niga"

/** True when the text contains a blocked word. */
export function isOffensive(text: string): boolean {
  const p = plain(text);
  const joined = p.replace(/[^a-z]/g, ''); // "f.u.c.k" -> "fuck"
  if (ANYWHERE.some((w) => joined.includes(w))) return true;
  if (ANYWHERE_SQUEEZED.some((w) => squeeze(joined).includes(w))) return true;
  const words = p.split(/[^a-z]+/).filter(Boolean);
  return words.some((w) => WORDS.has(w) || WORDS.has(squeeze(w)) || WORDS.has(w.replace(/s$/, '')));
}
