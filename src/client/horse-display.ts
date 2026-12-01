import type { RaceCard, RaceResult } from '../shared/types.ts';

/** Keep the backend horse identity unchanged while presenting the requested title spacing. */
export function displayHorseName(name: string): string {
  return name.replace(/\b(Mr\.)\s+(?=\S)/gi, '$1');
}

export function displayRaceCard(card: RaceCard): RaceCard {
  card.horses.forEach(horse => {
    horse.name = displayHorseName(horse.name);
    if (horse.mood) horse.mood = displayHorseName(horse.mood);
  });
  if (card.headlines) card.headlines = card.headlines.map(displayHorseName);
  return card;
}

export function displayRaceResult(result: RaceResult): RaceResult {
  result.events.forEach(event => { event.text = displayHorseName(event.text); });
  if (result.why) result.why = result.why.map(displayHorseName);
  if (result.whyMine) result.whyMine = displayHorseName(result.whyMine);
  return result;
}
