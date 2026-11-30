# Wildcard vote: frontend handoff for Ejin

The results UI has an optional **Vote** button and a popup for three wildcard horses. The button stays hidden on Reddit until the vote API below is available. The local UI preview uses mock data only. No backend code is included in this UI change.

## Agreed behavior

- Players vote after a race finishes. Each logged-in player gets one vote for that race; a tap submits the vote.
- The poll for race day N selects a guest for day N+2. Race N finishes at the same rollover that creates day N+1, so N+2 gives players time to vote.
- Each day's card has six runners. Rotate two or three of the twelve guest horses into the normal field per day. Freeze that field on the server so every viewer sees the same six runners.
- The winning vote choice occupies slot 6 for its target race. It replaces that day's ordinary lane-six runner for one race. No votes means the ordinary six-horse field. Document the tie-break.
- Close voting before the target card is frozen, and reject late or duplicate votes. Ensure concurrent voting and card creation cannot accept a vote that is omitted from the published card.
- Keep each guest's identity and form separate from the lane number. A guest's result must never be recorded as the runner whose lane it occupies. Historical storylines and head-to-head calculations must skip races a horse did not start.
- Check guest candidates' stats and balance, moderator customizations, the stable, horse names, tips, results, replay, scheduled rollover, reset and restart. Delete per-user and per-post vote data on account/post deletion and apply the existing retention policy.

## UI contract

The frontend probes `GET /api/wildcard-vote` only after results become visible. If it fails or is unavailable, the button remains hidden. When implemented, return JSON like:

```json
{
  "targetDay": 3,
  "closesAt": 1796178900000,
  "open": true,
  "options": [
    { "id": "sunday-fanfare", "name": "Sunday Fanfare", "type": "Fast starter" },
    { "id": "mr-overtime", "name": "Mr. Overtime", "type": "Mud stayer" },
    { "id": "lucky-persimmon", "name": "Lucky Persimmon", "type": "Snow stayer" }
  ],
  "counts": [0, 0, 0],
  "total": 0,
  "myVote": null
}
```

`POST /api/wildcard-vote` accepts `{ "choice": "mr-overtime" }` and returns the same updated shape. Use non-2xx responses with `{ "error": "..." }` for invalid, closed or duplicate votes. `counts` must match the order of `options`; `myVote` is the chosen option ID or `null`. Guest names and stable IDs are defined in `src/client/sprites/guest-horses.ts`; provide those names exactly in `/api/today` so the client picks the right race sprite, portrait, pronouns and bio.

For the race card where the wildcard actually runs, `/api/today` can provide `wildcard: { id, votes, total }`; the UI then shows the slot 6 horse's name and winning percentage in the story strip. Only include this when `total > 0`.

The UI supports every guest in the twelve-horse catalog, including a new vote choice set each day. Ejin's live card generation and vote API remain the integration steps. Test in Devvit with separate accounts and a real scheduled rollover before enabling the feature for players.
