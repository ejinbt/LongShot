# Wildcard vote: frontend handoff for Ejin

The results UI has an optional **Vote** button and a popup for three wildcard horses. The button stays hidden on Reddit until the vote API below is available. The local UI preview uses mock data only. No backend code is included in this UI change.

## Agreed behavior

- Players vote after a race finishes. Each logged-in player gets one vote for that race; a tap submits the vote.
- The poll for race day N selects a guest for day N+2. Race N finishes at the same rollover that creates day N+1, so N+2 gives players time to vote.
- The winning guest occupies slot 6 for that one race; the normal runner returns afterward. No votes means the normal field. A deterministic tie-break should be documented.
- Close voting before the target card is frozen, and reject late or duplicate votes. Ensure concurrent voting and card creation cannot accept a vote that is omitted from the published card.
- Preserve the regular slot 6 runner's form and standings: the guest's result must never be recorded as the regular runner's. Verify historical storylines and head-to-head calculations also skip races the regular runner did not start.
- Check guest candidates' stats and balance, moderator customizations, the stable, horse names, tips, results, replay, scheduled rollover, reset and restart. Delete per-user and per-post vote data on account/post deletion and apply the existing retention policy.

## UI contract

The frontend probes `GET /api/wildcard-vote` only after results become visible. If it fails or is unavailable, the button remains hidden. When implemented, return JSON like:

```json
{
  "targetDay": 3,
  "closesAt": 1796178900000,
  "open": true,
  "options": [
    { "id": "comet", "name": "Copper Comet", "type": "Quick starter" },
    { "id": "river", "name": "River Dancer", "type": "Mud & snow stayer" },
    { "id": "ember", "name": "Ember Star", "type": "Dry-track star" }
  ],
  "counts": [0, 0, 0],
  "total": 0,
  "myVote": null
}
```

`POST /api/wildcard-vote` accepts `{ "choice": "river" }` and returns the same updated shape. Use non-2xx responses with `{ "error": "..." }` for invalid, closed or duplicate votes. `counts` must match the order of `options`; `myVote` is the chosen option ID or `null`.

For the race card where the wildcard actually runs, `/api/today` can provide `wildcard: { id, votes, total }`; the UI then shows the slot 6 horse's name and winning percentage in the story strip. Only include this when `total > 0`.

The example horse names and builds are placeholders for Ejin to confirm. Test in Devvit with separate accounts and a real scheduled rollover before enabling the feature for players.
