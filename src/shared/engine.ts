// src/shared/engine.ts — Pure deterministic race simulation engine
// Section 03 of daily-derby-plan.html

import type { Horse, RaceCard, RaceResult, RaceEvent } from './types.js';

export function simulateRace(
  horses: Horse[],
  conditions: RaceCard['conditions'],
  effects: { carrots: number[]; bells: number[] },
  seed: number
): RaceResult {
  // Deterministic Pseudo-Random Generator (LCG)
  let currentSeed = seed;
  const rand = () => {
    currentSeed = (currentSeed * 9301 + 49297) % 233280;
    return currentSeed / 233280;
  };
  const randRange = (min: number, max: number) => min + rand() * (max - min);

  // Fatigue parameters per distance
  const fatigueMap = {
    sprint: { t: 0.8, k: 0.6 },
    mile: { t: 0.55, k: 1.1 },
    marathon: { t: 0.35, k: 1.5 },
  }[conditions.dist];

  // Base day form (random ±0.45 per horse per race)
  const dayForms = horses.map(() => randRange(-0.45, 0.45));

  // State trackers
  const positions = [0, 0, 0, 0, 0, 0];
  const stumbleRemaining = [0, 0, 0, 0, 0, 0];
  const frames: number[][] = [];
  const events: RaceEvent[] = [
    { t: 0, text: "The gates burst open and they're off!" },
  ];

  let tick = 0;
  const raceLength = 1000;
  let winnerId: number | null = null;
  const finishedOrder: number[] = [];

  while (finishedOrder.length < 6 && tick < 600) {
    tick++;
    const currentFrame = [...positions];

    for (let i = 0; i < horses.length; i++) {
      if (positions[i] >= raceLength) continue;

      const horse = horses[i];
      const carrotCount = effects.carrots[i] || 0;
      const bellCount = effects.bells[i] || 0;

      // Effective stamina
      const effectiveStamina = horse.stamina + Math.min(1.5, 0.35 * Math.sqrt(carrotCount));

      // Mud impact
      let mudModifier = 0;
      if (conditions.track === 'muddy') {
        if (horse.mud === 'loves') mudModifier = 0.25;
        else if (horse.mud === 'hates') mudModifier = -0.3;
        else mudModifier = -0.08;
      }

      // Base tick speed
      let speed = 3.4 + 0.22 * horse.speed + dayForms[i] + mudModifier;

      // Fatigue
      const progress = positions[i] / raceLength;
      if (progress > fatigueMap.t) {
        const fatigue = (progress - fatigueMap.t) * (5.5 - effectiveStamina) * fatigueMap.k;
        speed -= fatigue;
      }

      // Stumble check
      if (stumbleRemaining[i] > 0) {
        speed *= 0.35;
        stumbleRemaining[i]--;
      } else {
        const baseStumble =
          horse.nerves === 'nervous' && conditions.crowd === 'loud'
            ? 0.0028
            : 0.00015;
        const stumbleChance = baseStumble + 0.0012 * Math.sqrt(bellCount);
        if (rand() < stumbleChance) {
          stumbleRemaining[i] = 12;
          speed *= 0.35;
          events.push({
            t: tick,
            text: `${horse.name} takes a bad step and stumbles!`,
          });
        }
      }

      // Tick noise ±0.3
      speed += randRange(-0.3, 0.3);
      positions[i] += Math.max(0.5, speed);

      // Check finish
      if (positions[i] >= raceLength && !finishedOrder.includes(horse.id)) {
        positions[i] = raceLength;
        finishedOrder.push(horse.id);
        if (finishedOrder.length === 1) {
          winnerId = horse.id;
          events.push({
            t: tick,
            text: `${horse.name} crosses the finish line first!`,
            highlight: true,
          });
        }
      }
    }

    frames.push(currentFrame);
  }

  // Margin calculation
  const winner = horses.find((h) => h.id === winnerId);
  const second = horses.find((h) => h.id === finishedOrder[1]);
  const margin = 'by a neck';

  return {
    day: 1,
    engineVersion: '0.1.0',
    seed,
    order: finishedOrder,
    margin,
    events,
    frames,
  };
}
