import type { RaceCard, CrowdView, RaceResult, Leaderboard, Horse, Tip } from '../shared/types.js';
import { fetchToday, submitTip, fetchCrowd, fetchResult, fetchLeaderboard } from './api.js';
import { renderHorsePortraitToCanvas, HORSE_PALETTES } from './sprites/horses.js';
import { RaceTrackRenderer, CANVAS_W, CANVAS_H } from './sprites/track.js';

type ScreenId = 'intro' | 'paddock' | 'countdown' | 'race' | 'results';

const STORAGE_THEME_KEY = 'daily_derby_theme_v1';
const STORAGE_SKIP_INTRO_KEY = 'daily_derby_skip_intro_v1';

function getHorseOdds(horse: Horse): string {
  const oddsMap: Record<number, string> = {
    1: '3-1',
    2: '8-1',
    3: '5-2',
    4: '12-1',
    5: '4-1',
    6: '6-1',
  };
  return oddsMap[horse.id] || `${6 - horse.speed + 1}-1`;
}

class DerbyApp {
  private todayData!: RaceCard;
  private crowdData!: CrowdView;
  private resultData!: RaceResult;
  private leaderboardData!: Leaderboard;

  private currentScreen: ScreenId = 'intro';
  private selectedHorseId: number = 1;
  private actionKind: 'carrot' | 'bell' | null = null;
  private bellTargetId: number | null = null;
  private lockedTip: Tip | null = null;

  // Race & Canvas state
  private trackRenderer!: RaceTrackRenderer;
  private canvasCtx!: CanvasRenderingContext2D;
  private raceTimer: number | null = null;
  private countdownInterval: number | null = null;
  private remainingCountdownSeconds: number = 12 * 60; // 12 minutes
  private isRacing = false;
  private stumbleUntil: Record<number, number> = {};

  async init() {
    this.setupTheme();
    await this.loadData();
    this.setupCanvasRenderer();
    this.populateMasthead();
    this.setupScreensNavigation();
    this.setupPaddockUI();
    this.setupRaceControls();

    // Determine starting screen
    const skipIntro = localStorage.getItem(STORAGE_SKIP_INTRO_KEY) === 'true';
    if (this.todayData.status === 'finished') {
      this.showScreen('results');
    } else if (this.todayData.myTip) {
      this.lockedTip = this.todayData.myTip;
      this.selectedHorseId = this.todayData.myTip.horseId;
      this.showScreen('countdown');
    } else if (skipIntro) {
      this.showScreen('paddock');
    } else {
      this.showScreen('intro');
    }
  }

  /* ------------------------------------------------------------------------
     DATA LOADING
     ------------------------------------------------------------------------ */
  private async loadData() {
    this.todayData = await fetchToday();
    const day = this.todayData.day;
    const [crowd, leaderboard] = await Promise.all([
      fetchCrowd(day),
      fetchLeaderboard(),
    ]);
    this.crowdData = crowd;
    this.leaderboardData = leaderboard;
    this.resultData = await fetchResult(day, this.todayData, this.crowdData);

    if (this.todayData.horses.length > 0) {
      this.selectedHorseId = this.todayData.horses[0].id;
    }
  }

  /* ------------------------------------------------------------------------
     THEME MANAGEMENT
     ------------------------------------------------------------------------ */
  private setupTheme() {
    const themeBtn = document.getElementById('btn-theme-toggle');
    const themeLabel = document.getElementById('theme-label');
    const savedTheme = localStorage.getItem(STORAGE_THEME_KEY);

    const applyTheme = (isDark: boolean) => {
      if (isDark) {
        document.documentElement.setAttribute('data-theme', 'dark');
        if (themeLabel) themeLabel.textContent = 'Light';
      } else {
        document.documentElement.removeAttribute('data-theme');
        if (themeLabel) themeLabel.textContent = 'Dark';
      }
    };

    applyTheme(savedTheme === 'dark');

    themeBtn?.addEventListener('click', () => {
      const isCurrentlyDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const nextIsDark = !isCurrentlyDark;
      applyTheme(nextIsDark);
      localStorage.setItem(STORAGE_THEME_KEY, nextIsDark ? 'dark' : 'light');
    });
  }

  /* ------------------------------------------------------------------------
     MASTHEAD
     ------------------------------------------------------------------------ */
  private populateMasthead() {
    const dayBadge = document.getElementById('masthead-day');
    const weatherPill = document.getElementById('masthead-weather');
    const userHandle = document.getElementById('masthead-user');
    const userScore = document.getElementById('masthead-score');

    if (dayBadge) dayBadge.textContent = `DAY ${String(this.todayData.day).padStart(2, '0')}`;
    if (weatherPill) {
      const trackName = this.todayData.conditions.track === 'muddy' ? 'Muddy Mile' : 'Firm Turf';
      weatherPill.textContent = trackName;
    }
    if (userHandle) {
      userHandle.textContent = 'u/Trickstreet955';
    }
    if (userScore) {
      userScore.textContent = '290 pts';
    }
  }

  /* ------------------------------------------------------------------------
     SCREEN CONTROLLER
     ------------------------------------------------------------------------ */
  private showScreen(screenId: ScreenId) {
    this.currentScreen = screenId;
    const screens = document.querySelectorAll<HTMLElement>('.game-screen');
    screens.forEach((el) => {
      el.classList.remove('active');
    });

    const target = document.getElementById(`screen-${screenId}`);
    if (target) {
      target.classList.add('active');
    }

    // Screen specific hooks
    if (screenId === 'race') {
      this.startLiveRace();
    } else {
      this.stopActiveRace();
    }

    if (screenId === 'countdown') {
      this.startCountdownLoop();
      this.renderCountdownTicket();
    } else {
      this.stopCountdownLoop();
    }

    if (screenId === 'paddock') {
      this.renderPaddockHero();
    }

    if (screenId === 'results') {
      this.renderOfficialResults();
    }
  }

  private setupScreensNavigation() {
    // Screen 1: How to play -> Enter Paddock
    const btnEnterPaddock = document.getElementById('btn-enter-paddock');
    const chkSkipIntro = document.getElementById('chk-skip-intro') as HTMLInputElement | null;

    btnEnterPaddock?.addEventListener('click', () => {
      if (chkSkipIntro?.checked) {
        localStorage.setItem(STORAGE_SKIP_INTRO_KEY, 'true');
      }
      this.showScreen('paddock');
    });

    // Screen 2: Paddock -> View Rules
    const btnBackToRules = document.getElementById('btn-back-to-rules');
    btnBackToRules?.addEventListener('click', () => {
      this.showScreen('intro');
    });

    // Screen 3: Countdown -> Change Tip
    const btnChangeTip = document.getElementById('btn-change-tip');
    btnChangeTip?.addEventListener('click', () => {
      this.showScreen('paddock');
    });

    // Screen 3: Countdown -> Start Race Now
    const btnStartRaceNow = document.getElementById('btn-start-race-now');
    btnStartRaceNow?.addEventListener('click', () => {
      this.showScreen('race');
    });

    // Screen 4: Race -> Skip / Fast-Forward
    const btnSkip = document.getElementById('btn-skip-to-finish');
    btnSkip?.addEventListener('click', () => {
      this.showScreen('results');
    });

    // Screen 5: Results -> Replay Race
    const btnReplay = document.getElementById('btn-replay-race');
    btnReplay?.addEventListener('click', () => {
      this.showScreen('race');
    });

    // Screen 5: Results -> Back to Paddock
    const btnNewPick = document.getElementById('btn-new-pick');
    btnNewPick?.addEventListener('click', () => {
      this.showScreen('paddock');
    });

    // Screen 5: Results -> Share to Reddit
    const btnShare = document.getElementById('btn-share-reddit');
    btnShare?.addEventListener('click', () => {
      this.shareResultToClipboard();
    });
  }

  /* ------------------------------------------------------------------------
     SCREEN 2: PADDOCK & HORSE SELECTION
     ------------------------------------------------------------------------ */
  private setupPaddockUI() {
    const rail = document.getElementById('runners-rail');
    if (!rail) return;

    rail.innerHTML = '';
    this.todayData.horses.forEach((horse) => {
      const pal = HORSE_PALETTES[horse.id];
      const odds = getHorseOdds(horse);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `rail-btn ${horse.id === this.selectedHorseId ? 'active' : ''}`;
      btn.id = `rail-btn-${horse.id}`;
      btn.innerHTML = `
        <span class="rail-swatch" style="background: ${pal.silk}"></span>
        <span class="rail-name">#${horse.id} ${horse.name.split(' ')[0]}</span>
        <span class="rail-odds">${odds}</span>
      `;
      btn.addEventListener('click', () => {
        this.selectedHorseId = horse.id;
        document.querySelectorAll('.rail-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderPaddockHero();
      });
      rail.appendChild(btn);
    });

    // Setup Edge Buttons
    const edgeBtns = document.querySelectorAll<HTMLButtonElement>('.edge-btn');
    edgeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        edgeBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const edge = btn.getAttribute('data-edge');
        const bellRow = document.getElementById('bell-target-row');

        if (edge === 'carrot') {
          this.actionKind = 'carrot';
          this.bellTargetId = null;
          bellRow?.classList.add('hidden');
        } else if (edge === 'bell') {
          this.actionKind = 'bell';
          bellRow?.classList.remove('hidden');
          this.populateBellRivals();
        } else {
          this.actionKind = null;
          this.bellTargetId = null;
          bellRow?.classList.add('hidden');
        }
        this.updatePayoutHint();
      });
    });

    // Setup Lock In Tip Button
    const btnLock = document.getElementById('btn-lock-tip');
    btnLock?.addEventListener('click', async () => {
      await this.confirmAndLockTip();
    });
  }

  private populateBellRivals() {
    const select = document.getElementById('select-bell-target') as HTMLSelectElement | null;
    if (!select) return;
    select.innerHTML = '';

    const rivals = this.todayData.horses.filter((h) => h.id !== this.selectedHorseId);
    rivals.forEach((r) => {
      const opt = document.createElement('option');
      opt.value = String(r.id);
      opt.textContent = `#${r.id} ${r.name} (${getHorseOdds(r)})`;
      select.appendChild(opt);
    });

    if (rivals.length > 0) {
      this.bellTargetId = rivals[0].id;
    }

    select.onchange = () => {
      this.bellTargetId = Number(select.value);
    };
  }

  private renderPaddockHero() {
    const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
    if (!horse) return;

    // Canvas Portrait
    const portrait = document.getElementById('hero-portrait') as HTMLCanvasElement | null;
    if (portrait) {
      renderHorsePortraitToCanvas(portrait, horse.id, 2);
    }

    // Number & Name
    const numEl = document.getElementById('hero-number');
    const nameEl = document.getElementById('hero-name');
    const oddsEl = document.getElementById('hero-odds');
    const storyEl = document.getElementById('hero-story');
    const mudTag = document.getElementById('hero-mud-tag');

    if (numEl) numEl.textContent = `#${horse.id}`;
    if (nameEl) nameEl.textContent = horse.name;
    if (oddsEl) oddsEl.textContent = getHorseOdds(horse);
    if (storyEl) {
      const nerveText = horse.nerves === 'calm' ? 'Maintains composure in tight finishes.' : 'Prone to early gate jitters.';
      storyEl.textContent = `Thoroughbred ${horse.name}. ${nerveText}`;
    }

    // Pips
    const speedPips = document.getElementById('hero-speed-pips');
    const staminaPips = document.getElementById('hero-stamina-pips');
    if (speedPips) speedPips.innerHTML = this.renderPipBars(horse.speed);
    if (staminaPips) staminaPips.innerHTML = this.renderPipBars(horse.stamina);

    // Mud Tag
    if (mudTag) {
      mudTag.className = `stat-tag ${horse.mud}`;
      mudTag.textContent = horse.mud === 'loves' ? 'Loves Mud (+15%)' : horse.mud === 'hates' ? 'Hates Mud (-15%)' : 'Neutral';
    }

    // Update rival options in case selected horse changed
    if (this.actionKind === 'bell') {
      this.populateBellRivals();
    }

    this.updatePayoutHint();
  }

  private renderPipBars(val: number): string {
    let out = '';
    for (let i = 1; i <= 5; i++) {
      out += `<span class="stat-pip ${i <= val ? 'filled' : ''}"></span>`;
    }
    return out;
  }

  private updatePayoutHint() {
    const hint = document.getElementById('payout-hint');
    if (!hint) return;
    const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
    if (!horse) return;

    const [num, den] = getHorseOdds(horse).split('-').map(Number);
    const estimatedPayout = Math.round((num / (den || 1)) * 30 + 30);
    hint.textContent = `Estimated Payout: +${estimatedPayout} pts`;
  }

  private async confirmAndLockTip() {
    const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
    if (!horse) return;

    let actionPayload: { kind: 'carrot' | 'bell'; horseId: number } | undefined = undefined;
    if (this.actionKind === 'carrot') {
      actionPayload = { kind: 'carrot', horseId: horse.id };
    } else if (this.actionKind === 'bell' && this.bellTargetId) {
      actionPayload = { kind: 'bell', horseId: this.bellTargetId };
    }

    this.lockedTip = {
      horseId: horse.id,
      action: actionPayload,
    };

    try {
      await submitTip(this.lockedTip);
    } catch (e) {
      console.warn('Using local mock tip submission');
    }

    this.showToast(`Tip locked for #${horse.id} ${horse.name}!`);
    this.showScreen('countdown');
  }

  /* ------------------------------------------------------------------------
     SCREEN 3: COUNTDOWN & WAITING ROOM
     ------------------------------------------------------------------------ */
  private renderCountdownTicket() {
    if (!this.lockedTip) return;
    const horse = this.todayData.horses.find((h) => h.id === this.lockedTip!.horseId);
    if (!horse) return;

    const horseNameEl = document.getElementById('ticket-horse-name');
    const tacticsEl = document.getElementById('ticket-tactics');
    const oddsVal = document.getElementById('ticket-odds-val');

    if (horseNameEl) horseNameEl.textContent = `#${horse.id} ${horse.name}`;
    if (oddsVal) oddsVal.textContent = getHorseOdds(horse);

    if (tacticsEl) {
      if (this.lockedTip.action?.kind === 'carrot') {
        tacticsEl.textContent = 'Equipped: Crisp Carrot (+2 Speed in stretch)';
      } else if (this.lockedTip.action?.kind === 'bell') {
        const rival = this.todayData.horses.find((h) => h.id === this.lockedTip!.action?.horseId);
        tacticsEl.textContent = `Equipped: Post Bell (Rattling #${rival?.id || 'rival'} ${rival?.name || ''})`;
      } else {
        tacticsEl.textContent = 'No tactical item equipped.';
      }
    }
  }

  private startCountdownLoop() {
    this.stopCountdownLoop();
    this.updateTimerDisplay();

    this.countdownInterval = window.setInterval(() => {
      if (this.remainingCountdownSeconds > 0) {
        this.remainingCountdownSeconds--;
        this.updateTimerDisplay();
      } else {
        this.stopCountdownLoop();
        this.showToast('Post time reached! Starting race...');
        this.showScreen('race');
      }
    }, 1000);
  }

  private stopCountdownLoop() {
    if (this.countdownInterval) {
      window.clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
  }

  private updateTimerDisplay() {
    const el = document.getElementById('big-timer-display');
    if (!el) return;
    const mins = Math.floor(this.remainingCountdownSeconds / 60);
    const secs = this.remainingCountdownSeconds % 60;
    el.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  /* ------------------------------------------------------------------------
     SCREEN 4: THE LIVE RACE
     ------------------------------------------------------------------------ */
  private setupCanvasRenderer() {
    const canvas = document.getElementById('raceCanvas') as HTMLCanvasElement;
    if (!canvas) return;
    this.canvasCtx = canvas.getContext('2d')!;
    this.trackRenderer = new RaceTrackRenderer(
      this.todayData.horses,
      this.todayData.conditions,
      this.todayData.day
    );
  }

  private setupRaceControls() {
    // Fast forward button handled in setupScreensNavigation
  }

  private startLiveRace() {
    this.stopActiveRace();
    this.isRacing = true;
    this.stumbleUntil = {};
    this.trackRenderer.resetCamera();
    this.trackRenderer.setTipHorse(this.selectedHorseId);

    const hudPhase = document.getElementById('hud-phase-label');
    const commentary = document.getElementById('commentary-text');
    const orderTicker = document.getElementById('hud-order-ticker');

    if (hudPhase) hudPhase.textContent = 'GATES OPEN · FURLONG 1';
    if (commentary) commentary.textContent = "The gates burst open and they're off!";

    let frameIdx = 0;
    const frames = this.resultData.frames;
    const eventsByTick = new Map<number, string>();
    for (const ev of this.resultData.events) {
      eventsByTick.set(ev.t, ev.text);
      if (ev.text.includes('stumbles')) {
        const stumbled = this.todayData.horses.find((h) => ev.text.startsWith(h.name));
        if (stumbled) {
          this.stumbleUntil[stumbled.id] = ev.t + 12;
        }
      }
    }

    const winnerId = this.resultData.order[0];

    this.raceTimer = window.setInterval(() => {
      if (frameIdx >= frames.length) {
        this.stopActiveRace();
        // Brief photo finish freeze, then proceed to results
        if (hudPhase) hudPhase.textContent = 'PHOTO FINISH!';
        if (commentary) commentary.textContent = 'Photo finish confirmed at the wire!';
        window.setTimeout(() => {
          this.showScreen('results');
        }, 1200);
        return;
      }

      const currentPositions = frames[frameIdx];
      const anyFinished = currentPositions.some((p) => p >= 1000);

      this.trackRenderer.render(this.canvasCtx, currentPositions, frameIdx, {
        isRacing: true,
        finished: anyFinished,
        stumbleUntil: this.stumbleUntil,
        winnerId: anyFinished ? winnerId : undefined,
      });

      // Update commentary
      const call = eventsByTick.get(frameIdx);
      if (call && commentary) {
        commentary.textContent = call;
      }

      // Update HUD phase and running order every 8 ticks
      if (frameIdx % 8 === 0) {
        const progressPct = Math.min(100, Math.floor((frameIdx / frames.length) * 100));
        const furlong = Math.min(6, Math.max(1, Math.floor((progressPct / 100) * 6) + 1));
        if (hudPhase) hudPhase.textContent = `FURLONG ${furlong} OF 6 · ${progressPct}%`;

        if (orderTicker) {
          const ranked = this.todayData.horses
            .map((h, i) => ({ id: h.id, pos: currentPositions[i] || 0 }))
            .sort((a, b) => b.pos - a.pos);

          orderTicker.innerHTML = ranked
            .map((item) => {
              const pal = HORSE_PALETTES[item.id];
              const isTipped = item.id === this.selectedHorseId;
              return `<span class="order-pill ${isTipped ? 'tipped' : ''}" style="border-bottom: 2px solid ${pal.silk}">#${item.id}</span>`;
            })
            .join('');
        }
      }

      frameIdx++;
    }, 33);
  }

  private stopActiveRace() {
    this.isRacing = false;
    if (this.raceTimer) {
      window.clearInterval(this.raceTimer);
      this.raceTimer = null;
    }
  }

  /* ------------------------------------------------------------------------
     SCREEN 5: RESULTS & PODIUM
     ------------------------------------------------------------------------ */
  private renderOfficialResults() {
    const winnerId = this.resultData.order[0];
    const userWon = this.selectedHorseId === winnerId;
    const banner = document.getElementById('result-verdict-banner');
    const headline = document.getElementById('verdict-headline');
    const sub = document.getElementById('verdict-sub');

    if (banner) {
      banner.className = `result-verdict-banner ${userWon ? 'win' : ''}`;
    }

    if (headline) {
      headline.textContent = userWon ? 'Victory! You Picked The Winner!' : `Race Complete: #${this.selectedHorseId} Placed`;
    }

    if (sub) {
      const winnerHorse = this.todayData.horses.find((h) => h.id === winnerId);
      sub.textContent = userWon
        ? `+120 Points Earned · ${winnerHorse?.name || 'Winner'} takes the cup!`
        : `Official Winner: #${winnerId} ${winnerHorse?.name || ''} (${this.resultData.margin})`;
    }

    // Render 6 placings
    const podiumList = document.getElementById('podium-list');
    if (!podiumList) return;
    podiumList.innerHTML = '';

    const suffix = ['ST', 'ND', 'RD', 'TH', 'TH', 'TH'];
    this.resultData.order.forEach((horseId, rankIdx) => {
      const h = this.todayData.horses.find((item) => item.id === horseId);
      if (!h) return;
      const pal = HORSE_PALETTES[h.id];
      const isUserPick = h.id === this.selectedHorseId;
      const isGold = rankIdx === 0;

      const row = document.createElement('div');
      row.className = `podium-row ${isGold ? 'gold' : ''} ${isUserPick ? 'tipped' : ''}`;
      row.innerHTML = `
        <div class="podium-left">
          <span class="podium-rank">${rankIdx + 1}${suffix[rankIdx]}</span>
          <span class="rail-swatch" style="background:${pal.silk}"></span>
          <span class="podium-horse-name">#${h.id} ${h.name} ${isUserPick ? '(YOUR TIP)' : ''}</span>
        </div>
        <span class="podium-time">${getHorseOdds(h)}</span>
      `;
      podiumList.appendChild(row);
    });
  }

  private shareResultToClipboard() {
    const winnerId = this.resultData.order[0];
    const picked = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
    const userWon = this.selectedHorseId === winnerId;
    const outcomeText = userWon ? '🏆 BACKED THE WINNER' : '🥈 RACED HARD';

    const text = [
      `🏇 **Daily Derby - Day ${String(this.todayData.day).padStart(2, '0')}**`,
      `Outcome: ${outcomeText}`,
      `My Tip: #${picked?.id} ${picked?.name} (${picked ? getHorseOdds(picked) : '3-1'})`,
      `Track: ${this.todayData.conditions.track.toUpperCase()} MILE`,
      `r/YourSubreddit Game of the Day`,
    ].join('\n');

    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(
        () => this.showToast('Result copied to clipboard!'),
        () => this.showToast('Could not copy result.')
      );
    } else {
      this.showToast('Clipboard not supported in this browser.');
    }
  }

  /* ------------------------------------------------------------------------
     TOAST
     ------------------------------------------------------------------------ */
  private showToast(msg: string) {
    const toast = document.getElementById('toast-message');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    window.setTimeout(() => {
      toast.classList.remove('show');
    }, 2400);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new DerbyApp();
  app.init().catch((err) => {
    console.error('Failed to initialize DerbyApp:', err);
  });
});
