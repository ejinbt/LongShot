import type { RaceCard, CrowdView, RaceResult, Leaderboard } from '../shared/types.js';
import { fetchToday, submitTip, fetchCrowd, fetchResult, fetchLeaderboard } from './api.js';
import { renderHorsePortraitToCanvas, HORSE_PALETTES, setHorseColorOverrides } from './sprites/horses.js';
import { RaceTrackRenderer, CANVAS_W, CANVAS_H } from './sprites/track.js';
import {
  getSignatureRibbonCss,
  getHorseSilkStripCss,
  getTicketStubCss,
  getWinnerRosetteSvg,
} from './sprites/patterns.js';
import { ICONS } from './sprites/icons.js';

type Stage = 'pick' | 'waiting' | 'finished';
type ThemeMode = 'light' | 'dark';

const ONBOARD_KEY = 'daily_derby_spotlight_onboard_v1';
const THEME_KEY = 'daily_derby_theme_v1';

const THEME_ICONS: Record<ThemeMode, string> = {
  // Shown when in light mode (button switches to dark)
  dark: `<svg viewBox="0 0 16 16" width="14" height="14" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="6" y="2" width="5" height="2" fill="currentColor"/>
    <rect x="4" y="4" width="4" height="2" fill="currentColor"/>
    <rect x="3" y="6" width="3" height="4" fill="currentColor"/>
    <rect x="4" y="10" width="4" height="2" fill="currentColor"/>
    <rect x="6" y="12" width="6" height="2" fill="currentColor"/>
    <rect x="11" y="10" width="2" height="2" fill="currentColor"/>
  </svg>`,
  // Shown when in dark mode (button switches to light)
  light: `<svg viewBox="0 0 16 16" width="14" height="14" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="7" y="1" width="2" height="2" fill="currentColor"/>
    <rect x="7" y="13" width="2" height="2" fill="currentColor"/>
    <rect x="1" y="7" width="2" height="2" fill="currentColor"/>
    <rect x="13" y="7" width="2" height="2" fill="currentColor"/>
    <rect x="3" y="3" width="2" height="2" fill="currentColor"/>
    <rect x="11" y="3" width="2" height="2" fill="currentColor"/>
    <rect x="3" y="11" width="2" height="2" fill="currentColor"/>
    <rect x="11" y="11" width="2" height="2" fill="currentColor"/>
    <rect x="5" y="5" width="6" height="6" fill="currentColor"/>
  </svg>`,
};

class SpotlightDerby {
  private todayData!: RaceCard;
  private crowdData!: CrowdView;
  private resultData!: RaceResult;
  private leaderboardData!: Leaderboard;

  private stage: Stage = 'pick';
  private inspectedId = 1;
  private actionKind: 'carrot' | 'bell' | null = null;
  private bellTargetId: number | null = null;
  private lockedTip: { horseId: number; action?: { kind: 'carrot' | 'bell'; horseId: number } } | null = null;
  private theaterOpen = false;

  private trackRenderer!: RaceTrackRenderer;
  private canvasCtx!: CanvasRenderingContext2D;
  private raceTimer: number | null = null;
  private idleTimer: number | null = null;
  private countdownTimer: number | null = null;
  private idleTick = 0;
  private isRacing = false;
  private hasFinishedReplay = false;
  private stumbleUntil: Record<number, number> = {};

  async init() {
    this.setupTheme();
    this.applyPatternsAndIcons();
    this.setupTabs();
    this.setupOnboarding();
    await this.loadData();
    this.setupCanvasRenderer();
    this.renderMastheadAndConditions();
    this.renderSelectorRail();
    this.renderSpotlightCard();
    this.renderToteBoard();
    this.renderStandings();
    this.setupSpotlightActions();
    this.setupTheaterControls();
    this.setupMockStageSwitcher();
    this.startCountdown();

    if (this.todayData.status === 'finished') {
      this.setStage('finished');
    } else if (this.todayData.myTip) {
      this.lockedTip = this.todayData.myTip;
      this.inspectedId = this.todayData.myTip.horseId;
      this.setStage('waiting');
    } else {
      this.setStage('pick');
    }
  }

  private setupTheme() {
    let saved: ThemeMode = 'light';
    try {
      const raw = window.localStorage.getItem(THEME_KEY);
      if (raw === 'dark' || raw === 'light') saved = raw;
    } catch {
      saved = 'light';
    }
    this.applyTheme(saved);

    document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const next: ThemeMode = isDark ? 'light' : 'dark';
      this.applyTheme(next);
      try {
        window.localStorage.setItem(THEME_KEY, next);
      } catch {
        // Ignore storage errors in restricted contexts
      }
    });
  }

  private applyTheme(mode: ThemeMode) {
    const isDark = mode === 'dark';
    if (isDark) {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }

    const btn = document.getElementById('btn-theme-toggle');
    const iconEl = document.getElementById('theme-toggle-icon');
    const labelEl = document.getElementById('theme-toggle-label');
    if (btn) {
      btn.setAttribute('aria-pressed', String(isDark));
      btn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
    }
    if (iconEl) {
      iconEl.innerHTML = isDark ? THEME_ICONS.light : THEME_ICONS.dark;
    }
    if (labelEl) {
      labelEl.textContent = isDark ? 'Light' : 'Dark';
    }
  }

  private applyPatternsAndIcons() {
    const ribbon = document.getElementById('turf-ribbon');
    if (ribbon) ribbon.style.backgroundImage = getSignatureRibbonCss();

    const stubEdge = document.getElementById('ticket-pattern-edge');
    if (stubEdge) stubEdge.style.backgroundImage = getTicketStubCss();

    const carrotSlot = document.getElementById('icon-carrot');
    const bellSlot = document.getElementById('icon-bell');
    if (carrotSlot) carrotSlot.innerHTML = ICONS.carrot;
    if (bellSlot) bellSlot.innerHTML = ICONS.bell;
  }

  private setupTabs() {
    const tabs = document.querySelectorAll<HTMLButtonElement>('.club-tab');
    const todayPanel = document.getElementById('tab-today')!;
    const standingsPanel = document.getElementById('tab-standings')!;

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.getAttribute('data-tab');
        todayPanel.classList.toggle('active', target === 'today');
        standingsPanel.classList.toggle('active', target === 'standings');
      });
    });
  }

  private setupOnboarding() {
    const slip = document.getElementById('onboarding-slip');
    if (window.localStorage.getItem(ONBOARD_KEY) !== '1') {
      slip?.classList.remove('hidden');
    }
    document.getElementById('btn-close-onboarding')?.addEventListener('click', () => {
      slip?.classList.add('hidden');
      window.localStorage.setItem(ONBOARD_KEY, '1');
    });
    document.getElementById('btn-open-help')?.addEventListener('click', () => {
      slip?.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  private async loadData() {
    this.todayData = await fetchToday();
    setHorseColorOverrides(this.todayData.horses);
    const crowd = await fetchCrowd(this.todayData.day);
    this.crowdData = crowd ?? {
      players: 0,
      share: [0, 0, 0, 0, 0, 0],
      carrots: [0, 0, 0, 0, 0, 0],
      bells: [0, 0, 0, 0, 0, 0],
    };
    const res = await fetchResult(this.todayData.day, this.todayData, this.crowdData);
    if (res) this.resultData = res;
    this.leaderboardData = await fetchLeaderboard();
    this.inspectedId = this.todayData.horses[0]?.id ?? 1;
  }

  private setupCanvasRenderer() {
    const canvas = document.getElementById('raceCanvas') as HTMLCanvasElement;
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    this.canvasCtx = canvas.getContext('2d')!;
    this.canvasCtx.imageSmoothingEnabled = false;

    this.trackRenderer = new RaceTrackRenderer(
      this.todayData.horses,
      this.todayData.conditions,
      this.todayData.day
    );
    this.startIdleLoop();
  }

  private startIdleLoop() {
    if (this.idleTimer) window.clearInterval(this.idleTimer);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.trackRenderer.render(this.canvasCtx, [0, 0, 0, 0, 0, 0], this.idleTick, {
      isRacing: false,
      finished: false,
    });
    if (reducedMotion) return;

    this.idleTimer = window.setInterval(() => {
      if (this.isRacing || this.hasFinishedReplay || !this.theaterOpen) return;
      this.idleTick++;
      this.trackRenderer.render(this.canvasCtx, [0, 0, 0, 0, 0, 0], this.idleTick, {
        isRacing: false,
        finished: false,
      });
    }, 66);
  }

  private stopActiveRace() {
    this.isRacing = false;
    if (this.raceTimer) {
      window.clearInterval(this.raceTimer);
      this.raceTimer = null;
    }
    document.getElementById('live-order-strip')?.classList.add('hidden');
    document.getElementById('theater-timer')?.classList.remove('hidden');
    document.getElementById('btn-skip-race')?.classList.add('hidden');
    const watchBtn = document.getElementById('btn-watch-replay') as HTMLButtonElement | null;
    if (watchBtn) watchBtn.disabled = false;
  }

  private setStage(nextStage: Stage) {
    this.stopActiveRace();
    this.stage = nextStage;
    this.hasFinishedReplay = false;

    const theater = document.getElementById('track-theater')!;
    const toggleTheaterBtn = document.getElementById('btn-toggle-theater')!;
    const pickStage = document.getElementById('stage-pick')!;
    const waitingStage = document.getElementById('stage-waiting')!;
    const resultsStage = document.getElementById('stage-results')!;
    const hudDot = document.getElementById('hud-dot')!;
    const hudTitle = document.getElementById('hud-title')!;
    const watchBtn = document.getElementById('btn-watch-replay')!;
    const commBadge = document.getElementById('comm-badge')!;
    const commText = document.getElementById('commentary-text')!;

    if (nextStage === 'pick') {
      this.theaterOpen = false;
      theater.classList.add('hidden');
      toggleTheaterBtn.classList.remove('hidden', 'active');
      toggleTheaterBtn.textContent = "Yesterday's Race";
      pickStage.classList.remove('hidden');
      waitingStage.classList.add('hidden');
      resultsStage.classList.add('hidden');

      hudDot.className = 'hud-dot open';
      hudTitle.textContent = `YESTERDAY · DAY ${Math.max(0, this.todayData.day - 1)}`;
      watchBtn.textContent = 'Watch Replay';
      commBadge.textContent = 'REPLAY';
      commText.textContent = "Yesterday's race ready to replay.";
    } else if (nextStage === 'waiting') {
      this.theaterOpen = true;
      theater.classList.remove('hidden');
      toggleTheaterBtn.classList.add('hidden');
      pickStage.classList.add('hidden');
      waitingStage.classList.remove('hidden');
      resultsStage.classList.add('hidden');

      this.renderTicketStub();
      this.renderToteBoard();

      hudDot.className = 'hud-dot locked';
      hudTitle.textContent = `DAY ${String(this.todayData.day).padStart(2, '0')} · WAITING FOR 00:00 UTC`;
      watchBtn.textContent = "Watch Yesterday's Race";
      commBadge.textContent = 'GATES CLOSED';
      commText.textContent = "Watch yesterday's race while waiting for 00:00 UTC.";
      this.trackRenderer.resetCamera();
      this.startIdleLoop();
    } else {
      this.theaterOpen = true;
      theater.classList.remove('hidden');
      toggleTheaterBtn.classList.add('hidden');
      pickStage.classList.add('hidden');
      waitingStage.classList.remove('hidden');
      resultsStage.classList.remove('hidden');

      this.renderTicketStub();
      this.renderToteBoard();

      hudDot.className = 'hud-dot live';
      hudTitle.textContent = `DAY ${String(this.todayData.day).padStart(2, '0')} · OFFICIAL RESULT`;
      watchBtn.textContent = 'Watch Official Race';
      this.showFinalResults(false);
    }

    document.querySelectorAll<HTMLButtonElement>('.stage-chip').forEach((chip) => {
      chip.classList.toggle('active', chip.getAttribute('data-stage') === nextStage);
    });
  }

  private renderMastheadAndConditions() {
    const dayStr = String(this.todayData.day).padStart(2, '0');
    document.getElementById('race-day-badge')!.textContent = `DAY ${dayStr}`;
    const ticketDay = document.getElementById('ticket-day');
    if (ticketDay) ticketDay.textContent = dayStr;

    const { track, dist, crowd } = this.todayData.conditions;
    const trackWord = track === 'muddy' ? 'Muddy' : 'Dry';
    const crowdWord = crowd === 'loud' ? 'Loud crowd in the stands.' : 'Quiet crowd in the stands.';
    document.getElementById('cond-sentence')!.textContent = `${trackWord} ${dist} today. ${crowdWord}`;

    const condIcon = document.getElementById('cond-icon');
    if (condIcon) condIcon.innerHTML = track === 'muddy' ? ICONS.muddy : ICONS.dry;

    const btnTrack = document.getElementById('btn-toggle-track');
    const btnCrowd = document.getElementById('btn-toggle-crowd');
    if (btnTrack) btnTrack.textContent = track === 'muddy' ? 'Muddy' : 'Dry';
    if (btnCrowd) btnCrowd.textContent = crowd === 'loud' ? 'Loud' : 'Quiet';

    if (this.leaderboardData.me) {
      document.getElementById('user-points')!.textContent = `${this.leaderboardData.me.points} pts`;
      const rankMeta = document.getElementById('my-rank-meta');
      if (rankMeta) rankMeta.textContent = `Your rank: #${this.leaderboardData.me.rank}`;
    }
  }

  private startCountdown() {
    const condTimer = document.getElementById('cond-timer');
    const theaterTimer = document.getElementById('theater-timer');

    const update = () => {
      const now = Date.now();
      const nextUtcMidnight = Date.UTC(
        new Date(now).getUTCFullYear(),
        new Date(now).getUTCMonth(),
        new Date(now).getUTCDate() + 1,
        0,
        0,
        0
      );
      const diffMs = Math.max(0, nextUtcMidnight - now);
      const hrs = Math.floor(diffMs / 3600000);
      const mins = Math.floor((diffMs % 3600000) / 60000);
      const secs = Math.floor((diffMs % 60000) / 1000);
      const pad = (n: number) => String(n).padStart(2, '0');
      const formatted = `${pad(hrs)}:${pad(mins)}:${pad(secs)} UTC`;
      if (condTimer) condTimer.textContent = `Tips close in ${formatted}`;
      if (theaterTimer) theaterTimer.textContent = formatted;
    };

    update();
    if (this.countdownTimer) window.clearInterval(this.countdownTimer);
    this.countdownTimer = window.setInterval(update, 1000);
  }

  private renderSelectorRail() {
    const rail = document.getElementById('selector-rail')!;
    rail.innerHTML = '';

    this.todayData.horses.forEach((horse) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `portrait-tile ${horse.id === this.inspectedId ? 'active' : ''}`;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(horse.id === this.inspectedId));

      const shortName = horse.name.split(' ')[0];
      btn.innerHTML = `
        <canvas class="tile-canvas" aria-hidden="true"></canvas>
        <span class="tile-name">${shortName}</span>
      `;

      const canvas = btn.querySelector('.tile-canvas') as HTMLCanvasElement;
      renderHorsePortraitToCanvas(canvas, horse.id, 2);

      btn.addEventListener('click', () => {
        this.inspectedId = horse.id;
        if (this.bellTargetId === horse.id) {
          const other = this.todayData.horses.find((h) => h.id !== horse.id);
          this.bellTargetId = other ? other.id : null;
        }
        this.trackRenderer.setTipHorse(horse.id);
        this.renderSelectorRail();
        this.renderSpotlightCard();
      });

      rail.appendChild(btn);
    });
  }

  private renderPips(value: number): string {
    let html = '';
    for (let i = 1; i <= 5; i++) {
      html += `<span class="pip ${i <= value ? 'filled' : ''}"></span>`;
    }
    return html;
  }

  private renderSpotlightCard() {
    const horse = this.todayData.horses.find((h) => h.id === this.inspectedId) || this.todayData.horses[0];
    const isMuddy = this.todayData.conditions.track === 'muddy';
    const isLoud = this.todayData.conditions.crowd === 'loud';

    const silkBar = document.getElementById('spotlight-silk-bar')!;
    silkBar.style.backgroundImage = getHorseSilkStripCss(horse.id);

    const portrait = document.getElementById('spotlight-portrait') as HTMLCanvasElement;
    renderHorsePortraitToCanvas(portrait, horse.id, 3);

    document.getElementById('spot-lane')!.textContent = `LANE ${horse.id}`;
    document.getElementById('spot-name')!.textContent = horse.name;

    const formEl = document.getElementById('spot-form')!;
    formEl.innerHTML = horse.form
      .map((pos) => `<span class="form-pill ${pos === 1 ? 'win' : ''}">#${pos}</span>`)
      .join('');

    // Natural human-language matchup note
    const noteEl = document.getElementById('spot-weather-note')!;
    noteEl.className = 'spot-weather-note';
    if (isMuddy && horse.mud === 'loves') {
      noteEl.textContent = 'Thrives on today\'s muddy track.';
      noteEl.classList.add('good');
    } else if (isMuddy && horse.mud === 'hates') {
      noteEl.textContent = 'Struggles in deep mud today.';
      noteEl.classList.add('warn');
    } else if (isLoud && horse.nerves === 'nervous') {
      noteEl.textContent = 'Prone to stumbling in loud crowds.';
      noteEl.classList.add('warn');
    } else if (this.todayData.conditions.dist === 'marathon' && horse.stamina >= 4) {
      noteEl.textContent = 'Built for today\'s marathon finish.';
      noteEl.classList.add('good');
    } else {
      noteEl.textContent = 'Steady runner under today\'s conditions.';
    }

    document.getElementById('spot-speed-num')!.textContent = `${horse.speed}/5`;
    document.getElementById('spot-speed-pips')!.innerHTML = this.renderPips(horse.speed);
    document.getElementById('spot-stamina-num')!.textContent = `${horse.stamina}/5`;
    document.getElementById('spot-stamina-pips')!.innerHTML = this.renderPips(horse.stamina);

    const mudBox = document.getElementById('spot-mud-box')!;
    const mudVal = document.getElementById('spot-mud-val')!;
    mudBox.className = 'spot-trait-box';
    if (horse.mud === 'loves') {
      mudVal.textContent = 'Loves mud';
      if (isMuddy) mudBox.classList.add('good');
    } else if (horse.mud === 'hates') {
      mudVal.textContent = 'Hates mud';
      if (isMuddy) mudBox.classList.add('warn');
    } else {
      mudVal.textContent = 'Neutral';
    }

    const nervesBox = document.getElementById('spot-nerves-box')!;
    const nervesVal = document.getElementById('spot-nerves-val')!;
    nervesBox.className = 'spot-trait-box';
    nervesVal.textContent = horse.nerves === 'nervous' ? 'Nervous' : 'Calm';
    if (isLoud && horse.nerves === 'nervous') nervesBox.classList.add('warn');

    this.refreshActionControls();
  }

  private refreshActionControls() {
    const horse = this.todayData.horses.find((h) => h.id === this.inspectedId) || this.todayData.horses[0];
    const carrotBtn = document.getElementById('btn-carrot')!;
    const bellBtn = document.getElementById('btn-bell')!;
    const hintEl = document.getElementById('action-hint')!;
    const bellRow = document.getElementById('bell-target-row')!;
    const bellChips = document.getElementById('bell-target-chips')!;
    const lockBtn = document.getElementById('btn-lock-in')!;

    carrotBtn.classList.toggle('active', this.actionKind === 'carrot');
    bellBtn.classList.toggle('active', this.actionKind === 'bell');

    if (this.actionKind === 'carrot') {
      hintEl.textContent = `+Stamina for ${horse.name}`;
      bellRow.classList.add('hidden');
      lockBtn.textContent = `Lock In ${horse.name} + Carrot`;
    } else if (this.actionKind === 'bell') {
      if (!this.bellTargetId || this.bellTargetId === horse.id) {
        const rival = this.todayData.horses.find((h) => h.id !== horse.id);
        this.bellTargetId = rival ? rival.id : null;
      }
      bellRow.classList.remove('hidden');
      bellChips.innerHTML = '';

      this.todayData.horses
        .filter((h) => h.id !== horse.id)
        .forEach((rival) => {
          const pal = HORSE_PALETTES[rival.id];
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `rival-chip ${this.bellTargetId === rival.id ? 'active' : ''}`;
          chip.innerHTML = `<span class="silk-swatch" style="background:${pal.silk}"></span>#${rival.id} ${rival.name.split(' ')[0]}`;
          chip.addEventListener('click', () => {
            this.bellTargetId = rival.id;
            this.refreshActionControls();
          });
          bellChips.appendChild(chip);
        });

      const target = this.todayData.horses.find((h) => h.id === this.bellTargetId);
      hintEl.textContent = target ? `Bell on #${target.id} ${target.name}` : 'Select a rival';
      lockBtn.textContent = target
        ? `Lock In ${horse.name} + Bell on #${target.id}`
        : `Lock In ${horse.name}`;
    } else {
      hintEl.textContent = 'None selected';
      bellRow.classList.add('hidden');
      lockBtn.textContent = `Lock In Tip: ${horse.name}`;
    }
  }

  private setupSpotlightActions() {
    document.getElementById('btn-carrot')?.addEventListener('click', () => {
      this.actionKind = this.actionKind === 'carrot' ? null : 'carrot';
      this.refreshActionControls();
    });

    document.getElementById('btn-bell')?.addEventListener('click', () => {
      this.actionKind = this.actionKind === 'bell' ? null : 'bell';
      this.refreshActionControls();
    });

    document.getElementById('btn-lock-in')?.addEventListener('click', async () => {
      const tipPayload: { horseId: number; action?: { kind: 'carrot' | 'bell'; horseId: number } } = {
        horseId: this.inspectedId,
      };
      if (this.actionKind === 'carrot') {
        tipPayload.action = { kind: 'carrot', horseId: this.inspectedId };
      } else if (this.actionKind === 'bell' && this.bellTargetId) {
        tipPayload.action = { kind: 'bell', horseId: this.bellTargetId };
      }

      await submitTip(tipPayload);
      this.lockedTip = tipPayload;
      this.trackRenderer.setTipHorse(this.inspectedId);
      this.setStage('waiting');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    const shareBtn = document.getElementById('btn-share-result');
    shareBtn?.addEventListener('click', () => {
      const confirmed = confirm(
        'Post your score as a comment reply under the official results sticky using your Reddit username u/Trickstreet955?'
      );
      if (confirmed) {
        shareBtn.textContent = 'Shared to post comments';
        shareBtn.setAttribute('disabled', 'true');
      }
    });
  }

  private renderTicketStub() {
    const pickEl = document.getElementById('ticket-pick')!;
    const payoffEl = document.getElementById('ticket-payoff')!;
    const tip = this.lockedTip ?? { horseId: this.inspectedId };
    const horse = this.todayData.horses.find((h) => h.id === tip.horseId) || this.todayData.horses[0];
    const idx = this.todayData.horses.findIndex((h) => h.id === horse.id);
    const share = this.crowdData.share[idx] ?? 0.2;
    const payoff = Math.round(10 + 100 * (1 - share));

    let extra = '';
    if (tip.action?.kind === 'carrot') extra = ' + Carrot';
    else if (tip.action?.kind === 'bell') {
      const rival = this.todayData.horses.find((h) => h.id === tip.action?.horseId);
      extra = rival ? ` + Bell on #${rival.id} ${rival.name}` : '';
    }

    pickEl.textContent = `You backed #${horse.id} ${horse.name}${extra}.`;
    payoffEl.textContent = `If wins: +${payoff} pts`;
  }

  private renderToteBoard() {
    const container = document.getElementById('tote-rows')!;
    container.innerHTML = '';
    document.getElementById('crowd-total-players')!.textContent = `${this.crowdData.players} tipsters`;
    const myPick = this.lockedTip?.horseId ?? this.inspectedId;

    this.todayData.horses.forEach((horse, idx) => {
      const share = this.crowdData.share[idx] || 0;
      const sharePct = Math.round(share * 100);
      const payoff = Math.round(10 + 100 * (1 - share));
      const pal = HORSE_PALETTES[horse.id];

      const row = document.createElement('div');
      row.className = `tote-row ${myPick === horse.id ? 'my-pick' : ''}`;
      row.innerHTML = `
        <div class="tote-row-top">
          <div class="tote-horse">
            <span class="silk-swatch" style="background:${pal.silk}"></span>
            <b>#${horse.id} ${horse.name}</b>
          </div>
          <span class="tote-stats">${sharePct}% picked · +${payoff} pts if wins</span>
        </div>
        <div class="tote-bar-track">
          <div class="tote-bar-fill" style="width:${sharePct}%; background:${pal.silk};"></div>
        </div>
        <div class="tote-actions">
          <span class="meta-chip">${ICONS.carrot} ${this.crowdData.carrots[idx]} carrots</span>
          <span class="meta-chip">${ICONS.bell} ${this.crowdData.bells[idx]} bells</span>
        </div>
      `;
      container.appendChild(row);
    });
  }

  private setupTheaterControls() {
    const theater = document.getElementById('track-theater')!;
    const toggleBtn = document.getElementById('btn-toggle-theater')!;
    const btnTrack = document.getElementById('btn-toggle-track') as HTMLButtonElement | null;
    const btnCrowd = document.getElementById('btn-toggle-crowd') as HTMLButtonElement | null;
    const btnWatch = document.getElementById('btn-watch-replay')!;
    const btnSkip = document.getElementById('btn-skip-race')!;

    toggleBtn.addEventListener('click', () => {
      this.theaterOpen = !this.theaterOpen;
      theater.classList.toggle('hidden', !this.theaterOpen);
      toggleBtn.classList.toggle('active', this.theaterOpen);
      toggleBtn.textContent = this.theaterOpen ? 'Hide Track' : "Yesterday's Race";
      if (this.theaterOpen) {
        this.startIdleLoop();
      } else {
        this.stopActiveRace();
      }
    });

    const rebuildWeather = async () => {
      this.stopActiveRace();
      this.hasFinishedReplay = false;
      this.trackRenderer = new RaceTrackRenderer(
        this.todayData.horses,
        this.todayData.conditions,
        this.todayData.day
      );
      this.trackRenderer.setTipHorse(this.lockedTip?.horseId ?? this.inspectedId);
      const res = await fetchResult(this.todayData.day, this.todayData, this.crowdData);
      if (res) this.resultData = res;
      this.renderMastheadAndConditions();
      this.renderSpotlightCard();
      this.startIdleLoop();
    };

    btnTrack?.addEventListener('click', async () => {
      if (this.isRacing) return;
      this.todayData.conditions.track = this.todayData.conditions.track === 'muddy' ? 'dry' : 'muddy';
      await rebuildWeather();
    });

    btnCrowd?.addEventListener('click', async () => {
      if (this.isRacing) return;
      this.todayData.conditions.crowd = this.todayData.conditions.crowd === 'loud' ? 'quiet' : 'loud';
      await rebuildWeather();
    });

    btnWatch.addEventListener('click', () => this.startRaceReplay());
    btnSkip.addEventListener('click', () => this.showFinalResults(true));
  }

  private startRaceReplay() {
    if (this.isRacing) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      this.showFinalResults(true);
      return;
    }

    this.isRacing = true;
    this.hasFinishedReplay = false;
    this.stumbleUntil = {};
    this.trackRenderer.resetCamera();

    const btnWatch = document.getElementById('btn-watch-replay') as HTMLButtonElement;
    const btnSkip = document.getElementById('btn-skip-race')!;
    const commBadge = document.getElementById('comm-badge')!;
    const commText = document.getElementById('commentary-text')!;
    const hudDot = document.getElementById('hud-dot')!;
    const orderStrip = document.getElementById('live-order-strip')!;
    const timer = document.getElementById('theater-timer')!;

    btnWatch.disabled = true;
    btnSkip.classList.remove('hidden');
    hudDot.className = 'hud-dot live';
    commBadge.textContent = 'LIVE CALL';
    commText.textContent = "The gates burst open and they're off!";
    timer.classList.add('hidden');
    orderStrip.classList.remove('hidden');

    let frameIdx = 0;
    const frames = this.resultData.frames;
    const eventsByTick = new Map<number, string>();
    for (const ev of this.resultData.events) {
      eventsByTick.set(ev.t, ev.text);
      if (ev.text.includes('stumbles')) {
        const stumbled = this.todayData.horses.find((h) => ev.text.startsWith(h.name));
        if (stumbled) this.stumbleUntil[stumbled.id] = ev.t + 12;
      }
    }

    const winnerId = this.resultData.order[0];

    this.raceTimer = window.setInterval(() => {
      if (frameIdx >= frames.length) {
        this.showFinalResults(true);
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

      if (frameIdx % 6 === 0) {
        const ranked = this.todayData.horses
          .map((h, i) => ({ id: h.id, pos: currentPositions[i] || 0 }))
          .sort((a, b) => b.pos - a.pos)
          .slice(0, 4);
        orderStrip.innerHTML = ranked
          .map((item) => {
            const pal = HORSE_PALETTES[item.id];
            return `<span class="order-chip" style="background:${pal.silk}">#${item.id}</span>`;
          })
          .join('');
      }

      const call = eventsByTick.get(frameIdx);
      if (call) commText.textContent = call;
      frameIdx++;
    }, 33);
  }

  private showFinalResults(revealCard: boolean) {
    this.stopActiveRace();
    this.hasFinishedReplay = true;

    const finalPositions =
      this.resultData.frames[this.resultData.frames.length - 1] || [1000, 1000, 1000, 1000, 1000, 1000];
    const winnerId = this.resultData.order[0];
    const winner = this.todayData.horses.find((h) => h.id === winnerId) || this.todayData.horses[0];
    const winnerPal = HORSE_PALETTES[winner.id];

    this.trackRenderer.render(this.canvasCtx, finalPositions, this.resultData.frames.length, {
      isRacing: false,
      finished: true,
      winnerId,
    });

    document.getElementById('comm-badge')!.textContent = 'FINISH';
    document.getElementById('commentary-text')!.textContent = `${winner.name} wins ${this.resultData.margin}!`;
    document.getElementById('btn-watch-replay')!.textContent = 'Watch Again';

    const resultsCard = document.getElementById('stage-results')!;
    const winnerPortrait = document.getElementById('winner-portrait') as HTMLCanvasElement;
    renderHorsePortraitToCanvas(winnerPortrait, winner.id, 2);
    document.getElementById('winner-rosette')!.innerHTML = getWinnerRosetteSvg(
      winnerPal.silk,
      winnerPal.silkAccent
    );
    document.getElementById('result-winner-headline')!.textContent = `${winner.name} wins`;
    document.getElementById('result-margin')!.textContent = `Won ${this.resultData.margin}`;

    const yourScoreEl = document.getElementById('result-your-score')!;
    const tippedId = this.lockedTip?.horseId ?? this.inspectedId;
    const placeIdx = this.resultData.order.indexOf(tippedId);
    const horse = this.todayData.horses.find((h) => h.id === tippedId);
    const hIdx = this.todayData.horses.findIndex((h) => h.id === tippedId);
    const share = this.crowdData.share[hIdx] ?? 0.2;
    const pts =
      placeIdx === 0
        ? Math.round(10 + 100 * (1 - share))
        : placeIdx === 1
        ? 20
        : placeIdx === 2
        ? 10
        : 0;
    yourScoreEl.textContent = `Your tip (#${tippedId} ${horse?.name}) finished #${placeIdx + 1}: +${pts} pts`;
    yourScoreEl.classList.remove('hidden');

    document.getElementById('results-order')!.innerHTML = this.resultData.order
      .map((id, idx) => {
        const h = this.todayData.horses.find((item) => item.id === id);
        const pal = HORSE_PALETTES[id];
        const sIdx = this.todayData.horses.findIndex((item) => item.id === id);
        const sh = this.crowdData.share[sIdx] ?? 0.2;
        const p =
          idx === 0 ? `+${Math.round(10 + 100 * (1 - sh))} pts` : idx === 1 ? '+20 pts' : idx === 2 ? '+10 pts' : '0 pts';
        return `
          <div class="order-row">
            <span class="order-horse">
              <span class="silk-swatch" style="background:${pal.silk}"></span>
              <b>${idx + 1}.</b> #${id} ${h?.name}
            </span>
            <span class="order-pts">${p}</span>
          </div>
        `;
      })
      .join('');

    if (revealCard || this.stage === 'finished') {
      resultsCard.classList.remove('hidden');
    }
  }

  private renderStandings() {
    const tbody = document.querySelector('#leaderboard-table tbody')!;
    tbody.innerHTML = '';

    this.leaderboardData.season.forEach((entry, idx) => {
      const isMe = entry.user === 'Trickstreet955';
      const row = document.createElement('tr');
      if (isMe) row.className = 'me-row';
      row.innerHTML = `
        <td>${idx + 1}</td>
        <td>u/${entry.user}${isMe ? ' (you)' : ''}</td>
        <td>${entry.winners}</td>
        <td class="num-col">${entry.points}</td>
      `;
      tbody.appendChild(row);
    });

    const horseBody = document.querySelector('#horse-standings-table tbody')!;
    horseBody.innerHTML = '';

    this.leaderboardData.horses.forEach((rec) => {
      const horse = this.todayData.horses.find((h) => h.id === rec.horseId);
      const pal = HORSE_PALETTES[rec.horseId];
      if (!horse) return;
      const row = document.createElement('tr');
      row.innerHTML = `
        <td>
          <span class="order-horse">
            <span class="silk-swatch" style="background:${pal.silk}"></span>
            #${horse.id} ${horse.name}
          </span>
        </td>
        <td class="num-col">${rec.wins}</td>
        <td class="num-col">${rec.top3}</td>
      `;
      horseBody.appendChild(row);
    });
  }

  private setupMockStageSwitcher() {
    document.querySelectorAll<HTMLButtonElement>('.stage-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const target = chip.getAttribute('data-stage') as Stage | null;
        if (!target) return;
        document.querySelector<HTMLButtonElement>('[data-tab="today"]')?.click();
        this.setStage(target);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }
}

const app = new SpotlightDerby();
app.init();
