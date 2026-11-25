import type { RaceCard, CrowdView, RaceResult, Leaderboard, Tip } from '../shared/types.js';
import { fetchToday, submitTip, fetchCrowd, fetchResult, fetchLeaderboard } from './api.js';
import { renderHorsePortraitToCanvas, HORSE_PALETTES } from './sprites/horses.js';
import { RaceTrackRenderer } from './sprites/track.js';
import {
  getSignatureRibbonCss,
  getHorseSilkStripCss,
  getTicketStubCss,
  getWinnerRosetteSvg,
  getBackgroundPatternCss,
} from './sprites/patterns.js';
import { ICONS } from './sprites/icons.js';
import { spawnElementPixelBurst, launchVictoryConfetti, animateCounter } from './fx.js';
import { sound } from './sound.js';

type ScreenId = 'intro' | 'paddock' | 'race' | 'results';

const SCREEN_ORDER: ScreenId[] = ['intro', 'paddock', 'race', 'results'];
const STORAGE_THEME_KEY = 'daily_derby_theme_v1';
const STORAGE_SKIP_INTRO_KEY = 'daily_derby_skip_intro_v1';

class DerbyApp {
  private todayData!: RaceCard;
  private crowdData!: CrowdView;
  private resultData!: RaceResult;
  private leaderboardData!: Leaderboard;

  private currentScreen: ScreenId = 'intro';
  private selectedHorseId = 1;
  private actionKind: 'carrot' | 'bell' | null = null;
  private bellTargetId: number | null = null;
  private lockedTip: Tip | null = null;
  private userBasePoints = 290;

  private trackRenderer!: RaceTrackRenderer;
  private canvasCtx!: CanvasRenderingContext2D;
  private raceTimer: number | null = null;
  private idleTimer: number | null = null;
  private countdownInterval: number | null = null;
  private idleTick = 0;
  private remainingCountdownSeconds = 12 * 60;
  private isRacing = false;
  private lastLeaderId: number | null = null;
  private stumbleUntil: Record<number, number> = {};

  async init() {
    this.startLoaderAnimation();
    this.applyPatternsAndIcons();
    this.setupTheme();
    this.setupSoundToggle();
    await this.loadData();
    this.setupCanvasRenderer();
    this.populateMasthead();
    this.setupNavigation();
    this.buildPortraitRail();
    this.setupPaddockActions();

    // Smoothly lift loading curtain after brief intentional beat
    window.setTimeout(() => {
      document.getElementById('loading-curtain')?.classList.add('done');
    }, 320);

    const skipIntro = localStorage.getItem(STORAGE_SKIP_INTRO_KEY) === 'true';
    if (this.todayData.status === 'finished') {
      this.showScreen('results');
    } else if (this.todayData.myTip) {
      this.lockedTip = this.todayData.myTip;
      this.selectedHorseId = this.todayData.myTip.horseId;
      this.showScreen('race', { autoStartRace: false });
    } else if (skipIntro) {
      this.showScreen('paddock');
    } else {
      this.showScreen('intro');
    }
  }

  private startLoaderAnimation() {
    const loaderCanvas = document.getElementById('loader-horse-canvas') as HTMLCanvasElement | null;
    if (loaderCanvas) {
      renderHorsePortraitToCanvas(loaderCanvas, 1, 2);
    }
  }

  /* ------------------------------------------------------------------------
     HANDCRAFTED PATTERNS & PIXEL ICONS
     ------------------------------------------------------------------------ */
  private applyPatternsAndIcons() {
    const bgLayer = document.getElementById('bg-pattern-layer');
    if (bgLayer) bgLayer.style.backgroundImage = getBackgroundPatternCss();

    const ribbonCss = getSignatureRibbonCss();
    const topRibbon = document.getElementById('turf-ribbon');
    const introBar = document.getElementById('intro-ribbon-bar');
    if (topRibbon) topRibbon.style.backgroundImage = ribbonCss;
    if (introBar) introBar.style.backgroundImage = ribbonCss;

    const ticketEdge = document.getElementById('ticket-pattern-edge');
    if (ticketEdge) ticketEdge.style.backgroundImage = getTicketStubCss();

    const iconCarrot = document.getElementById('icon-carrot');
    const iconBell = document.getElementById('icon-bell');
    const introCarrot = document.getElementById('intro-carrot-icon');
    const introBell = document.getElementById('intro-bell-icon');
    if (iconCarrot) iconCarrot.innerHTML = ICONS.carrot;
    if (iconBell) iconBell.innerHTML = ICONS.bell;
    if (introCarrot) introCarrot.innerHTML = ICONS.carrot;
    if (introBell) introBell.innerHTML = ICONS.bell;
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
     THEME MANAGEMENT (Warm Paper Light <-> Turf Club Dark)
     ------------------------------------------------------------------------ */
  private setupTheme() {
    const btn = document.getElementById('btn-theme-toggle');
    const label = document.getElementById('theme-label');
    const icon = document.getElementById('theme-icon');
    const saved = localStorage.getItem(STORAGE_THEME_KEY);

    const apply = (isDark: boolean) => {
      if (isDark) {
        document.documentElement.setAttribute('data-theme', 'dark');
        if (label) label.textContent = 'PAPER';
        if (icon) icon.innerHTML = ICONS.sun;
        btn?.setAttribute('aria-pressed', 'true');
      } else {
        document.documentElement.removeAttribute('data-theme');
        if (label) label.textContent = 'TURF';
        if (icon) icon.innerHTML = ICONS.moon;
        btn?.setAttribute('aria-pressed', 'false');
      }
    };

    apply(saved === 'dark');

    btn?.addEventListener('click', () => {
      sound.playSwitchClick();
      const nextDark = document.documentElement.getAttribute('data-theme') !== 'dark';
      btn.classList.remove('spinning');
      void btn.offsetWidth;
      btn.classList.add('spinning');
      apply(nextDark);
      localStorage.setItem(STORAGE_THEME_KEY, nextDark ? 'dark' : 'light');
      window.setTimeout(() => btn.classList.remove('spinning'), 360);
    });
  }

  private setupSoundToggle() {
    const btn = document.getElementById('btn-sound-toggle');
    const icon = document.getElementById('sound-icon');

    const refresh = (muted: boolean) => {
      if (icon) icon.innerHTML = muted ? ICONS.soundOff : ICONS.soundOn;
      btn?.classList.toggle('muted', muted);
      btn?.setAttribute('aria-pressed', String(muted));
      btn?.setAttribute('title', muted ? 'Sound muted (click to unmute)' : 'Sound on (click to mute)');
    };

    refresh(sound.isMuted());

    btn?.addEventListener('click', () => {
      const nextMuted = sound.toggleMute();
      refresh(nextMuted);
    });
  }

  /* ------------------------------------------------------------------------
     MASTHEAD
     ------------------------------------------------------------------------ */
  private populateMasthead() {
    const dayEl = document.getElementById('masthead-day');
    const weatherIcon = document.getElementById('masthead-weather-icon');
    const weatherText = document.getElementById('masthead-weather-text');
    const introLead = document.getElementById('intro-condition-lead');

    const dayStr = String(this.todayData.day).padStart(2, '0');
    if (dayEl) dayEl.textContent = `DAY ${dayStr}`;

    const { track, dist, crowd } = this.todayData.conditions;
    const trackLabel = track === 'muddy' ? 'Muddy' : 'Dry';
    const distLabel = dist.charAt(0).toUpperCase() + dist.slice(1);
    if (weatherIcon) weatherIcon.innerHTML = track === 'muddy' ? ICONS.muddy : ICONS.dry;
    if (weatherText) weatherText.textContent = `${trackLabel} ${distLabel}`;

    if (introLead) {
      const crowdText = crowd === 'loud' ? 'Loud crowd packing the stands.' : 'Quiet crowd in the stands.';
      introLead.textContent = `${trackLabel} ${dist} today. ${crowdText}`;
    }
  }

  /* ------------------------------------------------------------------------
     DIRECTIONAL SCREEN CONTROLLER
     ------------------------------------------------------------------------ */
  private showScreen(screenId: ScreenId, opts: { autoStartRace?: boolean } = {}) {
    const prevIdx = SCREEN_ORDER.indexOf(this.currentScreen);
    const nextIdx = SCREEN_ORDER.indexOf(screenId);
    const movingForward = nextIdx >= prevIdx;

    const prevEl = document.getElementById(`screen-${this.currentScreen}`);
    const nextEl = document.getElementById(`screen-${screenId}`);

    document.querySelectorAll<HTMLElement>('.game-screen').forEach((el) => {
      el.classList.remove('active', 'exit-left', 'exit-right');
    });

    if (prevEl && prevEl !== nextEl) {
      prevEl.classList.add(movingForward ? 'exit-left' : 'exit-right');
    }

    this.currentScreen = screenId;
    if (nextEl) {
      // Trigger directional slide-in from the opposite side
      nextEl.classList.add(movingForward ? 'exit-right' : 'exit-left');
      void nextEl.offsetWidth;
      nextEl.classList.remove('exit-right', 'exit-left');
      nextEl.classList.add('active');
    }

    // Cleanup timers from previous screen
    this.stopActiveRace();
    this.stopIdleLoop();
    this.stopCountdownLoop();
    if (screenId !== 'race') {
      sound.stopAllAmbience();
    }

    if (screenId === 'paddock') {
      this.renderSpotlightHero(true);
    } else if (screenId === 'race') {
      if (opts.autoStartRace) {
        this.startLiveRace();
      } else {
        this.enterPreRaceGatesState();
      }
    } else if (screenId === 'results') {
      this.renderOfficialResults();
    }
  }

  private setupNavigation() {
    const chkSkip = document.getElementById('chk-skip-intro') as HTMLInputElement | null;
    document.getElementById('btn-enter-paddock')?.addEventListener('click', () => {
      sound.playButtonTap();
      if (chkSkip?.checked) {
        localStorage.setItem(STORAGE_SKIP_INTRO_KEY, 'true');
      }
      this.showScreen('paddock');
    });

    document.getElementById('btn-back-to-rules')?.addEventListener('click', () => {
      sound.playButtonTap();
      this.showScreen('intro');
    });

    document.getElementById('btn-change-tip')?.addEventListener('click', () => {
      sound.playButtonTap();
      this.showScreen('paddock');
    });

    document.getElementById('btn-start-race-now')?.addEventListener('click', () => {
      this.startLiveRace();
    });

    document.getElementById('btn-skip-to-finish')?.addEventListener('click', () => {
      sound.stopGallop();
      sound.stopAllAmbience();
      sound.playPhotoShutter();
      this.showScreen('results');
    });

    document.getElementById('btn-replay-race')?.addEventListener('click', () => {
      this.showScreen('race', { autoStartRace: true });
    });

    document.getElementById('btn-new-pick')?.addEventListener('click', () => {
      sound.playButtonTap();
      this.showScreen('paddock');
    });

    document.getElementById('btn-share-reddit')?.addEventListener('click', () => {
      sound.playSwitchClick();
      this.shareResultToClipboard();
    });
  }

  /* ------------------------------------------------------------------------
     SCREEN 2: 6-PORTRAIT RAIL + ANIMATED SPOTLIGHT CARD
     ------------------------------------------------------------------------ */
  private buildPortraitRail() {
    const rail = document.getElementById('selector-rail');
    if (!rail) return;
    rail.innerHTML = '';

    this.todayData.horses.forEach((horse) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = `portrait-tile ${horse.id === this.selectedHorseId ? 'active' : ''}`;
      tile.setAttribute('role', 'tab');
      tile.setAttribute('aria-selected', String(horse.id === this.selectedHorseId));

      const canvas = document.createElement('canvas');
      canvas.className = 'tile-canvas';
      renderHorsePortraitToCanvas(canvas, horse.id, 2);

      const label = document.createElement('span');
      label.className = 'tile-name';
      label.textContent = horse.name.split(' ')[0];

      tile.appendChild(canvas);
      tile.appendChild(label);

      tile.addEventListener('click', () => {
        if (this.selectedHorseId === horse.id) return;
        sound.playCardFlip();
        this.selectedHorseId = horse.id;
        if (this.bellTargetId === horse.id) {
          const other = this.todayData.horses.find((h) => h.id !== horse.id);
          this.bellTargetId = other ? other.id : null;
        }
        rail.querySelectorAll('.portrait-tile').forEach((t, idx) => {
          const isAct = this.todayData.horses[idx].id === horse.id;
          t.classList.toggle('active', isAct);
          t.setAttribute('aria-selected', String(isAct));
        });
        this.renderSpotlightHero(true);
      });

      rail.appendChild(tile);
    });
  }

  private setupPaddockActions() {
    const btnCarrot = document.getElementById('btn-carrot');
    const btnBell = document.getElementById('btn-bell');
    const btnLock = document.getElementById('btn-lock-tip');

    btnCarrot?.addEventListener('click', () => {
      const activating = this.actionKind !== 'carrot';
      this.actionKind = activating ? 'carrot' : null;
      this.bellTargetId = null;
      this.refreshActionButtons();

      if (activating && btnCarrot) {
        sound.playCarrotCrunch();
        this.retriggerClass(btnCarrot, 'anim-carrot');
        spawnElementPixelBurst(btnCarrot, ['#E37E32', '#D96B27', '#3F6B3A', '#FAF6EC'], 10);
      } else {
        sound.playSwitchClick();
      }
    });

    btnBell?.addEventListener('click', () => {
      const activating = this.actionKind !== 'bell';
      this.actionKind = activating ? 'bell' : null;
      if (activating) {
        const defaultRival = this.todayData.horses.find((h) => h.id !== this.selectedHorseId);
        this.bellTargetId = defaultRival ? defaultRival.id : null;
      } else {
        this.bellTargetId = null;
      }
      this.refreshActionButtons();

      if (activating && btnBell) {
        sound.playBrassBell();
        this.retriggerClass(btnBell, 'anim-bell');
        spawnElementPixelBurst(btnBell, ['#DFB04C', '#C9962B', '#FAF6EC'], 8);
      } else {
        sound.playSwitchClick();
      }
    });

    btnLock?.addEventListener('click', async () => {
      await this.confirmAndLockTip();
    });
  }

  private renderSpotlightHero(animate = false) {
    const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
    if (!horse) return;

    const silkBar = document.getElementById('spotlight-silk-bar');
    if (silkBar) {
      silkBar.style.backgroundImage = getHorseSilkStripCss(horse.id);
      if (animate) this.retriggerClass(silkBar, 'anim-wipe');
    }

    const pedestal = document.getElementById('portrait-pedestal');
    const heroCanvas = document.getElementById('hero-portrait') as HTMLCanvasElement | null;
    if (heroCanvas) renderHorsePortraitToCanvas(heroCanvas, horse.id, 3);
    if (pedestal && animate) this.retriggerClass(pedestal, 'anim-pop');

    const laneEl = document.getElementById('hero-lane');
    const nameEl = document.getElementById('hero-name');
    const formEl = document.getElementById('hero-form');
    const weatherNote = document.getElementById('hero-weather-note');
    const speedPips = document.getElementById('hero-speed-pips');
    const speedNum = document.getElementById('hero-speed-num');
    const staminaPips = document.getElementById('hero-stamina-pips');
    const staminaNum = document.getElementById('hero-stamina-num');
    const mudBox = document.getElementById('hero-mud-box');
    const mudVal = document.getElementById('hero-mud-val');
    const nervesBox = document.getElementById('hero-nerves-box');
    const nervesVal = document.getElementById('hero-nerves-val');

    if (laneEl) laneEl.textContent = `#${horse.id}`;
    if (nameEl) nameEl.textContent = horse.name;
    if (formEl) {
      formEl.innerHTML = horse.form
        .map((pos, idx) => `<span class="form-stamp ${pos === 1 ? 'win' : ''}" style="--i:${idx}">${pos}</span>`)
        .join('');
    }

    const isMuddy = this.todayData.conditions.track === 'muddy';
    if (weatherNote) {
      if (isMuddy && horse.mud === 'loves') {
        weatherNote.textContent = "Thrives on today's muddy track";
        weatherNote.className = 'spot-weather-note good';
      } else if (isMuddy && horse.mud === 'hates') {
        weatherNote.textContent = "Struggles on today's muddy track";
        weatherNote.className = 'spot-weather-note warn';
      } else {
        weatherNote.textContent = horse.nerves === 'calm' ? 'Steady composure in tight finishes' : 'Fast starter, sensitive to noise';
        weatherNote.className = 'spot-weather-note';
      }
    }

    if (speedPips) speedPips.innerHTML = this.renderPips(horse.speed);
    if (speedNum) speedNum.textContent = `${horse.speed}/5`;
    if (staminaPips) staminaPips.innerHTML = this.renderPips(horse.stamina);
    if (staminaNum) staminaNum.textContent = `${horse.stamina}/5`;

    if (mudBox && mudVal) {
      mudVal.textContent = horse.mud.charAt(0).toUpperCase() + horse.mud.slice(1);
      mudBox.className = `spot-trait-box ${horse.mud === 'loves' ? 'good' : horse.mud === 'hates' ? 'warn' : ''}`;
    }

    if (nervesBox && nervesVal) {
      nervesVal.textContent = horse.nerves.charAt(0).toUpperCase() + horse.nerves.slice(1);
      nervesBox.className = `spot-trait-box ${horse.nerves === 'nervous' ? 'warn' : ''}`;
    }

    this.refreshActionButtons();
  }

  private refreshActionButtons() {
    const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
    if (!horse) return;

    const btnCarrot = document.getElementById('btn-carrot');
    const btnBell = document.getElementById('btn-bell');
    const labelCarrot = document.getElementById('label-carrot');
    const bellRow = document.getElementById('bell-target-row');
    const bellChips = document.getElementById('bell-target-chips');
    const btnLock = document.getElementById('btn-lock-tip');

    btnCarrot?.classList.toggle('active', this.actionKind === 'carrot');
    btnBell?.classList.toggle('active', this.actionKind === 'bell');

    if (labelCarrot) {
      labelCarrot.textContent = `Carrot (${horse.name.split(' ')[0]})`;
    }

    if (this.actionKind === 'bell' && bellRow && bellChips) {
      bellRow.classList.remove('hidden');
      bellChips.innerHTML = '';
      this.todayData.horses
        .filter((h) => h.id !== horse.id)
        .forEach((rival) => {
          const pal = HORSE_PALETTES[rival.id];
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `rival-chip ${this.bellTargetId === rival.id ? 'active' : ''}`;
          chip.innerHTML = `<span class="silk-dot" style="background:${pal.silk}"></span>#${rival.id} ${rival.name.split(' ')[0]}`;
          chip.addEventListener('click', () => {
            sound.playCardFlip();
            this.bellTargetId = rival.id;
            this.refreshActionButtons();
          });
          bellChips.appendChild(chip);
        });
    } else {
      bellRow?.classList.add('hidden');
    }

    if (btnLock) {
      btnLock.textContent = `Back #${horse.id} ${horse.name}`;
    }
  }

  private renderPips(val: number): string {
    let html = '';
    for (let i = 1; i <= 5; i++) {
      html += `<span class="pip ${i <= val ? 'filled' : ''}" style="--i:${i - 1}"></span>`;
    }
    return html;
  }

  private async confirmAndLockTip() {
    const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
    if (!horse) return;

    let actionPayload: { kind: 'carrot' | 'bell'; horseId: number } | undefined;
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
    } catch {
      // Mock fallback
    }

    sound.playTicketStamp();
    this.showToast(`Ticket printed for #${horse.id} ${horse.name}`);
    this.showScreen('race', { autoStartRace: false });
  }

  /* ------------------------------------------------------------------------
     SCREEN 3A: ON-TRACK PRE-RACE WAITING STATE (HORSES IDLING AT GATES)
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

  private enterPreRaceGatesState() {
    this.stopActiveRace();
    this.stopIdleLoop();
    this.stopCountdownLoop();

    const horseId = this.lockedTip?.horseId ?? this.selectedHorseId;
    const horse = this.todayData.horses.find((h) => h.id === horseId) || this.todayData.horses[0];

    // Show compact official ticket strip above the racecourse
    const ticketStrip = document.getElementById('track-ticket-strip');
    const preraceBar = document.getElementById('prerace-controls-bar');
    const liveBar = document.getElementById('live-controls-bar');
    const hudDot = document.getElementById('hud-dot');
    const hudPhase = document.getElementById('hud-phase-label');
    const orderTicker = document.getElementById('hud-order-ticker');
    const postBadge = document.getElementById('hud-post-badge');

    ticketStrip?.classList.remove('hidden');
    preraceBar?.classList.remove('hidden');
    liveBar?.classList.add('hidden');
    orderTicker?.classList.add('hidden');
    postBadge?.classList.remove('hidden');

    if (hudDot) hudDot.className = 'hud-dot locked';
    if (hudPhase) hudPhase.textContent = 'AT THE GATES · POST TIME';

    // Populate ticket details
    const portrait = document.getElementById('ticket-portrait') as HTMLCanvasElement | null;
    if (portrait) renderHorsePortraitToCanvas(portrait, horse.id, 2);

    const nameEl = document.getElementById('ticket-horse-name');
    const payoffEl = document.getElementById('ticket-payoff');
    const tacticIcon = document.getElementById('ticket-tactic-icon');
    const tacticText = document.getElementById('ticket-tactic-text');
    const preraceHint = document.getElementById('prerace-hint');

    if (nameEl) nameEl.textContent = `#${horse.id} ${horse.name}`;

    const share = this.crowdData.share[horse.id - 1] ?? 0.16;
    const estPts = Math.max(25, Math.round(100 * (1 - share)));
    if (payoffEl) payoffEl.textContent = `IF WINS: +${estPts} PTS`;

    if (this.lockedTip?.action?.kind === 'carrot') {
      if (tacticIcon) tacticIcon.innerHTML = ICONS.carrot;
      if (tacticText) tacticText.textContent = 'Carrot (+stamina)';
    } else if (this.lockedTip?.action?.kind === 'bell') {
      const rival = this.todayData.horses.find((h) => h.id === this.lockedTip?.action?.horseId);
      if (tacticIcon) tacticIcon.innerHTML = ICONS.bell;
      if (tacticText) tacticText.textContent = `Bell on #${rival?.id ?? ''}`;
    } else {
      if (tacticIcon) tacticIcon.innerHTML = '';
      if (tacticText) tacticText.textContent = 'No edge';
    }

    if (preraceHint) {
      preraceHint.textContent = `Gates open at 00:00 · ${this.crowdData.players} tipsters`;
    }

    // Start live idle animation of the 6 horses waiting in the starting gates!
    this.trackRenderer.resetCamera();
    this.trackRenderer.setTipHorse(horse.id);
    this.startIdleLoop();

    // Start track weather and crowd murmur ambience
    sound.startTrackAmbience(
      this.todayData.conditions.track === 'muddy',
      this.todayData.conditions.crowd
    );

    // Start live ticking 12:00 countdown right on the track
    this.startCountdownLoop();
  }

  private startIdleLoop() {
    this.stopIdleLoop();
    const draw = () => {
      this.idleTick++;
      this.trackRenderer.render(this.canvasCtx, [0, 0, 0, 0, 0, 0], this.idleTick, {
        isRacing: false,
        finished: false,
      });
    };
    draw();
    this.idleTimer = window.setInterval(draw, 66);
  }

  private stopIdleLoop() {
    if (this.idleTimer) {
      window.clearInterval(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private startCountdownLoop() {
    this.stopCountdownLoop();
    this.updateTimerDisplay(false);

    this.countdownInterval = window.setInterval(() => {
      if (this.remainingCountdownSeconds > 0) {
        this.remainingCountdownSeconds--;
        this.updateTimerDisplay(true);
      } else {
        this.stopCountdownLoop();
        this.startLiveRace();
      }
    }, 1000);
  }

  private stopCountdownLoop() {
    if (this.countdownInterval) {
      window.clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
  }

  private updateTimerDisplay(animateTick: boolean) {
    const mins = Math.floor(this.remainingCountdownSeconds / 60);
    const secs = this.remainingCountdownSeconds % 60;
    const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const bigEl = document.getElementById('big-timer-display');
    const inlineEl = document.getElementById('hud-timer-inline');

    if (inlineEl) inlineEl.textContent = formatted;
    if (bigEl) {
      bigEl.textContent = formatted;
      if (this.remainingCountdownSeconds <= 10) {
        bigEl.classList.add('urgent');
      } else {
        bigEl.classList.remove('urgent');
        if (animateTick) this.retriggerClass(bigEl, 'tick');
      }
    }
  }

  /* ------------------------------------------------------------------------
     SCREEN 3B: LIVE RACE EXECUTION + ARCADE PHYSICS FX
     ------------------------------------------------------------------------ */
  private startLiveRace() {
    this.stopIdleLoop();
    this.stopCountdownLoop();
    this.stopActiveRace();

    this.isRacing = true;
    this.lastLeaderId = null;
    this.stumbleUntil = {};
    this.trackRenderer.resetCamera();
    this.trackRenderer.setTipHorse(this.selectedHorseId);

    // Hide ticket & pre-race timer so the racecourse expands to full height
    document.getElementById('track-ticket-strip')?.classList.add('hidden');
    document.getElementById('prerace-controls-bar')?.classList.add('hidden');
    document.getElementById('live-controls-bar')?.classList.remove('hidden');
    document.getElementById('hud-post-badge')?.classList.add('hidden');
    document.getElementById('hud-order-ticker')?.classList.remove('hidden');

    const theater = document.getElementById('track-theater');
    const hudDot = document.getElementById('hud-dot');
    const hudPhase = document.getElementById('hud-phase-label');
    const commentary = document.getElementById('commentary-text');
    const callBadge = document.getElementById('live-call-badge');
    const orderTicker = document.getElementById('hud-order-ticker');
    const photoFlash = document.getElementById('photo-flash');

    if (hudDot) hudDot.className = 'hud-dot live';
    if (hudPhase) hudPhase.textContent = 'GATES OPEN · FURLONG 1';
    if (commentary) commentary.textContent = "The gates burst open and they're off!";

    // Gate-break micro-shake + bugle call + hoofbeat cadence + live crowd cheer!
    if (theater) this.retriggerClass(theater, 'anim-shake');
    sound.playGateOpenAndBugle();
    sound.startRaceCrowd(this.todayData.conditions.crowd);
    sound.startGallop(this.todayData.conditions.track === 'muddy');
    if (this.todayData.conditions.track === 'muddy') {
      sound.startRain();
    }

    let frameIdx = 0;
    let flashFired = false;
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
        if (hudPhase) hudPhase.textContent = 'PHOTO FINISH';
        if (commentary) commentary.textContent = 'Official finish confirmed at the wire!';
        window.setTimeout(() => {
          this.showScreen('results');
        }, 1050);
        return;
      }

      const currentPositions = frames[frameIdx];
      const anyFinished = currentPositions.some((p) => p >= 1000);

      // Fire Photo Finish Camera Flash + shutter click the exact moment the winner crosses the wire!
      if (anyFinished && !flashFired) {
        flashFired = true;
        sound.stopGallop();
        sound.settleRaceCrowd();
        sound.playPhotoShutter();
        if (photoFlash) this.retriggerClass(photoFlash, 'fire');
      }

      this.trackRenderer.render(this.canvasCtx, currentPositions, frameIdx, {
        isRacing: true,
        finished: anyFinished,
        stumbleUntil: this.stumbleUntil,
        winnerId: anyFinished ? winnerId : undefined,
      });

      const call = eventsByTick.get(frameIdx);
      if (call && commentary) {
        commentary.textContent = call;
        if (call.includes('stumbles')) {
          sound.playStumble();
          if (callBadge) this.retriggerClass(callBadge, 'flash');
        }
      }

      if (frameIdx % 6 === 0) {
        const progressPct = Math.min(100, Math.floor((frameIdx / frames.length) * 100));
        sound.setGallopIntensity(progressPct / 100);
        sound.setCrowdCheerIntensity(progressPct / 100);
        const furlong = Math.min(6, Math.max(1, Math.floor((progressPct / 100) * 6) + 1));
        if (hudPhase) hudPhase.textContent = `FURLONG ${furlong} OF 6 · ${progressPct}%`;

        if (orderTicker) {
          const ranked = this.todayData.horses
            .map((h, i) => ({ id: h.id, pos: currentPositions[i] || 0 }))
            .sort((a, b) => b.pos - a.pos)
            .slice(0, 4);

          const newLeaderId = ranked[0]?.id ?? null;
          const leaderChanged = this.lastLeaderId !== null && newLeaderId !== this.lastLeaderId;
          this.lastLeaderId = newLeaderId;

          orderTicker.innerHTML = ranked
            .map((item, idx) => {
              const pal = HORSE_PALETTES[item.id];
              const isTip = item.id === this.selectedHorseId;
              const popClass = idx === 0 && leaderChanged ? 'leader-pop' : '';
              return `<span class="order-chip ${isTip ? 'tipped' : ''} ${popClass}" style="background:${pal.silk}">#${item.id}</span>`;
            })
            .join('');
        }
      }

      frameIdx++;
    }, 33);
  }

  private stopActiveRace() {
    this.isRacing = false;
    sound.stopGallop();
    sound.stopRaceCrowd();
    if (this.raceTimer) {
      window.clearInterval(this.raceTimer);
      this.raceTimer = null;
    }
  }

  /* ------------------------------------------------------------------------
     SCREEN 4: RESULTS, ROSETTE SPIN, CONFETTI & SCORE ROLL-UP
     ------------------------------------------------------------------------ */
  private renderOfficialResults() {
    const winnerId = this.resultData.order[0];
    const winner = this.todayData.horses.find((h) => h.id === winnerId) || this.todayData.horses[0];
    const winnerPal = HORSE_PALETTES[winner.id];
    const userRank = this.resultData.order.indexOf(this.selectedHorseId) + 1;
    const userWon = userRank === 1;

    const portrait = document.getElementById('winner-portrait') as HTMLCanvasElement | null;
    if (portrait) renderHorsePortraitToCanvas(portrait, winner.id, 2);

    const rosette = document.getElementById('winner-rosette');
    if (rosette) {
      rosette.innerHTML = getWinnerRosetteSvg(winnerPal.silk, winnerPal.silkAccent);
      this.retriggerClass(rosette, 'anim-spin');
    }

    const eyebrow = document.getElementById('result-eyebrow');
    const headline = document.getElementById('verdict-headline');
    const sub = document.getElementById('verdict-sub');

    if (eyebrow) eyebrow.textContent = userWon ? 'YOU BACKED THE WINNER' : 'OFFICIAL WINNER';
    if (headline) headline.textContent = `${winner.name} wins`;

    const suffix = ['st', 'nd', 'rd', 'th', 'th', 'th'];
    const share = this.crowdData.share[winner.id - 1] ?? 0.16;
    const ptsEarned = Math.max(25, Math.round(100 * (1 - share)));

    if (sub) {
      if (userWon) {
        sound.playVictoryFanfare();
        animateCounter(sub, 0, ptsEarned, 650, (v) => `Won ${this.resultData.margin} · +${v} pts earned`);
        const mastheadScore = document.getElementById('masthead-score');
        if (mastheadScore) {
          animateCounter(
            mastheadScore,
            this.userBasePoints,
            this.userBasePoints + ptsEarned,
            700,
            (v) => `${v} pts`
          );
          this.retriggerClass(mastheadScore, 'bump');
        }
        const resultsCard = document.getElementById('results-card');
        if (resultsCard) {
          launchVictoryConfetti(resultsCard, [winnerPal.silk, winnerPal.silkAccent]);
        }
      } else {
        sound.playFinishCadence();
        sub.textContent = `Won ${this.resultData.margin} · Your pick finished ${userRank}${suffix[userRank - 1] || 'th'}`;
      }
    }

    const podiumList = document.getElementById('podium-list');
    if (!podiumList) return;
    podiumList.innerHTML = '';

    this.resultData.order.forEach((horseId, idx) => {
      const h = this.todayData.horses.find((item) => item.id === horseId);
      if (!h) return;
      const pal = HORSE_PALETTES[h.id];
      const isTip = h.id === this.selectedHorseId;

      const row = document.createElement('div');
      row.className = `podium-row ${idx === 0 ? 'first' : ''} ${isTip ? 'tipped' : ''}`;
      row.style.setProperty('--row-idx', String(idx));
      row.innerHTML = `
        <div class="podium-left">
          <span class="podium-rank">${idx + 1}${suffix[idx] || 'th'}</span>
          <span class="podium-silk-bar" style="background:${pal.silk}"></span>
          <span class="podium-name">#${h.id} ${h.name}</span>
        </div>
        ${isTip ? '<span class="podium-tag">YOUR PICK</span>' : ''}
      `;
      podiumList.appendChild(row);
    });
  }

  private shareResultToClipboard() {
    const winnerId = this.resultData.order[0];
    const picked = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
    const rank = this.resultData.order.indexOf(this.selectedHorseId) + 1;
    const suffix = ['st', 'nd', 'rd', 'th', 'th', 'th'];

    const text = [
      `Daily Derby - Day ${String(this.todayData.day).padStart(2, '0')}`,
      `My Pick: #${picked?.id} ${picked?.name} (Finished ${rank}${suffix[rank - 1] || 'th'})`,
      `Winner: #${winnerId} (${this.resultData.margin})`,
    ].join('\n');

    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(
        () => this.showToast('Result copied to clipboard'),
        () => this.showToast('Could not copy result')
      );
    } else {
      this.showToast('Clipboard not supported');
    }
  }

  /* ------------------------------------------------------------------------
     HELPERS
     ------------------------------------------------------------------------ */
  private retriggerClass(el: HTMLElement, className: string) {
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
  }

  private showToast(msg: string) {
    const toast = document.getElementById('toast-message');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    window.setTimeout(() => toast.classList.remove('show'), 2200);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new DerbyApp();
  app.init().catch((err) => console.error('DerbyApp failed:', err));
});
