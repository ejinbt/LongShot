import type { RaceCard } from '../shared/types.ts';
import { GUEST_HORSES } from './sprites/guest-horses.ts';

/** Local preview of the daily field. The server owns the live race card. */
export function rotateMockField(card: RaceCard, day: number): RaceCard {
  const raceDay = Number.isInteger(day) && day > 0 ? day : card.day;
  const count = raceDay % 2 === 1 ? 3 : 2;
  const firstLane = (raceDay - 1) % 6;
  const lanes = Array.from({ length: count }, (_, index) => (firstLane + index * 2) % 6);

  const dayOffset = raceDay - card.day;
  if (dayOffset) {
    const date = new Date(`${card.dateUtc}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + dayOffset);
    card.dateUtc = date.toISOString().slice(0, 10);
    card.closesAt += dayOffset * 86_400_000;
  }
  card.day = raceDay;
  card.horses = card.horses.map((regular, index) => {
    const guestIndex = lanes.indexOf(index);
    if (guestIndex < 0) return regular;
    const guest = GUEST_HORSES[((raceDay - 1) * 3 + guestIndex) % GUEST_HORSES.length];
    return {
      ...regular,
      name: guest.name,
      speed: guest.speed,
      stamina: guest.stamina,
      mud: guest.mud,
      snow: guest.snow,
      night: guest.night,
      nerves: guest.nerves,
      coat: guest.coat,
      silk: guest.silk,
      form: [],
      mood: undefined,
    };
  });
  return card;
}
