import type { RaceCard, CrowdView, RaceResult, RaceEvent, Leaderboard, Tip } from '../shared/types.js';
import { pointsFor } from '../shared/engine.js';
import { explainTip } from '../shared/why.js';
import { cleanNote, takeText, TAKE_NOTE_MAX } from '../shared/take.js';
import { podiumHay, TIP_HAY } from '../shared/stable.js';
import { COATS, SILKS, cleanName } from '../shared/builds.js';
import {
  IS_MOCK_MODE,
  fetchToday,
  submitTip,
  postTake,
  fetchCrowd,
  fetchResult,
  practiceResult,
  PRACTICE_CROWD,
  fetchLeaderboard,
  fetchFlairPreference,
  updateFlairPreference,
  postShareResult,
  markRaceWatched,
  fetchStableState,
  claimStableItem,
  claimStarterChest,
  awardMockHay,
  extractOutfitsFromStable,
  saveModHorseSetup,
  type StableState,
  type StableClaimSlot,
} from './api.js';
import { extractPaletteFromFile } from './sprites/colorExtract.js';
import { GUEST_HORSES } from './sprites/guest-horses.js';
import { displayHorseName } from './horse-display.js';
import {
  drawHorseSprite,
  renderHorsePortraitToCanvas,
  renderJockeyPortraitToCanvas,
  HORSE_PALETTES,
  EYE_COLOR_PRESETS,
  BOOT_COLOR_PRESETS,
  EYE_STYLE_PRESETS,
  resolveHorsePalette,
  setHorseColorOverrides,
  HORSE_BIOS,
  type HorseEyeStyle,
  type TrackFitLevel,
} from './sprites/horses.js';
import {
  ACCESSORIES,
  ACCESSORY_BY_ID,
  NAME_CLAIM_COST_HAY,
  NAME_CLAIMS_ENABLED,
  renderAccessoryIconToCanvas,
  type AccessoryId,
  type HorseOutfit,
} from './sprites/accessories.js';
import {
  RaceTrackRenderer,
  renderSplashGateScene,
  normalizeVisualTrack,
  type VisualTrack,
  type CrowdPopup,
} from './sprites/track.js';
import {
  getSignatureRibbonCss,
  getHorseSilkStripCss,
  getTicketStubCss,
  getWinnerRosetteSvg,
  getBackgroundPatternCss,
} from './sprites/patterns.js';
import { ICONS } from './sprites/icons.js';
import { runningOrder } from './replay/order.js';
import {
  buildCinematicPace,
  exactTickAt,
  interpolatePositions,
  totalStepsFor,
  phaseAtTick,
  PHASE_LABELS,
  REPLAY_STEP_MS,
} from './replay/pace.js';
import { spawnElementPixelBurst, launchVictoryConfetti, animateCounter } from './fx.js';
import { sound } from './sound.js';

type ScreenId = 'intro' | 'paddock' | 'race' | 'results' | 'standings';

const SCREEN_ORDER: ScreenId[] = ['intro', 'paddock', 'race', 'results', 'standings'];
const STORAGE_THEME_KEY = 'daily_derby_theme_v1';
const STORAGE_SKIP_INTRO_KEY = 'daily_derby_skip_intro_v1';
const STORAGE_OPEN_AFTER_EXPAND_KEY = 'daily_derby_open_after_expand_v1';
const STORAGE_PADDOCK_GUIDE_DONE_KEY = 'daily_derby_paddock_guide_v1';

/** A phone (touch screen, short side at most 600px), not a narrow desktop window. */
function isPhone(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) <= 600;
  } catch {
    return false;
  }
}

class DerbyApp {
  private todayData!: RaceCard;
  private crowdData: CrowdView | null = null;
  private resultData: RaceResult | null = null;
  private leaderboardData!: Leaderboard;

  private webViewMode: 'inline' | 'expanded' = 'inline';
  private requestExpandedModeFn: ((event: MouseEvent, entry: string) => void) | null = null;
  private navigateToFn: ((url: string) => void) | null = null;

  private currentScreen: ScreenId = 'paddock';
  private returnFromStandingsScreen: ScreenId = 'paddock';
  private selectedHorseId = 1;
  private actionKind: 'carrot' | 'bell' | null = null;
  private bellTargetId: number | null = null;
  private lockedTip: Tip | null = null;
  private postingTake = false;
  private userBasePoints = 0;
  private userHandle = 'Tipster';
  private subredditName = 'DailyDerby';
  private creatorHandle = 'u/dailyderby';
  private lastCrowdImpactText = '';
  private paddockGuideStep: 0 | 1 | 2 | 3 | 4 = 0;
  private standingsTab: 'players' | 'sharpest' | 'horses' = 'players';
  private hasRedditUser = IS_MOCK_MODE;
  private activeVisualTrack: VisualTrack = 'dry';
  private stableState: StableState = { hay: 0, day: 1, horses: {}, available: false };
  private starterChestDismissedThisSession = false;
  private claimingStarterChest = false;
  private starterChestTimer: number | null = null;
  private baseHorseNames: Record<number, string> = {};
  private stableHorseId = 1;
  private stableTab: StableClaimSlot = 'head';
  private stablePreviewAccId: AccessoryId | null = null;
  private stablePreviewTimer: number | null = null;
  private stablePreviewTick = 0;
  private modStudioSlotId = 1;
  private modStudioDraft: {
    name: string;
    coat: string;
    silk: string;
    eyeColor: string;
    eyeStyle: HorseEyeStyle;
    bootColor: string;
  } = {
    name: '',
    coat: '#943F24',
    silk: '#C83232',
    eyeColor: '#140F0D',
    eyeStyle: 'classic',
    bootColor: '#261912',
  };
  private modExtractedPalette: string[] = [];
  private modImageChoices: (string | null)[] = [null, null, null, null];
  private modImageTarget = 0;
  private modPaletteOpen = false;
  private modPreviewTimer: number | null = null;
  private modPreviewTick = 0;
  private introGateTimer: number | null = null;
  private introGateTick = 0;
  private paddockGallopTimer: number | null = null;
  private paddockGallopTick = 0;

  private trackRenderer!: RaceTrackRenderer;
  private canvasCtx!: CanvasRenderingContext2D;
  private raceRafId: number | null = null;
  private freezeHoldTimer: number | null = null;
  private cutInTimer: number | null = null;
  private finishRevealTimer: number | null = null;
  private idleTimer: number | null = null;
  private countdownInterval: number | null = null;
  private idleTick = 0;
  private remainingCountdownSeconds = 12 * 60;
  private isRacing = false;
  private isFreezeHold = false;
  private hasWatchedOfficialFinish = false;
  /** Set while a practice race plays: the official result (or null) to put back afterwards. */
  private practiceSaved: { result: RaceResult | null } | null = null;
  private hasAwardedLocalDemoPoints = false;
  private lastLeaderId: number | null = null;
  private orderChipEls: Map<number, HTMLSpanElement> = new Map();
  private stumbleUntil: Record<number, number> = {};
  private hesitateUntil: Record<number, number> = {};
  private crowdPopups: Record<number, CrowdPopup> = {};
  private photoFinishPositions: number[] | null = null;
  private photoFinishTick = 0;

  async init() {
    this.startLoaderAnimation();
    this.applyPatternsAndIcons();
    this.setupWebViewMode();
    this.setupTheme();
    this.setupSoundToggle();
    this.watchPhotoFrames();
    this.setupHeaderMoreMenu();
    this.setupModalsAndNotes();

    const loaded = await this.tryLoadDataWithFallback();
    if (!loaded) return;

    this.setupCanvasRenderer();
    this.populateMasthead();
    this.setupTrackPreviewControls();
    this.setupNavigation();
    this.buildPortraitRail();
    this.setupPaddockActions();

    // Smoothly lift chalk-board loading curtain after brief intentional beat
    window.setTimeout(() => {
      document.getElementById('loading-curtain')?.classList.add('done');
    }, 340);

    if (this.todayData.status === 'finished') {
      if (this.todayData.watched === true) {
        this.hasWatchedOfficialFinish = true;
        this.showScreen('results');
      } else {
        this.hasWatchedOfficialFinish = false;
        if (this.lockedTip) {
          this.selectedHorseId = this.lockedTip.horseId;
          this.refreshLockedBannerAndRail();
        }
        this.showScreen('race', { autoStartRace: false });
      }
    } else if (this.isRaceClosed()) {
      if (this.lockedTip) {
        this.selectedHorseId = this.lockedTip.horseId;
        this.refreshLockedBannerAndRail();
      }
      this.showScreen('race', { autoStartRace: false });
    } else if (this.lockedTip) {
      this.selectedHorseId = this.lockedTip.horseId;
      this.refreshLockedBannerAndRail();
      this.showScreen('race', { autoStartRace: false });
    } else {
      this.showScreen('paddock');
    }

    // If the player tapped Stable Shop from inline mode to expand full screen, open it immediately
    this.bindModStudioUI();
    if (IS_MOCK_MODE) {
      this.mountLocalDevResetButton();
    }
    this.consumePendingExpandedAction();
  }

  private async tryLoadDataWithFallback(): Promise<boolean> {
    const activeBox = document.getElementById('loader-active-box');
    const errorBox = document.getElementById('loader-error-box');
    const retryBtn = document.getElementById('btn-retry-load');

    activeBox?.classList.remove('hidden');
    errorBox?.classList.add('hidden');

    try {
      await this.loadData();
      return true;
    } catch (err) {
      activeBox?.classList.add('hidden');
      errorBox?.classList.remove('hidden');
      const errMsg = document.getElementById('loader-error-msg');
      if (errMsg && err instanceof Error) {
        errMsg.textContent = `${err.message}. Check your connection and try again.`;
      }
      if (retryBtn && !retryBtn.dataset.bound) {
        retryBtn.dataset.bound = 'true';
        retryBtn.addEventListener('click', () => {
          sound.playButtonTap();
          this.init().catch((e) => console.error('Retry failed:', e));
        });
      }
      return false;
    }
  }

  private startLoaderAnimation() {
    const loaderCanvas = document.getElementById('loader-horse-canvas') as HTMLCanvasElement | null;
    if (loaderCanvas) {
      // Shown before the race data arrives, so a random horse each time (not always horse 1).
      renderHorsePortraitToCanvas(loaderCanvas, 1 + Math.floor(Math.random() * 6), 2);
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

    const setIcon = (id: string, svg: string) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = svg;
    };

    setIcon('icon-carrot', ICONS.carrot);
    setIcon('icon-bell', ICONS.bell);
    setIcon('intro-carrot-icon', ICONS.carrot);
    setIcon('intro-bell-icon', ICONS.bell);
    setIcon('intro-hay-icon', ICONS.hay);
    setIcon('icon-paddock-ticket', ICONS.ticket);
    setIcon('icon-strip-ticket', ICONS.ticket);
    setIcon('icon-results-ticket', ICONS.ticket);
    setIcon('icon-photo-cam', ICONS.camera);
    setIcon('icon-download-photo', ICONS.download);
    setIcon('icon-download-ticket', ICONS.download);
    setIcon('icon-masthead-trophy', ICONS.trophy);
    setIcon('icon-masthead-hay', ICONS.hay);
    setIcon('icon-stable-hay', ICONS.hay);
    setIcon('expand-icon', ICONS.expand);
  }

  private applyWebViewMode(mode: 'inline' | 'expanded') {
    this.webViewMode = mode;
    document.documentElement.setAttribute('data-webview-mode', mode);
    const expandBtn = document.getElementById('btn-expand-fullscreen');
    if (expandBtn) {
      const canExpand = mode === 'inline' && (this.requestExpandedModeFn !== null || IS_MOCK_MODE);
      expandBtn.classList.toggle('hidden', !canExpand);
    }
    if (mode === 'expanded') {
      this.consumePendingExpandedAction();
    }
  }

  private consumePendingExpandedAction() {
    if (this.webViewMode !== 'expanded' || !this.todayData) return;
    try {
      const raw = window.localStorage.getItem(STORAGE_OPEN_AFTER_EXPAND_KEY);
      if (!raw) return;
      window.localStorage.removeItem(STORAGE_OPEN_AFTER_EXPAND_KEY);
      const parsed = JSON.parse(raw) as { target?: string; ts?: number };
      if (parsed.ts && Date.now() - parsed.ts > 15000) return;
      if (parsed.target === 'stable') {
        this.openStableShopModal();
      } else if (parsed.target === 'modstudio') {
        this.openModStudio(this.selectedHorseId || 1);
      } else if (parsed.target === 'results' && this.resultData) {
        this.showScreen('results');
      }
    } catch {
      // Ignore storage errors
    }
  }

  private setupWebViewMode() {
    const paramMode = IS_MOCK_MODE ? new URLSearchParams(window.location.search).get('mode') : null;
    const initialMode: 'inline' | 'expanded' =
      paramMode === 'expanded' ? 'expanded' : paramMode === 'inline' ? 'inline' : IS_MOCK_MODE ? 'inline' : 'inline';
    this.applyWebViewMode(initialMode);

    const expandBtn = document.getElementById('btn-expand-fullscreen');
    expandBtn?.addEventListener('click', (event) => {
      sound.playSwitchClick();
      if (this.requestExpandedModeFn) {
        this.requestExpandedModeFn(event, 'game');
      } else if (IS_MOCK_MODE) {
        this.applyWebViewMode('expanded');
        this.showToast('Expanded full-screen mode (preview)');
      }
    });

    void import('@devvit/web/client')
      .then((mod) => {
        if (IS_MOCK_MODE) return;
        const client = mod as {
          getWebViewMode?: () => 'inline' | 'expanded';
          addWebViewModeListener?: (cb: (mode: 'inline' | 'expanded') => void) => void;
          requestExpandedMode?: (event: MouseEvent, entry: string) => void;
        };
        if (typeof client.requestExpandedMode === 'function') {
          this.requestExpandedModeFn = client.requestExpandedMode;
        }
        if (typeof client.getWebViewMode === 'function') {
          try {
            const liveMode = client.getWebViewMode();
            // Phones: the game is too cramped inside the feed, so show the splash card;
            // its Open Race Card button opens the game full screen.
            if (liveMode === 'inline' && isPhone()) {
              window.location.replace('./splash.html');
              return;
            }
            if (liveMode === 'inline' || liveMode === 'expanded') {
              this.applyWebViewMode(liveMode);
            }
          } catch {
            // Outside Devvit host
          }
        }
        if (typeof client.addWebViewModeListener === 'function') {
          try {
            client.addWebViewModeListener((nextMode) => {
              if (nextMode === 'inline' || nextMode === 'expanded') {
                this.applyWebViewMode(nextMode);
              }
            });
          } catch {
            // Outside Devvit host
          }
        }
      })
      .catch(() => {
        // Running outside Reddit Devvit host
      });
  }

  /* ------------------------------------------------------------------------
     DATA LOADING & DAILY TIP PERSISTENCE
     ------------------------------------------------------------------------ */
  private getTipStorageKey(day: number): string {
    return `daily_derby_locked_tip_v1_day_${day}`;
  }

  private loadPersistedTip(day: number): Tip | null {
    try {
      const raw = window.localStorage.getItem(this.getTipStorageKey(day));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Tip;
      if (parsed && typeof parsed.horseId === 'number') return parsed;
    } catch {
      // Ignore storage errors
    }
    return null;
  }

  private savePersistedTip(day: number, tip: Tip) {
    try {
      window.localStorage.setItem(this.getTipStorageKey(day), JSON.stringify(tip));
    } catch {
      // Ignore storage errors
    }
  }

  private async loadData() {
    this.todayData = await fetchToday();
    setHorseColorOverrides(this.todayData.horses);
    const day = this.todayData.day;
    this.baseHorseNames = {};
    for (const h of this.todayData.horses) {
      this.baseHorseNames[h.id] = h.name;
    }

    // Resolve active visual track (supports live backend values + optional ?track= preview param in mock mode)
    let resolvedTrack = normalizeVisualTrack(this.todayData.conditions.track);
    if (IS_MOCK_MODE) {
      const paramTrack = new URLSearchParams(window.location.search).get('track');
      if (paramTrack === 'dry' || paramTrack === 'muddy' || paramTrack === 'snow' || paramTrack === 'night') {
        resolvedTrack = paramTrack;
      }
    }
    this.activeVisualTrack = resolvedTrack;

    // On the real server, /api/crowd/:day returns 403 until the player tips,
    // and /api/result/:day returns 404 until the daily race has run.
    const [crowd, leaderboard, stable] = await Promise.all([
      fetchCrowd(day),
      fetchLeaderboard(),
      fetchStableState(day),
    ]);
    this.crowdData = crowd;
    this.leaderboardData = leaderboard;
    this.stableState = stable;
    this.applyStableNamesToCard();

    if ((IS_MOCK_MODE && this.todayData.status !== 'closed') || this.todayData.status === 'finished') {
      this.resultData = await fetchResult(day, this.todayData, this.crowdData);
    } else {
      this.resultData = null;
    }

    // Drive countdown from real server post-time (`closesAt`) in live mode;
    // keep the 12:00 demo clock in local mock mode.
    if (!IS_MOCK_MODE && this.todayData.closesAt) {
      const closesMs = new Date(this.todayData.closesAt).getTime();
      if (Number.isFinite(closesMs)) {
        this.remainingCountdownSeconds = Math.max(0, Math.floor((closesMs - Date.now()) / 1000));
      }
    }

    // Restore server tip (or returning-player locally locked daily tip in mock mode)
    const restoredTip = this.todayData.myTip ?? (IS_MOCK_MODE ? this.loadPersistedTip(day) : null);
    if (restoredTip) {
      this.lockedTip = restoredTip;
      this.selectedHorseId = restoredTip.horseId;
      if (restoredTip.action?.kind === 'carrot') {
        this.actionKind = 'carrot';
      } else if (restoredTip.action?.kind === 'bell') {
        this.actionKind = 'bell';
        this.bellTargetId = restoredTip.action.horseId;
      }
    } else if (this.todayData.horses.length > 0) {
      this.selectedHorseId = this.todayData.horses[0].id;
    }
  }

  /* ------------------------------------------------------------------------
     THEME MANAGEMENT (Warm Paper Light <-> Turf Club Dark)
     ------------------------------------------------------------------------ */
  private setupTheme() {
    const btn = document.getElementById('btn-theme-toggle');
    const icon = document.getElementById('theme-icon');
    const saved = localStorage.getItem(STORAGE_THEME_KEY);

    const apply = (isDark: boolean) => {
      if (isDark) {
        document.documentElement.setAttribute('data-theme', 'dark');
        if (icon) icon.innerHTML = ICONS.sun;
        btn?.setAttribute('aria-pressed', 'true');
        btn?.setAttribute('title', 'Switch to Warm Paper Light');
      } else {
        document.documentElement.removeAttribute('data-theme');
        if (icon) icon.innerHTML = ICONS.moon;
        btn?.setAttribute('aria-pressed', 'false');
        btn?.setAttribute('title', 'Switch to Turf Club Dark');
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
      this.showToast(nextDark ? 'Turf Club Dark theme' : 'Warm Paper Light theme');
      window.setTimeout(() => btn.classList.remove('spinning'), 360);
    });
  }

  /** Redraw the photo-finish print when its frame changes size (rotation, expanded view, desktop resize),
   * so it always fills the frame at its real shape. */
  private watchPhotoFrames() {
    if (typeof ResizeObserver === 'undefined') return;
    const sizes = new Map<Element, string>();
    let pending = 0;
    const photoResizeObserver = new ResizeObserver((entries) => {
      let changed = false;
      for (const entry of entries) {
        const key = `${Math.round(entry.contentRect.width)}x${Math.round(entry.contentRect.height)}`;
        if (sizes.get(entry.target) !== key) {
          sizes.set(entry.target, key);
          changed = true;
        }
      }
      if (!changed || !this.resultData) return;
      window.clearTimeout(pending);
      pending = window.setTimeout(() => {
        for (const id of ['photo-finish-canvas', 'photo-finish-canvas-mobile']) {
          const canvas = document.getElementById(id) as HTMLCanvasElement | null;
          if (canvas && canvas.getBoundingClientRect().width > 0) this.ensurePhotoFinishRendered(canvas);
        }
      }, 120);
    });
    for (const id of ['photo-finish-canvas', 'photo-finish-canvas-mobile']) {
      const canvas = document.getElementById(id);
      if (canvas) photoResizeObserver.observe(canvas);
    }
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

  private setupHeaderMoreMenu() {
    const wrap = document.getElementById('header-more-wrap');
    const trigger = document.getElementById('btn-header-more');
    const panel = document.getElementById('header-more-panel');
    if (!wrap || !trigger || !panel) return;

    const close = () => {
      wrap.classList.remove('open');
      trigger.setAttribute('aria-expanded', 'false');
    };
    trigger.addEventListener('click', () => {
      const open = wrap.classList.toggle('open');
      trigger.setAttribute('aria-expanded', String(open));
    });
    panel.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('button')) close();
    });
    document.addEventListener('pointerdown', (event) => {
      if (event.target instanceof Node && !wrap.contains(event.target)) close();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !wrap.classList.contains('open')) return;
      close();
      trigger.focus();
    });
  }

  /* ------------------------------------------------------------------------
     MASTHEAD & TRACK CONDITION HELPERS
     ------------------------------------------------------------------------ */
  private getTrackLabel(track: VisualTrack): string {
    if (track === 'muddy') return 'Muddy';
    if (track === 'snow') return 'Snow';
    if (track === 'night') return 'Night';
    return 'Dry';
  }

  private getTrackIcon(track: VisualTrack): string {
    if (track === 'muddy') return ICONS.muddy;
    if (track === 'snow') return ICONS.snow;
    if (track === 'night') return ICONS.night;
    return ICONS.dry;
  }

  private refreshTrackConditionUI() {
    const weatherBtn = document.getElementById('masthead-weather');
    const weatherIcon = document.getElementById('masthead-weather-icon');
    const weatherText = document.getElementById('masthead-weather-text');
    const introLead = document.getElementById('intro-condition-lead');

    const track = this.activeVisualTrack;
    const { dist, crowd } = this.todayData.conditions;
    const trackLabel = this.getTrackLabel(track);
    const distLabel = dist.charAt(0).toUpperCase() + dist.slice(1);

    if (weatherBtn) {
      weatherBtn.setAttribute('data-track', track);
      weatherBtn.setAttribute('title', `${trackLabel} ${distLabel} · Tap for full course report`);
    }
    if (weatherIcon) weatherIcon.innerHTML = this.getTrackIcon(track);
    if (weatherText) {
      weatherText.textContent = trackLabel;
    }

    if (introLead) {
      const crowdText = crowd === 'loud' ? 'Loud crowd packing the stands.' : 'Quiet crowd in the stands.';
      const leadPrefix =
        track === 'night'
          ? `Night ${dist} under the lights today.`
          : track === 'snow'
            ? `Snowy ${dist} today.`
            : `${trackLabel} ${dist} today.`;
      introLead.textContent = `${leadPrefix} ${crowdText}`;
    }

    document.querySelectorAll<HTMLButtonElement>('[data-preview-track]').forEach((btn) => {
      const active = btn.dataset.previewTrack === track;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  private setupTrackPreviewControls() {
    const theaterStrip = document.getElementById('theater-track-strip');
    if (IS_MOCK_MODE) {
      theaterStrip?.classList.remove('hidden');
    } else {
      theaterStrip?.classList.add('hidden');
    }

    document.querySelectorAll<HTMLButtonElement>('[data-preview-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.previewTrack as VisualTrack | undefined;
        if (!next || next === this.activeVisualTrack) return;
        sound.playSwitchClick();
        this.setPreviewTrack(next);
      });
    });

    this.refreshTrackConditionUI();
  }

  private setPreviewTrack(next: VisualTrack) {
    this.activeVisualTrack = next;
    this.trackRenderer.setVisualTrack(next);
    this.refreshTrackConditionUI();

    if (this.currentScreen === 'paddock') {
      this.renderSpotlightHero(false);
    } else if (this.currentScreen === 'race') {
      if (this.isRacing) {
        sound.startGallop(next);
        sound.startWeatherForTrack(next);
      } else {
        sound.startTrackAmbience(next, this.todayData.conditions.crowd);
        this.trackRenderer.render(this.canvasCtx, [0, 0, 0, 0, 0, 0], this.idleTick, {
          isRacing: false,
          finished: false,
        });
      }
    } else if (this.currentScreen === 'results') {
      const photoCanvas = document.getElementById('photo-finish-canvas') as HTMLCanvasElement | null;
      if (photoCanvas) this.ensurePhotoFinishRendered(photoCanvas);
      const mobilePhotoCanvas = document.getElementById('photo-finish-canvas-mobile') as HTMLCanvasElement | null;
      if (mobilePhotoCanvas) this.ensurePhotoFinishRendered(mobilePhotoCanvas);
    }

    // If the Stewards' Course Report modal is currently open, refresh its copy live
    const noteScrim = document.getElementById('steward-note-scrim');
    if (noteScrim && !noteScrim.classList.contains('hidden')) {
      this.openStewardNote('conditions', true);
    }

    this.showToast(`Track preview: ${this.getTrackLabel(next)}`);
  }

  private populateMasthead() {
    const dayEl = document.getElementById('masthead-day');
    const dayStr = String(this.todayData.day).padStart(2, '0');
    if (dayEl) dayEl.textContent = `DAY ${dayStr}`;

    this.refreshTrackConditionUI();

    // Dynamic Reddit handle & season points (replaces hardcoded placeholder)
    let resolvedHandle = 'Tipster';
    if (this.leaderboardData?.me) {
      this.userBasePoints = this.leaderboardData.me.points;
      const matched = this.leaderboardData.season[this.leaderboardData.me.rank - 1];
      const meUser = this.leaderboardData.me.user || matched?.user;
      if (meUser) resolvedHandle = `u/${meUser}`;
    } else {
      this.userBasePoints = 0;
    }

    this.userHandle = resolvedHandle;
    document.getElementById('btn-open-mod-studio')?.classList.toggle('hidden', !(IS_MOCK_MODE || this.todayData.isMod === true));
    const userEl = document.getElementById('masthead-user');
    const scoreEl = document.getElementById('masthead-score');
    if (userEl) userEl.textContent = this.userHandle;
    if (scoreEl) scoreEl.textContent = `${this.userBasePoints} pts`;
    this.refreshShareButtonLabel();
    this.refreshHayUI();

    const cardMeta = this.todayData as RaceCard & {
      subreddit?: string;
      creator?: string;
      by?: string;
    };
    if (typeof cardMeta.subreddit === 'string' && cardMeta.subreddit.trim()) {
      this.subredditName = cardMeta.subreddit.trim().replace(/^r\//i, '');
    }
    const rawCreator = cardMeta.creator ?? cardMeta.by;
    if (typeof rawCreator === 'string' && rawCreator.trim()) {
      const cleanCreator = rawCreator.trim().replace(/^u\//i, '');
      this.creatorHandle = `u/${cleanCreator}`;
    }
    this.refreshClubMetaStrip();

    // Prefer live Reddit Devvit username, subreddit, and navigateTo when running inside Reddit host
    void import('@devvit/web/client')
      .then((mod) => {
        const client = mod as {
          context?: { username?: string; subredditName?: string };
          navigateTo?: (url: string) => void;
        };
        if (typeof client.navigateTo === 'function') {
          this.navigateToFn = client.navigateTo;
        }
        const ctx = client.context;
        if (ctx?.username && typeof ctx.username === 'string') {
          this.hasRedditUser = true;
          this.userHandle = `u/${ctx.username}`;
          if (userEl) userEl.textContent = this.userHandle;
          this.refreshShareButtonLabel();
          this.refreshTakeButton();
        }
        if (ctx?.subredditName && typeof ctx.subredditName === 'string') {
          this.subredditName = ctx.subredditName.replace(/^r\//i, '');
        }
        this.refreshClubMetaStrip();
      })
      .catch(() => {
        // Running outside Reddit Devvit host
      });
  }

  private refreshClubMetaStrip() {
    if (!this.todayData) return;
    const dayStr = String(this.todayData.day).padStart(2, '0');
    const dateStr = this.todayData.dateUtc || new Date().toISOString().slice(0, 10);
    const dayDateEl = document.getElementById('meta-day-date');
    const attrEl = document.getElementById('meta-attribution');
    const streakEl = document.getElementById('meta-streak-stat');
    const joinTextEl = document.getElementById('join-subreddit-text');
    const joinBtnEl = document.getElementById('btn-join-subreddit');
    document.getElementById('results-join-strip')?.classList.toggle('hidden', !!this.todayData.joined || !this.hasRedditUser);

    if (dayDateEl) {
      dayDateEl.textContent = `DAY ${dayStr} · ${dateStr}`;
    }
    if (attrEl) {
      attrEl.textContent = `by ${this.creatorHandle} · r/${this.subredditName}`;
    }
    if (streakEl) {
      const streak = typeof this.stableState?.streak === 'number' ? this.stableState.streak : 0;
      streakEl.textContent = `${streak}d streak`;
    }
    if (joinTextEl) {
      joinTextEl.textContent = 'Join for tomorrow’s race';
    }
    if (joinBtnEl && !joinBtnEl.classList.contains('is-joined')) {
      joinBtnEl.textContent = `Join r/${this.subredditName}`;
    }
    const chestJoinBtn = document.getElementById('btn-chest-join-subreddit');
    if (chestJoinBtn) {
      chestJoinBtn.classList.toggle('hidden', !!this.todayData.joined || !this.hasRedditUser);
      if (!chestJoinBtn.classList.contains('is-joined')) {
        chestJoinBtn.textContent = `Join r/${this.subredditName}`;
      }
    }
  }

  private refreshShareButtonLabel() {
    const shareBtn = document.getElementById('btn-share-reddit');
    if (!shareBtn) return;
    const labelEl = document.getElementById('share-btn-label');
    if (labelEl) {
      labelEl.textContent = 'Share';
    } else {
      shareBtn.textContent = 'Share';
    }
    shareBtn.setAttribute(
      'aria-label',
      `Share my result as ${this.userHandle} (posts a reply to the pinned results comment)`
    );
  }

  /* ------------------------------------------------------------------------
     DIRECTIONAL SCREEN CONTROLLER
     ------------------------------------------------------------------------ */
  private showScreen(screenId: ScreenId, opts: { autoStartRace?: boolean; replayMode?: 'live' | 'replay' } = {}) {
    this.restoreOfficialResult();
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
    this.stopIntroGateLoop();
    this.stopPaddockGallopLoop();
    if (screenId !== 'race') {
      sound.stopAllAmbience();
    }

    if (screenId !== 'paddock') {
      this.clearPaddockGuideUI();
    }

    const standingsBtn = document.getElementById('btn-open-standings');
    standingsBtn?.classList.toggle('is-active-page', screenId === 'standings');
    standingsBtn?.setAttribute('aria-pressed', String(screenId === 'standings'));

    if (screenId === 'intro') {
      this.startIntroGateLoop();
    } else if (screenId === 'paddock') {
      this.refreshLockedBannerAndRail();
      this.renderSpotlightHero(true);
      this.startPaddockGallopLoop();
      this.initPaddockGuide();
    } else if (screenId === 'race') {
      this.syncRaceCanvasResolution();
      window.requestAnimationFrame(() => {
        if (this.currentScreen !== 'race') return;
        const resized = this.syncRaceCanvasResolution();
        if (resized && !this.isRacing) {
          this.trackRenderer.render(this.canvasCtx, [0, 0, 0, 0, 0, 0], this.idleTick, {
            isRacing: false,
            finished: false,
          });
        }
      });
      if (opts.autoStartRace) {
        this.startLiveRace(opts.replayMode ?? 'replay');
      } else {
        this.enterPreRaceGatesState();
      }
    } else if (screenId === 'results') {
      this.hasWatchedOfficialFinish = true;
      this.renderOfficialResults();
    } else if (screenId === 'standings') {
      this.renderStandingsList();
    }
  }

  private isRaceClosed(): boolean {
    if (!this.todayData) return false;
    if (this.todayData.status === 'closed') return true;
    if (!IS_MOCK_MODE && this.todayData.status === 'open' && this.todayData.closesAt) {
      const closesMs = new Date(this.todayData.closesAt).getTime();
      if (Number.isFinite(closesMs) && Date.now() >= closesMs) return true;
    }
    return false;
  }

  private isRaceFinished(): boolean {
    return this.todayData?.status === 'finished' || this.hasWatchedOfficialFinish;
  }

  private get hasRevealedResults(): boolean {
    return this.hasWatchedOfficialFinish && this.resultData !== null;
  }

  private markWatchedAndShowResults(how: 'replay' | 'skip') {
    if (this.practiceSaved) {
      this.endPracticeRace();
      return;
    }
    if (!this.hasWatchedOfficialFinish) {
      this.hasWatchedOfficialFinish = true;
      this.todayData.watched = true;
      void markRaceWatched(this.todayData.day, how);
    }
    this.showScreen('results');
  }

  /** Practice race: today's horses race right now on this device. Nothing is sent or saved. */
  private startPracticeRace() {
    if (this.isRacing || !this.todayData) return;
    sound.playButtonTap();
    this.practiceSaved = { result: this.resultData };
    const action = this.lockedTip?.action;
    this.resultData = practiceResult(this.todayData, this.crowdData, action);
    const what = action?.kind === 'carrot' ? 'carrot' : action?.kind === 'bell' ? 'bell' : null;
    this.showToast(
      what
        ? `Practice: your ${what} counts as a full crowd of ${PRACTICE_CROWD}. Nothing is saved`
        : 'Practice race: just for fun, nothing is saved'
    );
    this.startLiveRace('replay');
  }

  private endPracticeRace() {
    const winnerId = this.resultData?.order[0];
    const winner = this.todayData?.horses.find((h) => h.id === winnerId);
    this.showScreen('race', { autoStartRace: false }); // puts the official result back
    this.showToast(winner ? `Practice: #${winner.id} ${winner.name} won. The real race is at post time` : 'Practice over');
  }

  private restoreOfficialResult() {
    if (!this.practiceSaved) return;
    this.resultData = this.practiceSaved.result;
    this.practiceSaved = null;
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

    document.getElementById('btn-paddock-to-track')?.addEventListener('click', () => {
      sound.playButtonTap();
      if (this.hasRevealedResults) {
        this.showScreen('results');
      } else {
        this.showScreen('race', { autoStartRace: false });
      }
    });

    document.getElementById('btn-paddock-ticket')?.addEventListener('click', () => {
      this.openTicketSlipModal();
    });

    document.getElementById('btn-view-ticket-slip')?.addEventListener('click', () => {
      this.openTicketSlipModal();
    });

    const stripOpen = document.getElementById('ticket-strip-open');
    stripOpen?.addEventListener('click', () => this.openTicketSlipModal());
    stripOpen?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.openTicketSlipModal();
      }
    });

    document.getElementById('btn-open-ticket-results')?.addEventListener('click', () => {
      this.openTicketSlipModal();
    });

    document.getElementById('btn-start-race-now')?.addEventListener('click', () => {
      this.startLiveRace('live');
    });

    document.getElementById('btn-practice-race')?.addEventListener('click', () => {
      this.startPracticeRace();
    });

    document.getElementById('btn-watch-race')?.addEventListener('click', () => {
      this.startLiveRace('replay');
    });

    document.getElementById('btn-skip-race-overlay')?.addEventListener('click', () => {
      sound.playButtonTap();
      this.markWatchedAndShowResults('skip');
    });

    document.getElementById('btn-skip-to-finish')?.addEventListener('click', () => {
      sound.stopGallop();
      sound.stopAllAmbience();
      sound.playPhotoShutter();
      this.markWatchedAndShowResults('skip');
    });

    document.getElementById('btn-replay-race')?.addEventListener('click', () => {
      this.showScreen('race', { autoStartRace: true, replayMode: 'replay' });
    });

    document.getElementById('btn-new-pick')?.addEventListener('click', () => {
      sound.playButtonTap();
      this.showScreen('paddock');
    });

    document.getElementById('btn-share-reddit')?.addEventListener('click', () => {
      sound.playSwitchClick();
      this.openShareConfirmModal();
    });

    document.getElementById('btn-onboard-skip')?.addEventListener('click', () => {
      sound.playSwitchClick();
      this.dismissPaddockGuide();
    });

    document.getElementById('btn-onboard-next')?.addEventListener('click', () => {
      sound.playButtonTap();
      if (this.paddockGuideStep === 1) {
        this.paddockGuideStep = 2;
        this.renderPaddockGuide();
      } else if (this.paddockGuideStep === 2) {
        this.paddockGuideStep = 3;
        this.renderPaddockGuide();
      } else if (this.paddockGuideStep === 3) {
        this.paddockGuideStep = 4;
        this.renderPaddockGuide();
      } else {
        this.dismissPaddockGuide();
      }
    });

    // The cutout is a visual demonstration. Its controls must not run while the guide is open,
    // including a keyboard-generated click on an already focused button.
    document.addEventListener('click', event => {
      const overlay = document.getElementById('onboarding-spotlight');
      if (!overlay || overlay.classList.contains('hidden')) return;
      const dialog = document.getElementById('onboard-dialog');
      if (event.target instanceof Node && dialog?.contains(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);

    window.addEventListener('resize', () => {
      if (this.paddockGuideStep > 0 && this.currentScreen === 'paddock') {
        this.positionOnboardingSpotlight();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.paddockGuideStep > 0) {
        this.dismissPaddockGuide();
      }
    });

    document.getElementById('btn-join-subreddit')?.addEventListener('click', async () => {
      sound.playButtonTap();
      const btn = document.getElementById('btn-join-subreddit') as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;
      btn.disabled = true;
      try {
        const data = IS_MOCK_MODE ? { ok: true, error: '' } : await (await fetch('/api/subscribe', { method: 'POST' })).json() as { ok: boolean; error?: string };
        if (!data.ok) throw new Error(data.error || 'Could not join right now.');
        this.todayData.joined = true;
        btn.classList.add('is-joined');
        btn.textContent = 'Joined, see you tomorrow';
      } catch (err) {
        btn.disabled = false;
        this.showToast(err instanceof Error ? err.message : 'Could not join right now.');
      }
    });

    document.getElementById('btn-report-problem')?.addEventListener('click', () => {
      sound.playSwitchClick();
      void this.openModmailReport();
    });
  }

  private async openModmailReport() {
    let subreddit = 'DailyDerby';
    try {
      const mod = (await import('@devvit/web/client')) as {
        context?: { subredditName?: string };
        navigateTo?: (target: string) => void | Promise<void>;
      };
      if (mod.context?.subredditName && typeof mod.context.subredditName === 'string') {
        subreddit = mod.context.subredditName;
      }
      const url = `https://www.reddit.com/message/compose?to=/r/${encodeURIComponent(subreddit)}&subject=Daily%20Derby%20Issue`;
      if (typeof mod.navigateTo === 'function') {
        await mod.navigateTo(url);
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    } catch {
      // Local browser fallback outside Reddit Devvit host
    }
    const fallbackUrl = `https://www.reddit.com/message/compose?to=/r/${encodeURIComponent(subreddit)}&subject=Daily%20Derby%20Issue`;
    window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
  }

  /* ------------------------------------------------------------------------
     SCREEN 2: 6-PORTRAIT RAIL + ANIMATED SPOTLIGHT CARD
     ------------------------------------------------------------------------ */
  private getShortHorseLabel(name: string): string {
    if (/^Mr\.\s*/i.test(name)) return name.replace(/^Mr\.\s*/i, '');
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2 && /^(Duke|Sir|King|Queen|Lady|Princess|Prince|Bella)$/i.test(parts[0])) {
      return parts[0].toLowerCase() === 'bella' ? 'Bella' : parts[1];
    }
    return parts[0];
  }

  private getHorseTrackFit(
    horse: RaceCard['horses'][number],
    track: VisualTrack
  ): { label: string; fit: TrackFitLevel } {
    if (track === 'snow') {
      return { label: 'SNOW FIT', fit: horse.snow ?? 'neutral' };
    }
    if (track === 'night') {
      return { label: 'NIGHT FIT', fit: horse.night ?? 'neutral' };
    }
    return { label: 'MUD FIT', fit: horse.mud ?? 'neutral' };
  }

  private buildPortraitRail() {
    const rail = document.getElementById('selector-rail');
    if (!rail) return;
    rail.innerHTML = '';

    this.todayData.horses.forEach((horse) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = `portrait-tile ${horse.id === this.selectedHorseId ? 'active' : ''} ${horse.guest ? 'is-guest' : ''}`.trim();
      tile.setAttribute('role', 'tab');
      tile.setAttribute('aria-selected', String(horse.id === this.selectedHorseId));

      const canvas = document.createElement('canvas');
      canvas.className = 'tile-canvas';
      renderHorsePortraitToCanvas(canvas, horse.id, 2, this.getHorseOutfit(horse.id));

      const label = document.createElement('span');
      label.className = 'tile-name';
      label.textContent = this.getShortHorseLabel(horse.name);

      const pctBadge = document.createElement('span');
      pctBadge.className = 'tile-crowd-pct hidden';
      pctBadge.dataset.crowdHorseId = String(horse.id);

      const actionMeta = document.createElement('span');
      actionMeta.className = 'tile-crowd-actions hidden';
      actionMeta.dataset.crowdActionsHorseId = String(horse.id);

      tile.appendChild(canvas);
      if (horse.guest) {
        // Guests rotate in for a day: a clear tag so they stand apart from the six regulars.
        const guestTag = document.createElement('span');
        guestTag.className = 'tile-guest-tag';
        guestTag.textContent = 'Guest';
        tile.appendChild(guestTag);
      }
      tile.appendChild(label);
      tile.appendChild(pctBadge);
      tile.appendChild(actionMeta);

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
        this.advancePaddockGuide(2);
      });

      rail.appendChild(tile);
    });

    this.refreshRailCrowdBadges();
  }

  private getHorseIndex(horseId: number): number {
    return this.todayData.horses.findIndex((h) => h.id === horseId);
  }

  private refreshRailCrowdBadges() {
    const shares = this.crowdData?.share;
    const players = this.crowdData?.players ?? 0;
    const hasData = Boolean(shares && shares.length > 0 && players > 0);
    const maxShare = hasData ? Math.max(...shares!) : 0;

    document.querySelectorAll<HTMLElement>('[data-crowd-horse-id]').forEach((el) => {
      const hid = Number(el.dataset.crowdHorseId);
      const idx = Number.isFinite(hid) ? this.getHorseIndex(hid) : -1;
      if (!hasData || idx < 0) {
        el.classList.add('hidden');
        return;
      }
      const share = shares![idx] ?? 0;
      const pct = Math.round(share * 100);
      el.textContent = `${pct}%`;
      el.classList.remove('hidden');
      el.classList.toggle('is-fav', share > 0 && share >= maxShare - 0.001);
    });
    const carrots = this.crowdData?.carrots;
    const bells = this.crowdData?.bells;

    document.querySelectorAll<HTMLElement>('[data-crowd-actions-horse-id]').forEach((el) => {
      const hid = Number(el.dataset.crowdActionsHorseId);
      const idx = Number.isFinite(hid) ? this.getHorseIndex(hid) : -1;
      if (!hasData || idx < 0 || !carrots || !bells) {
        el.classList.add('hidden');
        return;
      }
      const c = carrots[idx] ?? 0;
      const b = bells[idx] ?? 0;
      el.innerHTML = `<span class="crowd-mini-pair"><span class="icon-slot icon-xs">${ICONS.carrot}</span>${c}</span><span class="crowd-mini-sep">·</span><span class="crowd-mini-pair"><span class="icon-slot icon-xs">${ICONS.bell}</span>${b}</span>`;
      el.classList.remove('hidden');
    });
  }

  private renderHeroCrowdBacking(horse: RaceCard['horses'][number]) {
    const textEl = document.getElementById('hero-crowd-text');
    const actionsEl = document.getElementById('hero-crowd-actions');
    const badgeEl = document.getElementById('hero-crowd-badge');
    const fillEl = document.getElementById('hero-crowd-fill');
    if (!textEl || !badgeEl || !fillEl) return;

    const pal = resolveHorsePalette(horse.id);
    const shares = this.crowdData?.share;
    const players = this.crowdData?.players ?? 0;

    if (!this.crowdData || !shares) {
      textEl.textContent = 'Live crowd picks reveal after tipping';
      actionsEl?.classList.add('hidden');
      badgeEl.textContent = 'LIVE POOL';
      badgeEl.className = 'spot-crowd-badge';
      fillEl.style.width = '0%';
      return;
    }

    if (players <= 0) {
      textEl.textContent = '0 tipsters so far · Be the first to pick!';
      actionsEl?.classList.add('hidden');
      badgeEl.textContent = 'FIRST PICK';
      badgeEl.className = 'spot-crowd-badge good';
      fillEl.style.width = '0%';
      return;
    }

    const horseIdx = this.getHorseIndex(horse.id);
    const share = Math.max(0, Math.min(1, horseIdx >= 0 ? (shares[horseIdx] ?? 0) : 0));
    const pct = Math.round(share * 100);
    const count = Math.round(share * players);
    const maxShare = Math.max(...shares);
    const minShare = Math.min(...shares);
    const estPts = pointsFor(0, share);
    const cCount = horseIdx >= 0 ? (this.crowdData.carrots?.[horseIdx] ?? 0) : 0;
    const bCount = horseIdx >= 0 ? (this.crowdData.bells?.[horseIdx] ?? 0) : 0;

    textEl.textContent = `${pct}% (${count}/${players})`;
    if (actionsEl) {
      actionsEl.innerHTML = `<span class="crowd-mini-pair" title="Community carrots on ${horse.name}"><span class="icon-slot icon-xs">${ICONS.carrot}</span>${cCount}</span><span class="crowd-mini-sep">·</span><span class="crowd-mini-pair" title="Community bells on ${horse.name}"><span class="icon-slot icon-xs">${ICONS.bell}</span>${bCount}</span>`;
      actionsEl.classList.remove('hidden');
    }
    fillEl.style.width = `${Math.max(4, pct)}%`;
    if (pal) fillEl.style.background = pal.silk;

    if (share >= maxShare - 0.001 && pct > 0) {
      badgeEl.textContent = `FAV · +${estPts}`;
      badgeEl.className = 'spot-crowd-badge fav';
    } else if (share <= minShare + 0.02 || pct <= 12) {
      badgeEl.textContent = `LONG SHOT · +${estPts}`;
      badgeEl.className = 'spot-crowd-badge good';
    } else {
      badgeEl.textContent = `+${estPts} PTS`;
      badgeEl.className = 'spot-crowd-badge';
    }
  }

  private setupPaddockActions() {
    const btnCarrot = document.getElementById('btn-carrot');
    const btnBell = document.getElementById('btn-bell');
    const btnLock = document.getElementById('btn-lock-tip');

    btnCarrot?.addEventListener('click', () => {
      if (this.isRaceClosed() || this.isRaceFinished() || (!IS_MOCK_MODE && this.lockedTip !== null)) return;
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
      this.advancePaddockGuide(4);
    });

    btnBell?.addEventListener('click', () => {
      if (this.isRaceClosed() || this.isRaceFinished() || (!IS_MOCK_MODE && this.lockedTip !== null)) return;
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
      this.advancePaddockGuide(4);
    });

    btnLock?.addEventListener('click', async () => {
      await this.confirmAndLockTip();
    });
  }

  private isPaddockGuideDone(): boolean {
    try {
      return window.localStorage.getItem(STORAGE_PADDOCK_GUIDE_DONE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private initPaddockGuide() {
    if (this.todayData?.returning || this.lockedTip || this.isRaceClosed() || this.isRaceFinished() || this.isPaddockGuideDone()) {
      this.clearPaddockGuideUI();
      return;
    }
    if (this.paddockGuideStep === 0) {
      this.paddockGuideStep = 1;
    }
    window.requestAnimationFrame(() => {
      this.renderPaddockGuide();
      window.setTimeout(() => {
        if (this.paddockGuideStep > 0 && this.currentScreen === 'paddock') {
          this.positionOnboardingSpotlight();
        }
      }, 360);
    });
  }

  private advancePaddockGuide(nextStep: 2 | 3 | 4) {
    if (this.paddockGuideStep === 0 || this.isPaddockGuideDone() || this.lockedTip) return;
    if (nextStep > this.paddockGuideStep) {
      this.paddockGuideStep = nextStep;
      this.renderPaddockGuide();
    }
  }

  private dismissPaddockGuide() {
    this.paddockGuideStep = 0;
    try {
      window.localStorage.setItem(STORAGE_PADDOCK_GUIDE_DONE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    this.clearPaddockGuideUI();
  }

  private clearPaddockGuideUI() {
    document.getElementById('onboarding-spotlight')?.classList.add('hidden');
  }

  private renderPaddockGuide() {
    const overlay = document.getElementById('onboarding-spotlight');
    const stepPill = document.getElementById('onboard-step-pill');
    const titleEl = document.getElementById('onboard-title');
    const descEl = document.getElementById('onboard-desc');
    const hintEl = document.getElementById('onboard-tap-hint');
    const nextBtn = document.getElementById('btn-onboard-next');
    if (!overlay || !stepPill || !titleEl || !descEl || !hintEl || !nextBtn) return;

    if (
      this.paddockGuideStep === 0 ||
      this.currentScreen !== 'paddock' ||
      this.lockedTip ||
      this.isRaceClosed() ||
      this.isRaceFinished()
    ) {
      this.clearPaddockGuideUI();
      return;
    }

    if (this.paddockGuideStep === 1) {
      stepPill.textContent = 'STEP 1 OF 4';
      titleEl.textContent = 'Pick Your Winner';
      descEl.textContent =
        'After the guide, tap any of the 6 runners above to inspect their card. Long-shot winners earn far more points than favorites.';
      hintEl.textContent = 'Look at the highlighted runners, then tap Next';
      nextBtn.textContent = 'Next';
    } else if (this.paddockGuideStep === 2) {
      stepPill.textContent = 'STEP 2 OF 4';
      titleEl.textContent = 'Read Stats & Track Fit';
      descEl.textContent =
        'Speed sets early burst pace, Stamina holds the finish, Mud/Snow/Night Fit shows track boost or drag, and Nerves show calm vs easily rattled.';
      hintEl.textContent = 'Tap Next to continue';
      nextBtn.textContent = 'Next';
    } else if (this.paddockGuideStep === 3) {
      stepPill.textContent = 'STEP 3 OF 4';
      titleEl.textContent = 'Play a Free Edge (Optional)';
      descEl.textContent =
        'Feed a Carrot to boost your horse late, or ring a Bell to rattle a rival. Adding an edge is completely free.';
      hintEl.textContent = 'Tap Next to continue';
      nextBtn.textContent = 'Next';
    } else {
      stepPill.textContent = 'STEP 4 OF 4';
      titleEl.textContent = 'Lock In Your Daily Tip';
      descEl.textContent =
        'Finish the guide, then tap the lock-in button below to make your daily tip. Come back when the gates open to watch the race!';
      hintEl.textContent = 'Finish the guide to lock in your tip';
      nextBtn.textContent = "Got it, Let's Play";
    }

    overlay.classList.remove('hidden');
    window.requestAnimationFrame(() => this.positionOnboardingSpotlight());
  }

  private positionOnboardingSpotlight() {
    const overlay = document.getElementById('onboarding-spotlight');
    const topPane = document.getElementById('onboard-blur-top');
    const bottomPane = document.getElementById('onboard-blur-bottom');
    const leftPane = document.getElementById('onboard-blur-left');
    const rightPane = document.getElementById('onboard-blur-right');
    const ring = document.getElementById('onboard-focus-ring');
    const blocker = document.getElementById('onboard-focus-blocker');
    const dialog = document.getElementById('onboard-dialog');
    if (!overlay || overlay.classList.contains('hidden') || !topPane || !bottomPane || !leftPane || !rightPane || !ring || !blocker || !dialog) {
      return;
    }

    const targetId =
      this.paddockGuideStep === 1
        ? 'selector-rail'
        : this.paddockGuideStep === 2
          ? 'spot-traits-grid'
          : this.paddockGuideStep === 3
            ? 'action-toggles'
            : 'btn-lock-tip';
    const target = document.getElementById(targetId);
    if (!target) return;
    // Inline posts must not move the surrounding Reddit feed when the guide advances.

    const r = target.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 6;

    const hx1 = Math.max(0, Math.round(r.left - pad));
    const hy1 = Math.max(0, Math.round(r.top - pad));
    const hx2 = Math.min(vw, Math.round(r.right + pad));
    const hy2 = Math.min(vh, Math.round(r.bottom + pad));

    // Four blurred scrim panes around the crisp cutout hole
    Object.assign(topPane.style, {
      top: '0px',
      left: '0px',
      width: `${vw}px`,
      height: `${hy1}px`,
    });
    Object.assign(bottomPane.style, {
      top: `${hy2}px`,
      left: '0px',
      width: `${vw}px`,
      height: `${Math.max(0, vh - hy2)}px`,
    });
    Object.assign(leftPane.style, {
      top: `${hy1}px`,
      left: '0px',
      width: `${hx1}px`,
      height: `${Math.max(0, hy2 - hy1)}px`,
    });
    Object.assign(rightPane.style, {
      top: `${hy1}px`,
      left: `${hx2}px`,
      width: `${Math.max(0, vw - hx2)}px`,
      height: `${Math.max(0, hy2 - hy1)}px`,
    });

    // Crisp focus ring directly around the highlighted UI target
    Object.assign(ring.style, {
      top: `${hy1}px`,
      left: `${hx1}px`,
      width: `${Math.max(0, hx2 - hx1)}px`,
      height: `${Math.max(0, hy2 - hy1)}px`,
    });
    Object.assign(blocker.style, {
      top: `${hy1}px`,
      left: `${hx1}px`,
      width: `${Math.max(0, hx2 - hx1)}px`,
      height: `${Math.max(0, hy2 - hy1)}px`,
    });

    // Center the onboarding card inside the middle of the game without obscuring the highlighted element
    const dRect = dialog.getBoundingClientRect();
    const dh = dRect.height || 160;
    const margin = 12;
    const idealTop = Math.round((vh - dh) / 2);

    let chosenTop = idealTop;
    const overlapsHole = idealTop < hy2 + margin && idealTop + dh > hy1 - margin;
    if (overlapsHole) {
      const spaceAbove = hy1 - margin * 2;
      const spaceBelow = vh - hy2 - margin * 2;
      if (spaceBelow >= dh && (hy1 + hy2) / 2 < vh / 2) {
        chosenTop = hy2 + margin;
      } else if (spaceAbove >= dh) {
        chosenTop = hy1 - dh - margin;
      } else if (spaceBelow >= spaceAbove) {
        chosenTop = Math.min(vh - dh - margin, hy2 + margin);
      } else {
        chosenTop = Math.max(margin, hy1 - dh - margin);
      }
    }

    chosenTop = Math.max(margin, Math.min(vh - dh - margin, Math.round(chosenTop)));
    dialog.style.top = `${chosenTop}px`;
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
    const jockeyCanvas = document.getElementById('hero-jockey-portrait') as HTMLCanvasElement | null;
    if (heroCanvas) renderHorsePortraitToCanvas(heroCanvas, horse.id, 3, this.getHorseOutfit(horse.id));
    if (jockeyCanvas) renderJockeyPortraitToCanvas(jockeyCanvas, horse.id, 3);
    if (pedestal && animate) this.retriggerClass(pedestal, 'anim-pop');

    const laneEl = document.getElementById('hero-lane');
    const nameEl = document.getElementById('hero-name');
    const typeEl = document.getElementById('hero-type');
    const formEl = document.getElementById('hero-form');
    const weatherNote = document.getElementById('hero-weather-note');
    const bioEl = document.getElementById('hero-bio');
    const speedPips = document.getElementById('hero-speed-pips');
    const speedNum = document.getElementById('hero-speed-num');
    const staminaPips = document.getElementById('hero-stamina-pips');
    const staminaNum = document.getElementById('hero-stamina-num');
    const mudBox = document.getElementById('hero-mud-box');
    const mudVal = document.getElementById('hero-mud-val');
    const nervesBox = document.getElementById('hero-nerves-box');
    const nervesVal = document.getElementById('hero-nerves-val');


    const defaultName = HORSE_PALETTES[horse.id]?.name;
    const guestProfile = GUEST_HORSES.find(candidate => displayHorseName(candidate.name) === horse.name);
    const isDefaultHorse =
      !defaultName || horse.name.trim().toLowerCase() === defaultName.trim().toLowerCase();

    if (laneEl) {
      laneEl.textContent = `#${horse.id}`;
      let guestPill = document.getElementById('hero-guest-tag');
      if (!guestPill) {
        guestPill = document.createElement('span');
        guestPill.id = 'hero-guest-tag';
        guestPill.className = 'hero-guest-tag';
        guestPill.textContent = 'Guest runner';
        laneEl.after(guestPill);
      }
      guestPill.classList.toggle('hidden', !horse.guest);
    }
    if (nameEl) nameEl.textContent = horse.name;
    if (typeEl) {
      if (horse.type && horse.type.trim()) {
        typeEl.textContent = horse.guest ? `Guest · ${horse.type.trim()}` : horse.type.trim();
        typeEl.classList.remove('hidden');
      } else {
        typeEl.textContent = '';
        typeEl.classList.add('hidden');
      }
    }
    // U7: Today's story headlines plaque + per-horse mood line (hidden when absent)
    const headlinesEl = document.getElementById('paddock-headlines');
    const headlinesText = document.getElementById('paddock-headlines-text');
    const headlines = (this.todayData.headlines ?? []).filter((s) => Boolean(s?.trim()));
    if (headlinesEl && headlinesText) {
      if (headlines.length > 0) {
        headlinesText.textContent = headlines.slice(0, 2).join(' · ');
        headlinesEl.classList.remove('hidden');
      } else {
        headlinesEl.classList.add('hidden');
      }
    }
    const moodEl = document.getElementById('hero-mood');
    if (moodEl) {
      if (horse.mood && horse.mood.trim()) {
        moodEl.textContent = horse.mood.trim();
        moodEl.classList.remove('hidden');
      } else {
        moodEl.textContent = '';
        moodEl.classList.add('hidden');
      }
    }
    const stableCreditEl = document.getElementById('hero-stable-credit');
    if (stableCreditEl) {
      const creditText = this.formatHorseStableCredit(horse.id, false);
      stableCreditEl.textContent = creditText;
      stableCreditEl.classList.toggle('hidden', !creditText);
    }
    if (bioEl) {
      const pal = HORSE_PALETTES[horse.id];
      const bioText = guestProfile?.bio ?? (isDefaultHorse ? (HORSE_BIOS[horse.id] ?? '') : '');
      const teaser = document.getElementById('hero-bio-teaser');
      if (bioText) {
        if (teaser) teaser.textContent = bioText;
        bioEl.dataset.fullBio = bioText;
        bioEl.style.borderLeftColor = horse.silk || pal?.silk || '';
        bioEl.classList.remove('hidden');
      } else {
        if (teaser) teaser.textContent = '';
        delete bioEl.dataset.fullBio;
        bioEl.classList.add('hidden');
      }
    }

    this.renderHeroCrowdBacking(horse);
    if (formEl) {
      formEl.innerHTML = horse.form
        .map((pos, idx) => `<span class="form-stamp ${pos === 1 ? 'win' : ''}" style="--i:${idx}">${pos}</span>`)
        .join('');
    }

    const track = this.activeVisualTrack;
    const { label: fitLabel, fit: activeFit } = this.getHorseTrackFit(horse, track);
    const trackFitLabelEl = document.getElementById('hero-trackfit-label');

    if (weatherNote) {
      if (track === 'muddy' && activeFit === 'loves') {
        weatherNote.textContent = "Thrives on today's muddy track";
        weatherNote.className = 'spot-weather-note good';
      } else if (track === 'muddy' && activeFit === 'hates') {
        weatherNote.textContent = "Struggles on today's muddy track";
        weatherNote.className = 'spot-weather-note warn';
      } else if (track === 'snow' && activeFit === 'loves') {
        weatherNote.textContent = "Glides over today's snow track";
        weatherNote.className = 'spot-weather-note good';
      } else if (track === 'snow' && activeFit === 'hates') {
        weatherNote.textContent = 'Heavy snow will drain late stamina';
        weatherNote.className = 'spot-weather-note warn';
      } else if (track === 'night' && activeFit === 'loves') {
        weatherNote.textContent = 'Shines under the warm night floodlights';
        weatherNote.className = 'spot-weather-note good';
      } else if (track === 'night' && activeFit === 'hates') {
        weatherNote.textContent = 'Can get rattled by floodlight shadows';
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

    if (trackFitLabelEl) {
      trackFitLabelEl.textContent = fitLabel;
    }
    if (mudBox && mudVal) {
      mudVal.textContent = activeFit.charAt(0).toUpperCase() + activeFit.slice(1);
      mudBox.className = `spot-trait-box trait-interactive ${activeFit === 'loves' ? 'good' : activeFit === 'hates' ? 'warn' : ''}`;
    }

    if (nervesBox && nervesVal) {
      nervesVal.textContent = horse.nerves.charAt(0).toUpperCase() + horse.nerves.slice(1);
      nervesBox.className = `spot-trait-box ${horse.nerves === 'nervous' ? 'warn' : ''}`;
    }

    this.refreshActionButtons();
    this.renderPaddockGallopFrame();
  }

  private refreshActionButtons() {
    const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
    if (!horse) return;

    const actionToggles = document.getElementById('action-toggles');
    const btnCarrot = document.getElementById('btn-carrot') as HTMLButtonElement | null;
    const btnBell = document.getElementById('btn-bell') as HTMLButtonElement | null;
    const labelCarrot = document.getElementById('label-carrot');
    const bellRow = document.getElementById('bell-target-row');
    const bellChips = document.getElementById('bell-target-chips');
    const btnLock = document.getElementById('btn-lock-tip');

    const isClosed = this.isRaceClosed();
    const isFinished = this.isRaceFinished();
    // Once your tip is locked on the server, the carrot/bell went with it: browsing other horses can't add one.
    const tippingDisabled = isClosed || isFinished || (!IS_MOCK_MODE && this.lockedTip !== null);

    actionToggles?.classList.toggle('hidden', tippingDisabled);
    if (btnCarrot) btnCarrot.disabled = tippingDisabled;
    if (btnBell) btnBell.disabled = tippingDisabled;

    btnCarrot?.classList.toggle('active', !tippingDisabled && this.actionKind === 'carrot');
    btnBell?.classList.toggle('active', !tippingDisabled && this.actionKind === 'bell');

    const labelBell = document.getElementById('label-bell');
    if (labelCarrot) {
      labelCarrot.textContent = this.actionKind === 'carrot' ? 'Carrot ✓' : 'Carrot';
    }
    if (labelBell) {
      labelBell.textContent =
        this.actionKind === 'bell' && this.bellTargetId ? `Bell · #${this.bellTargetId}` : 'Bell';
    }

    if (!tippingDisabled && this.actionKind === 'bell' && bellRow && bellChips) {
      bellRow.classList.remove('hidden');
      bellChips.innerHTML = '';
      this.todayData.horses
        .filter((h) => h.id !== horse.id)
        .forEach((rival) => {
          const pal = resolveHorsePalette(rival.id);
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `rival-chip ${this.bellTargetId === rival.id ? 'active' : ''}`;
          chip.title = `Ring brass bell on #${rival.id} ${rival.name}`;
          chip.innerHTML = `<span class="silk-dot" style="background:${pal.silk}"></span><span>#${rival.id}</span><span class="rival-chip-name">${this.getShortHorseLabel(rival.name)}</span>`;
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
      const isServerLocked = !IS_MOCK_MODE && this.lockedTip !== null;

      if (isFinished && this.lockedTip !== null) {
        const backed = this.todayData.horses.find((h) => h.id === this.lockedTip?.horseId);
        btnLock.textContent = this.hasRevealedResults
          ? `Daily Ticket Locked (#${backed?.id ?? ''}) · View Results`
          : `Daily Ticket Locked (#${backed?.id ?? ''}) · Watch Race`;
      } else if (isFinished) {
        btnLock.textContent = this.hasRevealedResults ? 'Race Finished · View Results' : 'Race Ready · Watch the Race';
      } else if (isClosed) {
        btnLock.textContent = 'Tips closed, race starting';
      } else if (isServerLocked) {
        const backed = this.todayData.horses.find((h) => h.id === this.lockedTip?.horseId);
        btnLock.textContent = `Daily Ticket Locked (#${backed?.id ?? ''}) · Return to Track`;
      } else {
        // Long names (a player's bought username, up to 20 chars) shrink to the short label so the button stays one line.
        const label = horse.name.length > 14 ? `#${horse.id}` : `#${horse.id} ${horse.name}`;
        btnLock.textContent =
          this.lockedTip && this.lockedTip.horseId === horse.id
            ? `Return to Track (${label})`
            : this.lockedTip
              ? `Switch Ticket to ${label}`
              : `Lock in ${label}`;
      }
    }
  }

  private refreshLockedBannerAndRail() {
    this.refreshTakeButton();
    const ticketBtn = document.getElementById('btn-paddock-ticket');
    const rail = document.getElementById('selector-rail');

    ticketBtn?.classList.toggle('hidden', !this.lockedTip);

    if (rail) {
      rail.querySelectorAll('.portrait-tile').forEach((tile, idx) => {
        const h = this.todayData.horses[idx];
        tile.classList.toggle('is-locked-pick', !!this.lockedTip && h?.id === this.lockedTip.horseId);
      });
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
    if (this.isRaceFinished()) {
      sound.playButtonTap();
      if (this.hasRevealedResults) {
        this.showScreen('results');
      } else {
        this.showScreen('race', { autoStartRace: false });
      }
      return;
    }

    if (this.isRaceClosed()) {
      sound.playButtonTap();
      this.showToast('Tips closed, race starting');
      this.showScreen('race', { autoStartRace: false });
      return;
    }

    // On the real server, tips are permanently locked once submitted (1 per user per day)
    if (!IS_MOCK_MODE && this.lockedTip !== null) {
      sound.playButtonTap();
      this.showScreen('race', { autoStartRace: false });
      return;
    }

    const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
    if (!horse) return;

    let actionPayload: { kind: 'carrot' | 'bell'; horseId: number } | undefined;
    if (this.actionKind === 'carrot') {
      actionPayload = { kind: 'carrot', horseId: horse.id };
    } else if (this.actionKind === 'bell' && this.bellTargetId) {
      actionPayload = { kind: 'bell', horseId: this.bellTargetId };
    }

    const candidateTip: Tip = {
      horseId: horse.id,
      action: actionPayload,
    };

    try {
      await submitTip(candidateTip);
    } catch (err) {
      if (!IS_MOCK_MODE) {
        const msg = err instanceof Error ? err.message : 'Could not submit tip';
        this.showToast(msg);
        return;
      }
    }

    this.lockedTip = candidateTip;
    this.dismissPaddockGuide();
    const prevHay = this.stableState.hay;
    if (IS_MOCK_MODE) {
      this.savePersistedTip(this.todayData.day, this.lockedTip);
      awardMockHay(this.todayData.day, 'tip', TIP_HAY);
    }

    // Crowd picks and tip Hay/streak update right after tipping on the live server
    const [freshCrowd, freshStable] = await Promise.all([
      fetchCrowd(this.todayData.day).catch(() => null),
      fetchStableState(this.todayData.day).catch(() => null),
    ]);
    if (freshCrowd) {
      this.crowdData = freshCrowd;
      this.refreshRailCrowdBadges();
    }
    if (freshStable && freshStable.available) {
      this.stableState = freshStable;
      this.refreshHayUI();
      if (freshStable.hay > prevHay) {
        window.setTimeout(() => sound.playHayEarn(), 260);
      }
    }

    // In local mock mode without a fixture, reflect the user's carrot/bell edge in the simulated race
    if (IS_MOCK_MODE && !new URLSearchParams(window.location.search).get('fixture')) {
      await this.resimulateMockResultWithTip();
    }

    this.refreshLockedBannerAndRail();
    sound.playTicketStamp();
    this.showToast(`Ticket printed for #${horse.id} ${horse.name}`);
    this.showScreen('race', { autoStartRace: false });
  }

  /* ------------------------------------------------------------------------
     SCREEN 3A: ON-TRACK PRE-RACE WAITING STATE (HORSES IDLING AT GATES)
     ------------------------------------------------------------------------ */
  private syncRaceCanvasResolution(): boolean {
    const canvas = document.getElementById('raceCanvas') as HTMLCanvasElement | null;
    const stage = document.getElementById('canvas-stage');
    if (!canvas) return false;
    const baseH = 228;
    const rect = stage?.getBoundingClientRect();
    let baseW: number;
    if (rect && rect.width > 40 && rect.height > 40) {
      baseW = Math.round(baseH * (rect.width / rect.height));
      baseW = Math.max(216, Math.min(640, baseW));
    } else {
      const isPortraitMobile = window.innerWidth <= 540 && window.innerHeight > window.innerWidth;
      baseW = isPortraitMobile ? 216 : 440;
    }
    // 2x HiDPI pixel backing: 1.0x view = crisp 2x2 square pixels; 1.5x cut-in zoom = exact 3x3 integer pixels!
    const targetW = baseW * 2;
    const targetH = baseH * 2;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      return true;
    }
    return false;
  }

  private setupCanvasRenderer() {
    const canvas = document.getElementById('raceCanvas') as HTMLCanvasElement;
    if (!canvas) return;
    this.syncRaceCanvasResolution();
    this.canvasCtx = canvas.getContext('2d')!;
    this.trackRenderer = new RaceTrackRenderer(
      this.todayData.horses,
      this.todayData.conditions,
      this.todayData.day,
      this.activeVisualTrack
    );
    this.trackRenderer.setOutfits(extractOutfitsFromStable(this.stableState.horses));
    window.addEventListener('resize', () => {
      const prevW = canvas.width;
      this.syncRaceCanvasResolution();
      if (canvas.width !== prevW && this.currentScreen === 'race' && !this.isRacing) {
        this.trackRenderer.render(this.canvasCtx, [0, 0, 0, 0, 0, 0], this.idleTick, {
          isRacing: false,
          finished: false,
        });
      }
    });

    // Interactive Tap-to-Cheer during live race (purely visual/audio delight)
    let lastCheerAt = 0;
    const triggerLiveCheer = () => {
      if (!this.isRacing || this.currentScreen !== 'race') return;
      const now = Date.now();
      if (now - lastCheerAt < 180) return;
      lastCheerAt = now;
      this.trackRenderer.triggerCheerBurst(this.lockedTip?.horseId ?? this.lastLeaderId ?? 1);
      sound.playCrowdCheerBurst();
    };
    canvas.addEventListener('click', triggerLiveCheer);
    document.addEventListener('keydown', (e) => {
      // Never intercept Spacebar in inline Reddit feed mode (avoids scroll traps)
      if (this.webViewMode !== 'expanded') return;
      if (e.code === 'Space' && this.isRacing && this.currentScreen === 'race') {
        e.preventDefault();
        triggerLiveCheer();
      }
    });
  }

  private enterPreRaceGatesState() {
    this.refreshTakeButton();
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

    const isUnwatchedFinished =
      this.todayData.status === 'finished' && !this.hasWatchedOfficialFinish && this.resultData !== null;
    const isClosed = this.isRaceClosed() && !this.isRaceFinished();
    const readyOverlay = document.getElementById('race-ready-overlay');
    const readyEyebrow = document.getElementById('race-ready-eyebrow');
    const preraceBadge = document.getElementById('prerace-call-badge');
    const bigTimer = document.getElementById('big-timer-display');

    ticketStrip?.classList.toggle('hidden', (isUnwatchedFinished || isClosed) && this.lockedTip === null);
    preraceBar?.classList.toggle('hidden', isUnwatchedFinished);
    preraceBar?.classList.toggle('is-closed', isClosed);
    liveBar?.classList.add('hidden');
    orderTicker?.classList.add('hidden');
    postBadge?.classList.toggle('hidden', isUnwatchedFinished);
    readyOverlay?.classList.toggle('hidden', !isUnwatchedFinished);
    if (readyEyebrow) {
      const dayStr = String(this.todayData.day).padStart(2, '0');
      readyEyebrow.textContent = `DAY ${dayStr} · OFFICIAL RACE READY`;
    }

    if (hudDot) hudDot.className = 'hud-dot locked';
    if (hudPhase) {
      hudPhase.textContent = isUnwatchedFinished
        ? 'OFFICIAL RACE READY'
        : isClosed
          ? 'TIPS CLOSED · RACE STARTING'
          : 'AT THE GATES';
    }
    if (preraceBadge) {
      preraceBadge.textContent = isClosed ? 'TIPS CLOSED' : 'POST TIME';
    }
    bigTimer?.classList.toggle('hidden', isClosed);

    // Populate ticket details
    const portrait = document.getElementById('ticket-portrait') as HTMLCanvasElement | null;
    if (portrait) renderHorsePortraitToCanvas(portrait, horse.id, 2, this.getHorseOutfit(horse.id));

    const nameEl = document.getElementById('ticket-horse-name');
    const payoffEl = document.getElementById('ticket-payoff');
    const tacticIcon = document.getElementById('ticket-tactic-icon');
    const tacticText = document.getElementById('ticket-tactic-text');
    const preraceHint = document.getElementById('prerace-hint');
    const changeTipBtn = document.getElementById('btn-change-tip');
    const startNowBtn = document.getElementById('btn-start-race-now');

    // Keep Ticket Strip action concise
    if (changeTipBtn) {
      changeTipBtn.textContent = 'Paddock';
    }
    if (startNowBtn) {
      startNowBtn.classList.toggle('hidden', !IS_MOCK_MODE || isClosed);
    }
    document.getElementById('btn-practice-race')?.classList.toggle('hidden', isClosed || isUnwatchedFinished);

    if (nameEl) nameEl.textContent = `#${horse.id} ${horse.name}`;

    if (this.crowdData) {
      const idx = this.getHorseIndex(horse.id);
      const share = idx >= 0 ? (this.crowdData.share[idx] ?? 0.16) : 0.16;
      const estPts = pointsFor(0, share);
      if (payoffEl) payoffEl.textContent = `IF WINS: +${estPts} PTS`;
    } else if (payoffEl) {
      payoffEl.textContent = 'LOCKED · POINTS UPDATING';
    }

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
      if (isClosed) {
        preraceHint.textContent = 'Tips closed, race starting';
      } else {
        const tipsterText = this.crowdData ? ` · ${this.crowdData.players} tipsters` : '';
        // Real post time in the viewer's own clock (00:00 UTC is 04:00 in the UAE, 05:30 in India).
        const closesMs = this.todayData.closesAt ? new Date(this.todayData.closesAt).getTime() : NaN;
        const gateTime = Number.isFinite(closesMs)
          ? new Date(closesMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : '00:00';
        preraceHint.textContent = `Gates open at ${gateTime}${tipsterText}`;
      }
    }

    // Start live idle animation of the 6 horses waiting in the starting gates!
    this.trackRenderer.resetCamera();
    this.trackRenderer.setTipHorse(this.lockedTip ? this.lockedTip.horseId : isUnwatchedFinished || isClosed ? -1 : horse.id);
    this.startIdleLoop();

    // Start track weather and crowd murmur ambience
    sound.startTrackAmbience(this.activeVisualTrack, this.todayData.conditions.crowd);

    // Start live ticking countdown or poll for closed race result
    if (!isUnwatchedFinished) {
      if (isClosed) {
        if (!IS_MOCK_MODE) {
          this.pollForOfficialResult();
        }
      } else {
        this.startCountdownLoop();
      }
    }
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
        if (this.resultData) {
          this.startLiveRace('live');
        } else {
          this.todayData.status = 'closed';
          const preraceBar = document.getElementById('prerace-controls-bar');
          const preraceBadge = document.getElementById('prerace-call-badge');
          const bigTimer = document.getElementById('big-timer-display');
          const preraceHint = document.getElementById('prerace-hint');
          preraceBar?.classList.add('is-closed');
          this.refreshTakeButton();
          if (preraceBadge) preraceBadge.textContent = 'TIPS CLOSED';
          bigTimer?.classList.add('hidden');
          if (preraceHint) preraceHint.textContent = 'Tips closed, race starting';
          this.pollForOfficialResult();
        }
      }
    }, 1000);
  }

  private async pollForOfficialResult() {
    const hudPhase = document.getElementById('hud-phase-label');
    if (hudPhase) hudPhase.textContent = 'TIPS CLOSED · RACE STARTING';

    try {
      const res = await fetchResult(this.todayData.day, this.todayData, this.crowdData);
      if (res) {
        this.todayData.status = 'finished';
        this.resultData = res;
        this.startLiveRace('live');
        return;
      }
    } catch {
      // Wait and retry
    }

    if (this.currentScreen === 'race' && !this.isRacing) {
      window.setTimeout(() => {
        if (this.currentScreen === 'race' && !this.isRacing) {
          this.pollForOfficialResult();
        }
      }, 4000);
    }
  }

  private stopCountdownLoop() {
    if (this.countdownInterval) {
      window.clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
  }

  private updateTimerDisplay(animateTick: boolean) {
    const hrs = Math.floor(this.remainingCountdownSeconds / 3600);
    const mins = Math.floor((this.remainingCountdownSeconds % 3600) / 60);
    const secs = this.remainingCountdownSeconds % 60;
    const formatted =
      hrs > 0
        ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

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
  private startLiveRace(mode: 'live' | 'replay' = 'replay') {
    if (!this.resultData) {
      this.showToast('Official race results are not ready yet');
      return;
    }
    this.stopIdleLoop();
    this.stopCountdownLoop();
    this.stopActiveRace();

    this.isRacing = true;
    this.isFreezeHold = false;
    this.lastLeaderId = null;
    this.stumbleUntil = {};
    this.hesitateUntil = {};
    this.crowdPopups = {};
    this.photoFinishPositions = null;
    this.trackRenderer.resetCamera();
    this.trackRenderer.setPhaseTicks(this.resultData.replay?.phases, this.resultData.frames);
    const activeTipId = this.lockedTip?.horseId ?? (this.todayData.status === 'finished' ? -1 : this.selectedHorseId);
    this.trackRenderer.setTipHorse(activeTipId);
    this.initRunningOrderStrip(activeTipId);
    document.getElementById('canvas-stage')?.classList.remove('photo-freeze');
    document.getElementById('race-ready-overlay')?.classList.add('hidden');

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

    // Gate-break micro-shake + bugle call + live crowd cheer (hoofbeats begin the instant the gates burst open!)
    if (theater) this.retriggerClass(theater, 'anim-shake');
    sound.playGateOpenAndBugle();
    sound.startRaceCrowd(this.todayData.conditions.crowd);
    sound.startWeatherForTrack(this.activeVisualTrack);

    let frameIdx = 0;
    let flashFired = false;
    const frames = this.resultData.frames;
    const eventsByTick = new Map<number, RaceEvent[]>();
    for (const ev of this.resultData.events) {
      const list = eventsByTick.get(ev.t);
      if (list) list.push(ev);
      else eventsByTick.set(ev.t, [ev]);
    }
    const callLineEl = commentary?.closest('.call-line') ?? null;
    callLineEl?.classList.remove('is-crowd-moment', 'is-big-call');
    callBadge?.classList.remove('is-crowd-moment');
    const liveLabel = this.practiceSaved ? 'PRACTICE' : 'LIVE CALL';
    if (callBadge) callBadge.textContent = liveLabel;

    const isCinemaReplay = mode === 'replay';
    const replay = this.resultData.replay;
    const closeFinish = isCinemaReplay ? replay?.closeFinish : undefined;
    // Live post-time race: brisk steady gallop (~16-19s, no slow-mo or zoom).
    // Replay (U9): steady full-gallop pace (~25-33s on the longer 2600px track);
    // real slow motion + leg zoom ONLY when replay.closeFinish is set!
    const liveNormalPace =
      frames.length > 0 ? [{ from: 0, to: frames.length, rate: 0.45 }] : undefined;
    const activePace = isCinemaReplay
      ? buildCinematicPace(replay, frames.length) ?? liveNormalPace
      : liveNormalPace;
    const baseSteadyRate = activePace?.[0]?.rate ?? 0.32;
    const cutInMoments = isCinemaReplay ? (replay?.moments ?? []).slice(0, 2) : [];
    const firedMoments = new Set<number>();
    const cutInCard = document.getElementById('cutin-card');
    cutInCard?.classList.add('hidden');
    const totalSteps = totalStepsFor(activePace, frames.length);
    const finishTick = replay?.finishTick ?? frames.findIndex((f) => f.some((p) => p >= 1000));
    const winnerId = this.resultData.order[0];
    const rawPause = IS_MOCK_MODE ? new URLSearchParams(window.location.search).get('pause') : null;
    const pauseTickParam = rawPause !== null && rawPause.trim() !== '' ? Number(rawPause) : NaN;
    const pauseAtTick = Number.isInteger(pauseTickParam) && pauseTickParam >= 0 ? Math.min(pauseTickParam, frames.length - 1) : null;

    if (pauseAtTick !== null) {
      const pos = frames[pauseAtTick];
      this.trackRenderer.render(this.canvasCtx, pos, pauseAtTick, {
        isRacing: true,
        finished: pos.some((p) => p >= 1000),
        stumbleUntil: this.stumbleUntil,
        hesitateUntil: this.hesitateUntil,
        crowdPopups: this.crowdPopups,
        snapCamera: true,
      });
      this.updateRunningOrderStrip(pos, pos.every((p) => p >= 1000) ? this.resultData.order : undefined);
      const pausedPhase = phaseAtTick(pauseAtTick, replay?.phases);
      if (hudPhase) {
        hudPhase.textContent = pausedPhase ? `${PHASE_LABELS[pausedPhase]} · T${pauseAtTick}` : `PAUSED · TICK ${pauseAtTick}`;
      }
      return;
    }

    let stepFloat = 0;
    let animTick = 0;
    let smoothedRate = activePace?.[0]?.rate ?? 1;
    let lastProcessedTick = -1;
    let lastFrameTime = performance.now();
    let hudUpdateAccum = 0;
    let currentDrama = 0;
    let closeZoomAmount = 0;
    let gateHoldMs = isCinemaReplay ? 700 : 350;
    let gateBurstFired = false;
    let photoHoldState: {
      positions: number[];
      tick: number;
      elapsedMs: number;
      holdMs: number;
    } | null = null;

    const loop = () => {
      if (!this.isRacing) return;
      // Real elapsed time, not the rAF timestamp: some Reddit webviews hand rAF odd timestamps,
      // which let the race run up to 3x fast. This can never run faster than the wall clock.
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
      lastFrameTime = now;
      if (dt === 0) {
        this.raceRafId = window.requestAnimationFrame(loop);
        return;
      }

      // Crisp 0.35s starting-gate anticipation beat before gates burst open with dust puff!
      if (gateHoldMs > 0) {
        gateHoldMs -= dt * 1000;
        animTick += dt * 18;
        this.trackRenderer.render(this.canvasCtx, frames[0], 0, {
          isRacing: false,
          finished: false,
          dt,
          animTick,
        });
        if (gateHoldMs <= 0 && !gateBurstFired) {
          gateBurstFired = true;
          this.trackRenderer.spawnGateBreakBurst();
          sound.startGallop(this.activeVisualTrack, 60);
          if (theater) this.retriggerClass(theater, 'anim-shake');
        }
        this.raceRafId = window.requestAnimationFrame(loop);
        return;
      }

      // Animate dramatic red optical mirror wire sweep + crisp strobe flash during the 1.2s PHOTO freeze!
      if (this.isFreezeHold && photoHoldState) {
        photoHoldState.elapsedMs += dt * 1000;
        const wireSweep = Math.min(1, photoHoldState.elapsedMs / 240);
        const flashIntensity = Math.max(0, 1 - photoHoldState.elapsedMs / 220) * 0.92;
        const holdZoom = closeFinish ? Math.max(closeZoomAmount, 0.96) : 0;
        closeZoomAmount = holdZoom;
        this.trackRenderer.render(this.canvasCtx, photoHoldState.positions, photoHoldState.tick, {
          isRacing: true,
          finished: true,
          isFrozenStill: true,
          stumbleUntil: this.stumbleUntil,
          hesitateUntil: this.hesitateUntil,
          crowdPopups: this.crowdPopups,
          winnerId,
          showPhotoWire: true,
          wireSweepProgress: wireSweep,
          flashIntensity,
          dramaIntensity: replay?.photo ? 0.9 : 0.45,
          closeFinishZoom: closeFinish
            ? { amount: holdZoom, horseIds: closeFinish.horseIds, lockWire: true }
            : undefined,
          dt,
          timeScale: 0,
          animTick,
        });
        if (photoHoldState.elapsedMs >= photoHoldState.holdMs) {
          document.getElementById('canvas-stage')?.classList.remove('photo-freeze');
          this.isFreezeHold = false;
          // Resume hoofbeats for the remaining horses still galloping to the finish line!
          if (photoHoldState.positions.some((p) => p < 1000)) {
            sound.startGallop(this.activeVisualTrack, 40);
            sound.setGallopIntensity(0.85);
            sound.setGallopSlowMo(1);
          }
          photoHoldState = null;
        }
        this.raceRafId = window.requestAnimationFrame(loop);
        return;
      }

      if (stepFloat >= totalSteps) {
        this.updateRunningOrderStrip(frames[frames.length - 1], this.resultData?.order);
        this.stopActiveRace();
        sound.settleRaceCrowd();
        if (hudPhase) hudPhase.textContent = replay?.photo ? 'PHOTO FINISH' : this.practiceSaved ? 'PRACTICE FINISH' : 'OFFICIAL FINISH';
        if (commentary) commentary.textContent = this.practiceSaved ? 'Practice over: the real race runs at post time.' : 'Official finish confirmed at the wire!';
        callLineEl?.classList.remove('is-crowd-moment', 'is-big-call');
        callBadge?.classList.remove('is-crowd-moment');
        if (callBadge) callBadge.textContent = liveLabel;
        this.finishRevealTimer = window.setTimeout(() => {
          this.markWatchedAndShowResults('replay');
        }, 700);
        return;
      }

      // Smooth transition into real slow motion ONLY at closeFinish (zero abrupt speed drops)
      const peek = exactTickAt(stepFloat, activePace, frames.length);
      const rateAlpha = 1 - Math.exp(-6.0 * dt);
      smoothedRate += (peek.rate - smoothedRate) * rateAlpha;

      const rateRatio = smoothedRate / Math.max(0.05, peek.rate);
      stepFloat += ((dt * 1000) / REPLAY_STEP_MS) * rateRatio;

      const { tick: exactTick } = exactTickAt(stepFloat, activePace, frames.length);
      const currentTick = Math.floor(exactTick);

      // U9: Full gallop everywhere in the race; legs slow down ONLY during replay.closeFinish!
      const inCloseFinish = Boolean(
        closeFinish && exactTick >= closeFinish.from && exactTick <= closeFinish.to + 1
      );
      const slowRatio = inCloseFinish ? Math.max(0.26, Math.min(1, smoothedRate / Math.max(0.1, baseSteadyRate))) : 1;
      const legSpeedMult = inCloseFinish
        ? Math.max(0.28, slowRatio * 0.92)
        : currentTick > finishTick && finishTick >= 0
          ? 0.45
          : 1.05;
      animTick += dt * 30 * legSpeedMult;

      // Process EVERY event in (lastProcessedTick, currentTick] so fast pace (>1x) never drops events
      const tickEvents: RaceEvent[] = [];
      for (let t = lastProcessedTick + 1; t <= currentTick; t++) {
        const list = eventsByTick.get(t);
        if (list) tickEvents.push(...list);
      }
      lastProcessedTick = Math.max(lastProcessedTick, currentTick);

      if (tickEvents.length > 0) {
        let playedBell = false;
        let playedCarrot = false;
        let playedStumble = false;
        let hasCrowdMoment = false;
        let hasHighlight = false;
        let hasBigCall = false;

        for (const ev of tickEvents) {
          const isHesitate = ev.effect === 'hesitate';
          const isStumble =
            ev.effect === 'stumble' ||
            (ev.effect === undefined && (ev.text.includes('stumbles') || ev.kind === 'bell'));
          const targetHorseId =
            ev.horseId ??
            (isStumble ? this.todayData.horses.find((h) => ev.text.startsWith(h.name))?.id : undefined);

          if (isStumble && targetHorseId !== undefined) {
            this.stumbleUntil[targetHorseId] = Math.max(this.stumbleUntil[targetHorseId] ?? 0, currentTick + 14);
          } else if (isHesitate && targetHorseId !== undefined) {
            this.hesitateUntil[targetHorseId] = Math.max(this.hesitateUntil[targetHorseId] ?? 0, currentTick + 8);
          }

          if (ev.kind && targetHorseId !== undefined) {
            hasCrowdMoment = true;
            // Small icon popping over that horse for ~1 second in real time (no toast)
            const popupTicks = Math.max(8, Math.round(30 * Math.max(0.25, smoothedRate)));
            this.crowdPopups[targetHorseId] = {
              kind: ev.kind,
              startTick: currentTick,
              untilTick: currentTick + popupTicks,
            };
            if (ev.kind === 'bell' && !playedBell) {
              playedBell = true;
              sound.playBrassBell();
              if (isStumble) {
                window.setTimeout(() => sound.playStumble(), 65);
              }
            } else if (ev.kind === 'carrot' && !playedCarrot) {
              playedCarrot = true;
              sound.playCarrotSurge();
            }
          } else if (isStumble && !playedStumble) {
            playedStumble = true;
            sound.playStumble();
          }

          if (ev.highlight) hasHighlight = true;
          if (ev.size === 'big') hasBigCall = true;
        }

        if (commentary) {
          commentary.textContent = tickEvents.map((e) => e.text).join(' · ');
        }

        callLineEl?.classList.toggle('is-crowd-moment', hasCrowdMoment);
        callLineEl?.classList.toggle('is-big-call', hasBigCall);
        callBadge?.classList.toggle('is-crowd-moment', hasCrowdMoment);
        if (callBadge) {
          callBadge.textContent = hasCrowdMoment ? 'CROWD CALL' : hasBigCall ? 'STRETCH CALL' : liveLabel;
          if (hasCrowdMoment || hasHighlight || hasBigCall || playedStumble) {
            this.retriggerClass(callBadge, 'flash');
          }
        }
      }

      const rawPositions = interpolatePositions(frames, exactTick);
      // Smooth post-wire pull-up: horses decelerate right beyond the finish line instead of running off-screen
      const currentPositions = rawPositions.map((p) =>
        p <= 1000 ? p : 1000 + 22 * (1 - Math.exp(-(p - 1000) / 26))
      );
      const atOrPastFinish = (finishTick >= 0 && currentTick >= finishTick) || rawPositions.some((p) => p >= 1000);

      // Big crowd moments trigger a grandstand cheer burst only (no floating toast blocking the track; horses show their clean ~1s icon popups!)
      if (!atOrPastFinish) {
        for (let mIdx = 0; mIdx < cutInMoments.length; mIdx++) {
          if (firedMoments.has(mIdx)) continue;
          const m = cutInMoments[mIdx];
          if (currentTick >= m.t) {
            firedMoments.add(mIdx);
            this.trackRenderer.triggerCheerBurst(m.horseId);
          }
        }
      }

      // U9: Cinema letterbox bars + leg zoom engage ONLY during replay.closeFinish (never on normal/runaway finishes!)
      const isCloseFinishActive = Boolean(inCloseFinish && !atOrPastFinish);
      const targetDrama = isCloseFinishActive ? 0.85 : 0;
      const dramaAlpha = 1 - Math.exp(-7.5 * dt);
      currentDrama += (targetDrama - currentDrama) * dramaAlpha;

      const targetCloseZoom = isCloseFinishActive ? 1 : 0;
      const zoomAlpha = 1 - Math.exp(-(isCloseFinishActive ? 5.5 : 3.8) * dt);
      closeZoomAmount += (targetCloseZoom - closeZoomAmount) * zoomAlpha;

      // Crossing the wire: capture both photo compositions and fire the vintage SLR shutter.
      if (atOrPastFinish && !flashFired) {
        flashFired = true;
        cutInCard?.classList.add('hidden');
        const finishPositions = frames[Math.min(frames.length - 1, Math.max(0, finishTick >= 0 ? finishTick : currentTick))];
        this.photoFinishPositions = [...finishPositions];
        this.photoFinishTick = finishTick >= 0 ? finishTick : currentTick;

        const photoOpts = {
          secondId: this.resultData?.order[1],
          closeFinish: Boolean(this.resultData?.replay?.closeFinish || replay?.photo),
        };
        const photoCanvas = document.getElementById('photo-finish-canvas') as HTMLCanvasElement | null;
        if (photoCanvas) {
          this.trackRenderer.renderPhotoFinishZoom(
            photoCanvas,
            finishPositions,
            this.photoFinishTick,
            winnerId,
            this.stumbleUntil,
            'desktop',
            photoOpts
          );
        }
        const mobilePhotoCanvas = document.getElementById('photo-finish-canvas-mobile') as HTMLCanvasElement | null;
        if (mobilePhotoCanvas) {
          this.trackRenderer.renderPhotoFinishZoom(
            mobilePhotoCanvas,
            finishPositions,
            this.photoFinishTick,
            winnerId,
            this.stumbleUntil,
            'mobile',
            photoOpts
          );
        }

        const isTruePhoto = Boolean(replay?.photo);
        const holdMs = isTruePhoto ? 1200 : 480;

        // Authentic vintage SLR camera shutter + bright white flash + scanline viewfinder freeze on EVERY finish!
        sound.playPhotoShutter();
        if (photoFlash) this.retriggerClass(photoFlash, 'fire');
        sound.stopGallop();

        const freezeBadge = document.querySelector('#photo-freeze-hud .freeze-badge');
        if (freezeBadge) {
          freezeBadge.textContent = isTruePhoto ? 'PHOTO' : 'PHOTO FINISH · WIRE CAPTURED';
        }
        if (hudPhase) hudPhase.textContent = isTruePhoto ? 'PHOTO' : 'WIRE CAPTURED';

        this.updateRunningOrderStrip(finishPositions, this.resultData?.order);
        const stage = document.getElementById('canvas-stage');
        stage?.classList.add('photo-freeze');
        this.isFreezeHold = true;
        photoHoldState = {
          positions: finishPositions,
          tick: this.photoFinishTick,
          elapsedMs: 0,
          holdMs,
        };

        this.raceRafId = window.requestAnimationFrame(loop);
        return;
      }

      const currentPhase = phaseAtTick(currentTick, replay?.phases);
      const isStretchOrWire = currentPhase === 'stretch' || currentPhase === 'wire';

      this.trackRenderer.render(this.canvasCtx, currentPositions, exactTick, {
        isRacing: true,
        finished: atOrPastFinish,
        stumbleUntil: this.stumbleUntil,
        hesitateUntil: this.hesitateUntil,
        crowdPopups: this.crowdPopups,
        winnerId: atOrPastFinish ? winnerId : undefined,
        timeScale: slowRatio,
        dt,
        dramaIntensity: currentDrama,
        closeFinishZoom:
          closeFinish && closeZoomAmount > 0.005
            ? { amount: closeZoomAmount, horseIds: closeFinish.horseIds }
            : undefined,
        animTick,
        showSlowMoBug: isCloseFinishActive,
      });

      // Update 6-horse running-order strip smoothly on live interpolated positions (U1)
      this.updateRunningOrderStrip(
        currentPositions,
        atOrPastFinish ? this.resultData?.order : undefined,
        isStretchOrWire && !atOrPastFinish
      );

      // Update HUD phase name (U2) & synced slow-mo + incoming-pack hoofbeat audio (~8 times/sec)
      hudUpdateAccum += dt;
      if (hudUpdateAccum >= 0.12) {
        hudUpdateAccum = 0;
        const progressPct = Math.min(100, Math.floor((exactTick / Math.max(1, frames.length - 1)) * 100));
        const runningHorses = currentPositions.filter((p) => p < 1000).length;
        if (runningHorses === 0) {
          sound.stopGallop();
          sound.settleRaceCrowd();
        } else {
          // Keep rich, natural hoofbeat thunder while incoming horses cross the wire; taper smoothly as the last horses finish
          const packVol = runningHorses >= 3 ? 0.96 : 0.68 + (runningHorses / 6) * 0.28;
          sound.setGallopVolume(packVol);
          sound.setGallopIntensity(
            atOrPastFinish ? 0.52 + (runningHorses / 6) * 0.28 : progressPct / 100
          );
          sound.setGallopSlowMo(isCloseFinishActive ? Math.max(0.4, slowRatio * 1.1) : 1);
          sound.setCrowdCheerIntensity(
            atOrPastFinish
              ? Math.max(0.5, 0.4 + (runningHorses / 6) * 0.5)
              : Math.min(1, progressPct / 100 + (isCloseFinishActive ? 0.25 : 0))
          );
        }
        if (hudPhase) {
          const activePhase = phaseAtTick(currentTick, replay?.phases);
          if (activePhase) {
            hudPhase.textContent = PHASE_LABELS[activePhase];
          } else {
            const furlong = Math.min(6, Math.max(1, Math.floor((progressPct / 100) * 6) + 1));
            hudPhase.textContent = `FURLONG ${furlong} OF 6 · ${progressPct}%`;
          }
        }
      }

      this.raceRafId = window.requestAnimationFrame(loop);
    };

    this.raceRafId = window.requestAnimationFrame(loop);
  }

  private renderCutInCloseUpCanvas(horseId: number, kind: 'carrot' | 'bell', step: number) {
    const canvas = document.getElementById('cutin-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;
    const w = canvas.width;
    const h = canvas.height;
    const track = this.activeVisualTrack;

    // Crisp turf backdrop matched to today's track
    ctx.fillStyle =
      track === 'night'
        ? '#121C36'
        : track === 'snow'
          ? '#BDD0E0'
          : track === 'muddy'
            ? '#66737F'
            : '#A9C7DA';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillStyle = track === 'night' ? '#192F1E' : track === 'snow' ? '#DCE8F2' : '#3C6B37';
    ctx.fillRect(0, 20, w, 9);
    ctx.fillStyle = track === 'night' ? '#D6C8A9' : '#FAF6EC';
    ctx.fillRect(0, 27, w, 2);
    ctx.fillStyle =
      track === 'muddy'
        ? '#684C33'
        : track === 'snow'
          ? '#DFECF5'
          : track === 'night'
            ? '#4B3828'
            : '#BC9261';
    ctx.fillRect(0, 29, w, h - 29);

    // Kinetic speed lines behind the horse
    ctx.fillStyle = kind === 'carrot' ? 'rgba(139, 231, 155, 0.45)' : 'rgba(242, 201, 76, 0.45)';
    for (let i = 0; i < 6; i++) {
      const lx = ((i * 29 - step * 11) % w + w) % w;
      const ly = 14 + i * 10;
      ctx.fillRect(lx, ly, 16, 2);
    }

    // Draw target horse at exact 3x crisp HD pixel art (comic hop on bell, full stride on carrot!)
    const hopY = kind === 'bell' && step % 2 === 0 ? -5 : 0;
    drawHorseSprite(ctx, horseId, kind === 'bell' ? 'stumble' : 'gallop', step % 6, 18, 6 + hopY, 3, {
      showShadow: true,
      showNumber: true,
      outfit: this.getHorseOutfit(horseId),
    });

    // Sparkle burst (carrot) or comic "!" badge (bell)
    if (kind === 'carrot') {
      const colors = ['#4CAF50', '#FF9F43', '#FFF4B8'];
      for (let i = 0; i < 8; i++) {
        const sx = 14 + ((i * 17 + step * 7) % (w - 28));
        const sy = 10 + ((i * 13 + step * 5) % (h - 20));
        ctx.fillStyle = colors[i % colors.length];
        ctx.fillRect(sx, sy, 3, 3);
      }
    } else {
      ctx.fillStyle = '#1B1411';
      ctx.fillRect(w - 24, 6, 16, 20);
      ctx.fillStyle = '#F2C94C';
      ctx.fillRect(w - 22, 8, 12, 16);
      ctx.fillStyle = '#1B1411';
      ctx.fillRect(w - 17, 10, 3, 7);
      ctx.fillRect(w - 17, 19, 3, 3);
    }
  }

  private initRunningOrderStrip(tipId: number) {
    const orderTicker = document.getElementById('hud-order-ticker');
    this.orderChipEls.clear();
    if (!orderTicker || !this.todayData) return;
    orderTicker.innerHTML = '';

    this.todayData.horses.forEach((h, idx) => {
      const pal = resolveHorsePalette(h.id);
      const silk = pal.silk || h.silk;
      const isTip = tipId > 0 && h.id === tipId;
      const chip = document.createElement('span');
      chip.className = `order-chip ${isTip ? 'tipped' : ''} ${h.id === 3 ? 'is-light-silk' : ''}`;
      chip.style.background = silk;
      chip.style.setProperty('--rank', String(idx));
      chip.dataset.horseId = String(h.id);
      chip.innerHTML = isTip
        ? `<span class="order-chip-num">#${h.id}</span><span class="order-tip-tag">TIP</span>`
        : `<span class="order-chip-num">#${h.id}</span>`;
      orderTicker.appendChild(chip);
      this.orderChipEls.set(h.id, chip);
    });
  }

  private updateRunningOrderStrip(positions: number[], finalOrder?: number[], isStretchDrama = false) {
    if (this.orderChipEls.size === 0 || !this.todayData) return;
    const orderedIds =
      finalOrder && finalOrder.length === this.todayData.horses.length
        ? finalOrder
        : runningOrder(positions).map((idx) => this.todayData.horses[idx]?.id).filter((id): id is number => id !== undefined);

    const newLeaderId = orderedIds[0] ?? null;
    const leaderChanged = this.lastLeaderId !== null && newLeaderId !== this.lastLeaderId;
    this.lastLeaderId = newLeaderId;

    if (leaderChanged && isStretchDrama) {
      sound.playCrowdCheerBurst();
    }

    orderedIds.forEach((horseId, rank) => {
      const chip = this.orderChipEls.get(horseId);
      if (!chip) return;
      chip.style.setProperty('--rank', String(rank));
      chip.classList.toggle('is-leader', rank === 0);
      if (rank === 0 && leaderChanged) {
        this.retriggerClass(chip, isStretchDrama ? 'stretch-lead-pulse' : 'leader-pop');
      }
    });
  }

  private stopActiveRace() {
    this.isRacing = false;
    this.isFreezeHold = false;
    document.getElementById('canvas-stage')?.classList.remove('photo-freeze');
    document.getElementById('cutin-card')?.classList.add('hidden');
    sound.stopGallop();
    sound.stopRaceCrowd();
    if (this.raceRafId !== null) {
      window.cancelAnimationFrame(this.raceRafId);
      this.raceRafId = null;
    }
    if (this.freezeHoldTimer) {
      window.clearTimeout(this.freezeHoldTimer);
      this.freezeHoldTimer = null;
    }
    if (this.cutInTimer) {
      window.clearTimeout(this.cutInTimer);
      this.cutInTimer = null;
    }
    if (this.finishRevealTimer) {
      window.clearTimeout(this.finishRevealTimer);
      this.finishRevealTimer = null;
    }
  }

  /* ------------------------------------------------------------------------
     SCREEN 4: RESULTS, PHOTO-FINISH PRINT, ROSETTE FLUTTER & CONFETTI
     ------------------------------------------------------------------------ */
  private ensurePhotoFinishRendered(targetCanvas: HTMLCanvasElement) {
    if (!this.resultData) return;
    const winnerId = this.resultData.order[0];
    const frames = this.resultData.frames;
    let positions = this.photoFinishPositions;
    let tick = this.photoFinishTick;

    if (!positions && frames.length > 0) {
      const finishIdx = frames.findIndex((f) => f.some((p) => p >= 1000));
      tick = finishIdx >= 0 ? finishIdx : frames.length - 1;
      positions = frames[tick];
      this.photoFinishPositions = [...positions];
      this.photoFinishTick = tick;
    }

    if (positions) {
      const useMobile =
        targetCanvas.id === 'photo-finish-canvas-mobile' ||
        (targetCanvas.id === 'lightbox-photo-canvas' &&
          window.matchMedia('(max-width: 540px)').matches);
      this.trackRenderer.renderPhotoFinishZoom(
        targetCanvas,
        positions,
        tick,
        winnerId,
        this.stumbleUntil,
        useMobile ? 'mobile' : 'desktop',
        {
          secondId: this.resultData.order[1],
          closeFinish: Boolean(this.resultData.replay?.closeFinish || this.resultData.replay?.photo),
        }
      );
    }
  }

  private renderForecastCard() {
    const card = document.getElementById('results-forecast-card');
    const eyebrow = document.getElementById('forecast-eyebrow');
    const summary = document.getElementById('forecast-summary');
    if (!card || !summary) return;

    const forecast = this.todayData.forecast;
    if (!forecast || forecast.track.length === 0 || forecast.dist.length === 0) {
      card.classList.add('hidden');
      return;
    }

    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    const topTrack = forecast.track[0];
    const topDist = forecast.dist[0];
    const dayStr = String(forecast.day).padStart(2, '0');

    if (eyebrow) eyebrow.textContent = `DAY ${dayStr} FORECAST`;
    summary.textContent = `${Math.round(topTrack.chance * 100)}% ${cap(topTrack.track)} · ${Math.round(topDist.chance * 100)}% ${cap(topDist.dist)}`;
    card.classList.remove('hidden');
  }

  private renderCrowdImpactCallout(result: RaceResult) {
    this.lastCrowdImpactText = '';
    const impacts = (result.crowdImpact ?? []).filter(
      (c) => c.carrotLengths >= 0.1 || c.bellStumbles > 0
    );
    if (impacts.length === 0) return;

    const nameOf = (horseId: number) =>
      this.todayData.horses.find((h) => h.id === horseId)?.name ?? `Horse #${horseId}`;
    const formatTimes = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
    const formatLengths = (n: number) => {
      const rounded = Number(n.toFixed(1));
      return `${rounded.toFixed(1)} ${rounded === 1 ? 'length' : 'lengths'}`;
    };

    let text = '';
    const myAct = this.lockedTip?.action;
    if (myAct) {
      const myEntry = impacts.find((c) => c.horseId === myAct.horseId);
      if (myAct.kind === 'bell' && myEntry && myEntry.bellStumbles > 0) {
        text = `Your bell made ${nameOf(myAct.horseId)} stumble ${formatTimes(myEntry.bellStumbles)}!`;
      } else if (myAct.kind === 'carrot' && myEntry && myEntry.carrotLengths >= 0.1) {
        text = `Your carrot helped ${nameOf(myAct.horseId)} gain ${formatLengths(myEntry.carrotLengths)}!`;
      }
    }

    if (!text) {
      const winnerId = result.order[0];
      const ranked = [...impacts].sort((a, b) => {
        const aWin = a.horseId === winnerId ? 1 : 0;
        const bWin = b.horseId === winnerId ? 1 : 0;
        if (aWin !== bWin) return bWin - aWin;
        return b.bellStumbles * 1.5 + b.carrotLengths - (a.bellStumbles * 1.5 + a.carrotLengths);
      });
      const top = ranked[0];
      const topName = nameOf(top.horseId);
      if (top.bellStumbles > 0 && (top.carrotLengths < 0.1 || top.bellStumbles * 1.5 >= top.carrotLengths)) {
        text = `The crowd's bells made ${topName} stumble ${formatTimes(top.bellStumbles)}.`;
      } else {
        text = `The crowd's carrots gained ${topName} ${formatLengths(top.carrotLengths)}.`;
      }
    }

    this.lastCrowdImpactText = text;
  }

  private formatResultMargin(result: RaceResult): string {
    const ukText = result.replay?.margin?.text?.trim();
    if (ukText) {
      return /^by\s+/i.test(ukText) ? ukText : `by ${ukText}`;
    }
    return result.margin;
  }

  private renderWhyCard(result: RaceResult) {
    const btn = document.getElementById('btn-why-modal');
    if (!btn) return;

    const lines = (result.why ?? []).filter((l) => Boolean(l?.trim()));
    const mine = result.whyMine?.trim() ?? '';
    const hasDetails = lines.length > 0 || Boolean(mine);

    btn.classList.toggle('hidden', !hasDetails);
    if (!hasDetails) return;

    const winnerId = result.order[0];
    const winner = this.todayData.horses.find((h) => h.id === winnerId);
    const shortWinner = winner ? this.getShortHorseLabel(winner.name) : 'Leader';
    const fullSpan = btn.querySelector('.why-pill-full');
    if (fullSpan) {
      fullSpan.textContent = `Why ${shortWinner} won?`;
    } else {
      btn.textContent = window.innerWidth >= 460 ? `Why ${shortWinner} won?` : 'Why?';
    }

    if (!btn.dataset.bound) {
      btn.dataset.bound = 'true';
      btn.addEventListener('click', () => {
        sound.playSwitchClick();
        if (this.resultData) this.openWhyModal(this.resultData);
      });
    }
  }

  private openWhyModal(result: RaceResult) {
    const scrim = document.getElementById('why-modal-scrim');
    const eyebrow = document.getElementById('why-modal-eyebrow');
    const title = document.getElementById('why-modal-title');
    const listEl = document.getElementById('why-modal-list');
    const mineEl = document.getElementById('why-modal-mine');
    const crowdEl = document.getElementById('why-modal-crowd');
    if (!scrim || !eyebrow || !title || !listEl || !mineEl || !crowdEl) return;

    const winnerId = result.order[0];
    const winner = this.todayData.horses.find((h) => h.id === winnerId);
    const lines = (result.why ?? []).filter((l) => Boolean(l?.trim()));

    eyebrow.textContent = `DAY ${String(this.todayData.day).padStart(2, '0')} · STEWARDS' REPORT`;
    title.textContent = winner ? `Why ${winner.name} Won` : 'Why It Happened';

    if (lines.length > 0) {
      listEl.innerHTML = lines.map((line) => `<li>${line}</li>`).join('');
    } else {
      listEl.innerHTML = `<li>Won ${result.margin || 'at the wire'} in ${this.activeVisualTrack} conditions.</li>`;
    }

    const mine = result.whyMine?.trim() ?? '';
    if (mine) {
      mineEl.textContent = mine;
      mineEl.classList.remove('hidden');
    } else {
      mineEl.textContent = '';
      mineEl.classList.add('hidden');
    }

    const crowdNotes: string[] = [];
    if (this.lastCrowdImpactText) crowdNotes.push(this.lastCrowdImpactText);
    const stableCredit = winner ? this.formatHorseStableCredit(winner.id, true) : '';
    if (stableCredit) crowdNotes.push(stableCredit);

    if (crowdNotes.length > 0) {
      crowdEl.textContent = crowdNotes.join(' · ');
      crowdEl.classList.remove('hidden');
    } else {
      crowdEl.textContent = '';
      crowdEl.classList.add('hidden');
    }

    scrim.classList.remove('hidden');
  }

  private renderOfficialResults() {
    this.renderSharpestProgress();
    if (!this.resultData) return;
    const result = this.resultData;
    const winnerId = result.order[0];
    const winner = this.todayData.horses.find((h) => h.id === winnerId) || this.todayData.horses[0];
    const winnerPal = resolveHorsePalette(winner.id);
    const hasTip = this.lockedTip !== null || typeof result.myPlace === 'number';
    const tippedId = this.lockedTip?.horseId ?? (typeof result.myPlace === 'number' ? result.order[result.myPlace] : null);
    const userRank = tippedId !== null ? result.order.indexOf(tippedId) + 1 : 0;
    const userWon = hasTip && userRank === 1;

    document.getElementById('btn-open-ticket-results')?.classList.toggle('hidden', !hasTip);
    document.getElementById('btn-share-reddit')?.classList.toggle('hidden', !hasTip);
    document.querySelector('.results-actions')?.classList.toggle('two-actions', !hasTip);

    const portrait = document.getElementById('winner-portrait') as HTMLCanvasElement | null;
    if (portrait) renderHorsePortraitToCanvas(portrait, winner.id, 2, this.getHorseOutfit(winner.id));

    const rosette = document.getElementById('winner-rosette');
    if (rosette) {
      rosette.innerHTML = getWinnerRosetteSvg(winnerPal.silk, winnerPal.silkAccent);
      this.retriggerClass(rosette, 'anim-spin');
    }

    // Render Zoomed Photo-Finish Photograph inside archival Press Print Template!
    const photoCanvas = document.getElementById('photo-finish-canvas') as HTMLCanvasElement | null;
    const photoCard = document.getElementById('photo-print-trigger');
    const photoPlateCode = document.getElementById('photo-plate-code');
    const photoWinnerCap = document.getElementById('photo-caption-winner');
    const photoMarginCap = document.getElementById('photo-caption-margin');
    const dayStr = String(this.todayData.day).padStart(2, '0');

    if (photoCanvas) {
      this.ensurePhotoFinishRendered(photoCanvas);
    }
    const mobilePhotoCanvas = document.getElementById('photo-finish-canvas-mobile') as HTMLCanvasElement | null;
    if (mobilePhotoCanvas) this.ensurePhotoFinishRendered(mobilePhotoCanvas);
    if (photoCard) {
      this.retriggerClass(photoCard, 'anim-develop');
    }
    const marginText = this.formatResultMargin(result);
    if (photoPlateCode) photoPlateCode.textContent = `DAY ${dayStr} · OFFICIAL`;
    if (photoWinnerCap) photoWinnerCap.textContent = `#${winner.id} ${winner.name}`;
    if (photoMarginCap) photoMarginCap.textContent = `Won ${marginText} at the wire`;

    const eyebrow = document.getElementById('result-eyebrow');
    const headline = document.getElementById('verdict-headline');
    const sub = document.getElementById('verdict-sub');

    if (eyebrow) eyebrow.textContent = userWon ? 'YOU BACKED THE WINNER' : 'OFFICIAL WINNER';
    if (headline) headline.textContent = `${winner.name} wins`;

    const winnerCreditEl = document.getElementById('results-winner-credit');
    if (winnerCreditEl) {
      const creditText = this.formatHorseStableCredit(winner.id, true);
      winnerCreditEl.textContent = creditText;
      winnerCreditEl.classList.toggle('hidden', !creditText);
    }

    const suffix = ['st', 'nd', 'rd', 'th', 'th', 'th'];
    const tippedIdx = tippedId !== null ? this.getHorseIndex(tippedId) : -1;
    const share = tippedIdx >= 0 ? (this.crowdData?.share[tippedIdx] ?? 0.16) : 0.16;
    const ptsEarned = hasTip
      ? !IS_MOCK_MODE && typeof result.myPoints === 'number'
        ? result.myPoints
        : pointsFor(userRank - 1, share)
      : 0;

    if (IS_MOCK_MODE && hasTip && tippedId !== null && !result.whyMine) {
      const pickedHorse = this.todayData.horses.find((h) => h.id === tippedId);
      if (pickedHorse) {
        result.whyMine = explainTip(result, pickedHorse.name, pickedHorse.id, ptsEarned);
      }
    }

    this.renderCrowdImpactCallout(result);
    this.renderForecastCard();
    this.renderWhyCard(result);

    if (sub) {
      if (!hasTip) {
        sound.playFinishCadence();
        sub.textContent = `Won ${marginText} · No tip placed today`;
      } else if (userWon) {
        sound.playVictoryFanfare();
        animateCounter(sub, 0, ptsEarned, 650, (v) => `Won ${marginText} · +${v} pts earned`);
        const resultsCard = document.getElementById('results-card');
        if (resultsCard) {
          launchVictoryConfetti(resultsCard, [winnerPal.silk, winnerPal.silkAccent]);
        }
      } else if (ptsEarned > 0) {
        sound.playFinishCadence();
        sub.textContent = `Won ${marginText} · Your pick finished ${userRank}${suffix[userRank - 1] || 'th'} (+${ptsEarned} pts)`;
      } else {
        sound.playFinishCadence();
        sub.textContent = `Won ${marginText} · Your pick finished ${userRank}${suffix[userRank - 1] || 'th'}`;
      }
    }

    // Sync masthead score without double-counting on live finished races or replays
    const mastheadScore = document.getElementById('masthead-score');
    if (mastheadScore && hasTip) {
      if (IS_MOCK_MODE) {
        if (!this.hasAwardedLocalDemoPoints && ptsEarned > 0) {
          this.hasAwardedLocalDemoPoints = true;
          animateCounter(
            mastheadScore,
            this.userBasePoints,
            this.userBasePoints + ptsEarned,
            700,
            (v) => `${v} pts`
          );
          this.userBasePoints += ptsEarned;
          this.retriggerClass(mastheadScore, 'bump');
          this.refreshClubMetaStrip();
          const hayReward = podiumHay(userRank - 1, ptsEarned);
          if (hayReward > 0) {
            const hayGain = awardMockHay(this.todayData.day, 'result', hayReward);
            if (hayGain.awarded > 0) {
              this.stableState.hay = hayGain.hay;
              this.refreshHayUI();
            }
          }
        }
      } else {
        void fetchLeaderboard()
          .then((lb) => {
            this.leaderboardData = lb;
            this.renderSharpestProgress();
            if (lb.me) {
              const prevPts = this.userBasePoints;
              this.userBasePoints = lb.me.points;
              if (this.userBasePoints > prevPts) {
                animateCounter(mastheadScore, prevPts, this.userBasePoints, 650, (v) => `${v} pts`);
                this.retriggerClass(mastheadScore, 'bump');
              } else {
                mastheadScore.textContent = `${this.userBasePoints} pts`;
              }
              this.refreshClubMetaStrip();
            }
          })
          .catch(() => {
            // Keep existing masthead score if refresh fails
          });
      }
    }

    // Refresh live Hay balance & stable state after race settlement on Reddit
    if (!IS_MOCK_MODE) {
      const prevHay = this.stableState.hay;
      void fetchStableState(this.todayData.day)
        .then((freshStable) => {
          if (!freshStable.available) return;
          this.stableState = freshStable;
          this.refreshHayUI();
          if (freshStable.hay > prevHay) {
            const mastheadHay = document.getElementById('masthead-hay');
            if (mastheadHay) this.retriggerClass(mastheadHay, 'bump');
          }
        })
        .catch(() => {
          // Keep existing stable state if refresh fails
        });
    }

    const podiumList = document.getElementById('podium-list');
    if (!podiumList) return;
    podiumList.innerHTML = '';

    result.order.forEach((horseId, idx) => {
      const h = this.todayData.horses.find((item) => item.id === horseId);
      if (!h) return;
      const pal = resolveHorsePalette(h.id);
      const isTip = hasTip && h.id === tippedId;

      const row = document.createElement('div');
      row.className = `podium-row ${idx === 0 ? 'first' : ''} ${isTip ? 'tipped' : ''}`;
      row.style.setProperty('--row-idx', String(idx));
      const shortName = this.getShortHorseLabel(h.name);
      row.innerHTML = `
        <div class="podium-left">
          <span class="podium-rank">${idx + 1}${suffix[idx] || 'th'}</span>
          <span class="podium-silk-bar" style="background:${pal.silk}"></span>
          <span class="podium-name"><span class="podium-name-full">#${h.id} ${h.name}</span><span class="podium-name-short">#${h.id} ${shortName}</span></span>
        </div>
        ${isTip ? '<span class="podium-tag">YOUR PICK</span>' : ''}
      `;
      if (isTip) {
        row.style.cursor = 'pointer';
        row.title = 'Tap to inspect your ticket slip';
        row.addEventListener('click', () => this.openTicketSlipModal());
      }
      podiumList.appendChild(row);
    });

    this.scheduleStarterChestPrompt();
  }

  private scheduleStarterChestPrompt() {
    if (this.starterChestTimer !== null) {
      window.clearTimeout(this.starterChestTimer);
      this.starterChestTimer = null;
    }
    if (
      !this.todayData ||
      !this.hasRedditUser ||
      !this.stableState.available ||
      this.stableState.starterChestClaimed ||
      this.starterChestDismissedThisSession
    ) {
      return;
    }
    this.starterChestTimer = window.setTimeout(() => {
      this.starterChestTimer = null;
      if (this.currentScreen !== 'results') return;
      if (this.stableState.starterChestClaimed || this.starterChestDismissedThisSession) return;
      const openScrim = document.querySelector('.overlay-scrim:not(.hidden)');
      if (openScrim) return;
      const scrim = document.getElementById('starter-chest-scrim');
      if (!scrim) return;
      const chestJoinBtn = document.getElementById('btn-chest-join-subreddit') as HTMLButtonElement | null;
      if (chestJoinBtn) {
        chestJoinBtn.classList.toggle('hidden', !!this.todayData.joined || !this.hasRedditUser);
        if (!this.todayData.joined) {
          chestJoinBtn.disabled = false;
          chestJoinBtn.textContent = `Join r/${this.subredditName}`;
        }
      }
      scrim.classList.remove('hidden');
    }, 650);
  }

  private buildShareResultText(): string {
    if (!this.resultData) return '';
    const winnerId = this.resultData.order[0];
    const winner = this.todayData.horses.find((h) => h.id === winnerId);
    const tippedId = this.lockedTip?.horseId ?? this.selectedHorseId;
    const picked = this.todayData.horses.find((h) => h.id === tippedId);
    const rank = this.resultData.order.indexOf(tippedId) + 1;
    const suffix = ['st', 'nd', 'rd', 'th', 'th', 'th'];

    const streakNote =
      typeof this.stableState.streak === 'number' && this.stableState.streak >= 2
        ? ` · ${this.stableState.streak}-day streak`
        : '';

    return [
      `Daily Derby - Day ${String(this.todayData.day).padStart(2, '0')}${streakNote}`,
      `My Pick: #${picked?.id} ${picked?.name} (Finished ${rank}${suffix[rank - 1] || 'th'})`,
      `Winner: #${winnerId} ${winner?.name ?? ''} (${this.resultData.margin})`,
    ].join('\n');
  }

  private openShareConfirmModal() {
    if (!this.resultData) return;
    const scrim = document.getElementById('share-confirm-scrim');
    const titleEl = document.getElementById('share-confirm-title');
    const previewEl = document.getElementById('share-preview-box');
    const confirmBtn = document.getElementById('btn-confirm-share-post');
    if (!scrim) return;

    if (titleEl) titleEl.textContent = `Post this as ${this.userHandle}?`;
    if (previewEl) previewEl.textContent = this.buildShareResultText();
    if (confirmBtn) confirmBtn.textContent = `Post as ${this.userHandle}`;
    scrim.classList.remove('hidden');
  }

  private shareResultToClipboard() {
    const text = this.buildShareResultText();
    if (!text) return;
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
     STEWARD'S RACECARD NOTES, PHOTO-FINISH LIGHTBOX & PARI-MUTUEL TICKET SLIP
     ------------------------------------------------------------------------ */
  private refreshTakeButton() {
    const button = document.getElementById('btn-post-take');
    button?.classList.toggle('hidden', !this.lockedTip || !this.hasRedditUser || this.isRaceClosed() || this.isRaceFinished() || Boolean(this.todayData.myTake));
  }

  private refreshTakePreview() {
    if (!this.lockedTip) return;
    const horse = this.todayData.horses.find(h => h.id === this.lockedTip?.horseId);
    if (!horse) return;
    const action = this.lockedTip.action;
    const target = action && this.todayData.horses.find(h => h.id === action.horseId);
    const noteInput = document.getElementById('take-note') as HTMLTextAreaElement | null;
    const cleaned = cleanNote(noteInput?.value);
    const preview = document.getElementById('take-preview');
    if (preview) {
      const tipLine = document.createElement('div');
      tipLine.append('🏇 My tip: ');
      const horseName = document.createElement('strong');
      horseName.textContent = horse.name;
      tipLine.append(horseName);
      if (action && target) {
        tipLine.append(action.kind === 'carrot' ? ` 🥕 carrot for ${target.name}` : ` 🔔 bell on ${target.name}`);
      }
      preview.replaceChildren(tipLine);
      if ('note' in cleaned && cleaned.note) {
        const quote = document.createElement('blockquote');
        quote.textContent = cleaned.note;
        preview.append(quote);
      }
    }
    const error = document.getElementById('take-error');
    if (error) {
      error.textContent = 'error' in cleaned ? cleaned.error : '';
      error.classList.toggle('hidden', !('error' in cleaned));
    }
  }

  private openTakeSheet() {
    if (!this.lockedTip || !this.hasRedditUser || this.todayData.myTake || this.isRaceClosed() || this.isRaceFinished()) return;
    const input = document.getElementById('take-note') as HTMLTextAreaElement | null;
    if (input) { input.value = ''; input.maxLength = TAKE_NOTE_MAX; }
    const disclosure = document.getElementById('take-disclosure');
    if (disclosure) disclosure.textContent = `This posts a reply under ${this.userHandle} in today's pre-race thread.`;
    const confirm = document.getElementById('btn-confirm-take');
    if (confirm) confirm.textContent = `Post as ${this.userHandle}`;
    this.refreshTakePreview();
    document.getElementById('take-scrim')?.classList.remove('hidden');
    input?.focus();
  }

  private setupModalsAndNotes() {
    const noteScrim = document.getElementById('steward-note-scrim');
    const photoScrim = document.getElementById('photo-lightbox-scrim');
    const ticketScrim = document.getElementById('ticket-slip-scrim');
    const shareScrim = document.getElementById('share-confirm-scrim');
    const stableScrim = document.getElementById('stable-shop-scrim');
    const whyScrim = document.getElementById('why-modal-scrim');
    const starterChestScrim = document.getElementById('starter-chest-scrim');
    const takeScrim = document.getElementById('take-scrim');

    const closeAll = () => {
      noteScrim?.classList.add('hidden');
      photoScrim?.classList.add('hidden');
      ticketScrim?.classList.add('hidden');
      shareScrim?.classList.add('hidden');
      stableScrim?.classList.add('hidden');
      whyScrim?.classList.add('hidden');
      if (starterChestScrim && !starterChestScrim.classList.contains('hidden')) {
        starterChestScrim.classList.add('hidden');
        this.starterChestDismissedThisSession = true;
      }
      takeScrim?.classList.add('hidden');
      this.stopStablePreviewLoop();
      this.closeModStudio();
    };

    const hasOpenScrim = () =>
      [noteScrim, photoScrim, ticketScrim, shareScrim, stableScrim, whyScrim, starterChestScrim, takeScrim].some(
        (el) => el && !el.classList.contains('hidden')
      ) || !document.getElementById('mod-studio-scrim')?.classList.contains('hidden');

    document.getElementById('btn-close-note')?.addEventListener('click', () => {
      sound.playSwitchClick();
      closeAll();
    });
    document.getElementById('btn-close-photo')?.addEventListener('click', () => {
      sound.playSwitchClick();
      closeAll();
    });
    document.getElementById('btn-close-ticket')?.addEventListener('click', () => {
      sound.playSwitchClick();
      closeAll();
    });
    document.getElementById('btn-close-standings')?.addEventListener('click', () => {
      sound.playSwitchClick();
      this.closeStandingsPage();
    });
    document.getElementById('btn-close-share')?.addEventListener('click', () => {
      sound.playSwitchClick();
      closeAll();
    });
    document.getElementById('btn-close-stable')?.addEventListener('click', () => {
      sound.playSwitchClick();
      closeAll();
    });
    document.getElementById('btn-close-why-modal')?.addEventListener('click', () => {
      sound.playSwitchClick();
      closeAll();
    });
    document.getElementById('btn-close-starter-chest')?.addEventListener('click', () => {
      sound.playSwitchClick();
      closeAll();
    });
    document.getElementById('btn-claim-starter-chest')?.addEventListener('click', async () => {
      if (this.claimingStarterChest || !this.todayData) return;
      const claimBtn = document.getElementById('btn-claim-starter-chest') as HTMLButtonElement | null;
      this.claimingStarterChest = true;
      if (claimBtn) {
        claimBtn.disabled = true;
        claimBtn.textContent = 'Claiming...';
      }
      try {
        const { claimed, state } = await claimStarterChest(this.todayData.day);
        this.stableState = state;
        this.refreshHayUI();
        starterChestScrim?.classList.add('hidden');
        this.starterChestDismissedThisSession = true;
        if (claimed) {
          sound.playHayEarn();
          const hayBtn = document.getElementById('btn-open-stable');
          if (hayBtn) spawnElementPixelBurst(hayBtn, ['#DFB04C', '#FBE178', '#B03224'], 14);
          this.showToast('+100 Hay claimed! Spend it in the Stable Shop');
        } else {
          this.showToast('Starter chest already claimed');
        }
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Could not claim starter chest');
      } finally {
        this.claimingStarterChest = false;
        if (claimBtn) {
          claimBtn.disabled = false;
          claimBtn.textContent = 'Claim 100 Hay';
        }
      }
    });
    document.getElementById('btn-chest-join-subreddit')?.addEventListener('click', async () => {
      const btn = document.getElementById('btn-chest-join-subreddit') as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;
      sound.playButtonTap();
      btn.disabled = true;
      btn.textContent = 'Joining...';
      try {
        const data = IS_MOCK_MODE
          ? { ok: true, error: '' }
          : ((await (await fetch('/api/subscribe', { method: 'POST' })).json()) as { ok: boolean; error?: string });
        if (!data.ok) throw new Error(data.error || 'Could not join right now.');
        this.todayData.joined = true;
        btn.classList.add('is-joined');
        btn.textContent = `Joined r/${this.subredditName} ✓`;
        document.getElementById('results-join-strip')?.classList.add('hidden');
        this.showToast(`Joined r/${this.subredditName}`);
      } catch (err) {
        btn.disabled = false;
        btn.textContent = `Join r/${this.subredditName}`;
        this.showToast(err instanceof Error ? err.message : 'Could not join right now.');
      }
    });
    document.getElementById('btn-close-take')?.addEventListener('click', closeAll);
    document.getElementById('btn-post-take')?.addEventListener('click', () => this.openTakeSheet());
    const takeInput = document.getElementById('take-note') as HTMLTextAreaElement | null;
    takeInput?.addEventListener('input', () => this.refreshTakePreview());
    document.getElementById('btn-confirm-take')?.addEventListener('click', async () => {
      if (this.postingTake || !this.lockedTip || this.isRaceClosed() || this.isRaceFinished()) return;
      const cleaned = cleanNote(takeInput?.value);
      if ('error' in cleaned) { this.refreshTakePreview(); return; }
      this.postingTake = true;
      const confirm = document.getElementById('btn-confirm-take') as HTMLButtonElement | null;
      if (confirm) confirm.disabled = true;
      try {
        await postTake(cleaned.note, this.todayData.day);
        this.todayData.myTake = true;
        this.refreshTakeButton();
        closeAll();
        this.showToast('Your take is in the thread 💬');
      } catch (error) {
        const errorEl = document.getElementById('take-error');
        if (errorEl) {
          errorEl.textContent = error instanceof Error ? error.message : 'Could not post your take.';
          errorEl.classList.remove('hidden');
        }
      } finally {
        this.postingTake = false;
        if (confirm) confirm.disabled = false;
      }
    });

    [noteScrim, photoScrim, ticketScrim, shareScrim, stableScrim, whyScrim, starterChestScrim, takeScrim].forEach((scrim) => {
      scrim?.addEventListener('click', (e) => {
        if (e.target === scrim) {
          sound.playSwitchClick();
          closeAll();
        }
      });
    });

    // Share confirmation modal actions (explicit user confirmation before posting as user)
    document.getElementById('btn-copy-share-text')?.addEventListener('click', () => {
      sound.playSwitchClick();
      this.shareResultToClipboard();
      closeAll();
    });

    document.getElementById('btn-confirm-share-post')?.addEventListener('click', async () => {
      if (!this.todayData) return;
      sound.playButtonTap();
      try {
        const outcome = await postShareResult(this.todayData.day);
        if (outcome.status === 'unavailable') {
          this.shareResultToClipboard();
        }
        this.showToast(outcome.message);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not post result';
        this.showToast(msg);
      }
      closeAll();
    });

    // Opt-in Top Tipster flair toggle (off by default per Devvit Rules)
    const flairToggle = document.getElementById('chk-top-tipster-flair') as HTMLInputElement | null;
    flairToggle?.addEventListener('change', async () => {
      const nextVal = flairToggle.checked;
      sound.playSwitchClick();
      try {
        const res = await updateFlairPreference(nextVal);
        flairToggle.checked = res.enabled;
        this.showToast(
          res.message ?? (res.enabled ? 'Top Tipster flair turned on' : 'Top Tipster flair turned off')
        );
      } catch (err) {
        flairToggle.checked = !nextVal;
        this.showToast(err instanceof Error ? err.message : 'Could not update flair');
      }
    });

    // Season Standings page trigger & tabs
    document.getElementById('btn-open-standings')?.addEventListener('click', () => {
      if (!this.todayData) return;
      if (this.currentScreen === 'standings') {
        sound.playSwitchClick();
        this.closeStandingsPage();
        return;
      }
      closeAll();
      this.openStandingsModal();
    });

    // Stable Shop modal trigger, category tabs & claim CTA
    document.getElementById('btn-open-stable')?.addEventListener('click', () => {
      if (!this.todayData) return;
      if (!this.lockedTip) { this.showToast('Tip a horse to style it'); return; }
      sound.playCardFlip();
      // Opens in place: switching the post to full screen took players out of the feed (Dec 3 test).
      this.openStableShopModal();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-stable-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const nextTab = tabBtn.dataset.stableTab as StableClaimSlot | undefined;
        if (!nextTab || this.stableTab === nextTab) return;
        sound.playSwitchClick();
        this.stableTab = nextTab;
        this.stablePreviewAccId = null;
        this.renderStableShop();
      });
    });

    document.getElementById('btn-stable-claim')?.addEventListener('click', () => {
      void this.handleStableClaim();
    });
    document.getElementById('tab-standings-players')?.addEventListener('click', () => {
      if (this.standingsTab === 'players') return;
      sound.playSwitchClick();
      this.standingsTab = 'players';
      this.renderStandingsList();
    });
    document.getElementById('tab-standings-sharpest')?.addEventListener('click', () => {
      if (this.standingsTab === 'sharpest') return;
      sound.playSwitchClick();
      this.standingsTab = 'sharpest';
      this.renderStandingsList();
    });
    document.getElementById('tab-standings-horses')?.addEventListener('click', () => {
      if (this.standingsTab === 'horses') return;
      sound.playSwitchClick();
      this.standingsTab = 'horses';
      this.renderStandingsList();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (hasOpenScrim()) {
        closeAll();
      } else if (this.currentScreen === 'standings') {
        this.closeStandingsPage();
      }
    });

    // Weather & Track Conditions note trigger
    document.getElementById('masthead-weather')?.addEventListener('click', () => {
      if (!this.todayData) return;
      this.openStewardNote('conditions');
    });

    // Interactive Trait Boxes, Tactic Info & Horse Customizer Credits buttons
    document.querySelectorAll<HTMLElement>('[data-note]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const kind = el.dataset.note;
        if (kind && this.todayData) {
          this.openStewardNote(kind);
        }
      });
    });

    document.getElementById('hero-stable-credit')?.addEventListener('click', () => {
      if (!this.todayData) return;
      this.openHorseCreditsNote(this.selectedHorseId);
    });

    document.getElementById('results-winner-credit')?.addEventListener('click', () => {
      if (!this.todayData || !this.resultData) return;
      this.openHorseCreditsNote(this.resultData.order[0]);
    });

    // Official Photo-Finish Print Lightbox Trigger
    const photoTrigger = document.getElementById('photo-print-trigger');
    photoTrigger?.addEventListener('click', () => this.openPhotoLightboxModal());
    photoTrigger?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.openPhotoLightboxModal();
      }
    });

    // Download framed Archival Photo-Finish Print PNG
    document.getElementById('btn-download-photo')?.addEventListener('click', () => {
      sound.playPhotoShutter();
      this.downloadPhotoFinishPrint();
    });

    // Download Churchill Downs Pari-Mutuel Ticket Slip PNG
    document.getElementById('btn-download-ticket')?.addEventListener('click', () => {
      sound.playTicketStamp();
      this.downloadTicketSlipPng();
    });
  }

  private openStewardNote(kind: string, silent = false) {
    const scrim = document.getElementById('steward-note-scrim');
    const eyebrow = document.getElementById('steward-note-eyebrow');
    const title = document.getElementById('steward-note-title');
    const body = document.getElementById('steward-note-body');
    const meta = document.getElementById('steward-note-meta');
    const previewBox = document.getElementById('steward-track-preview');
    if (!scrim || !eyebrow || !title || !body || !meta) return;

    const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId) || this.todayData.horses[0];
    const track = this.activeVisualTrack;
    const { dist, crowd } = this.todayData.conditions;

    if (!silent) sound.playCardFlip();
    if (previewBox) {
      previewBox.classList.toggle('hidden', !(kind === 'conditions' && IS_MOCK_MODE));
    }

    if (kind === 'conditions') {
      const trackWord =
        track === 'muddy'
          ? 'Muddy Track'
          : track === 'snow'
            ? 'Snow Track'
            : track === 'night'
              ? 'Night Under Lights'
              : 'Dry Fast Turf';
      const crowdWord = crowd === 'loud' ? 'Loud Grandstand' : 'Quiet Grandstand';
      eyebrow.textContent = "TODAY'S COURSE REPORT";
      title.textContent = `${trackWord} · ${dist.charAt(0).toUpperCase() + dist.slice(1)}`;
      body.textContent =
        track === 'muddy'
          ? 'Standing rain and heavy turf slow down runners that hate mud, while mud-lovers hold full stride through the middle furlongs.'
          : track === 'snow'
            ? 'Packed frost and snowfall create heavy drag across all six lanes. High-stamina grinders and heavy-track specialists hold pace best.'
            : track === 'night'
              ? 'Evening dirt under warm stadium floodlights. Fast footing, but light pools and grandstand shadows test runner focus and surge timing.'
              : 'Firm dry footing gives pure Speed runners clean acceleration from the gates all the way down the homestretch.';
      meta.textContent = `${crowdWord}: ${
        crowd === 'loud'
          ? 'Roaring stands rattle Nervous horses and increase stumble risk.'
          : 'Calm stands keep even Nervous runners composed out of the stalls.'
      }`;
    } else if (kind === 'speed') {
      eyebrow.textContent = 'RUNNER ATTRIBUTE';
      title.textContent = `Speed · ${horse.speed}/5`;
      body.textContent =
        'Controls top cruising velocity and early break out of the starting stalls. Essential on short sprints and firm dry turf.';
      meta.textContent =
        horse.speed >= 4
          ? `${horse.name} is an explosive front-runner out of the gate.`
          : `${horse.name} relies on steady pacing rather than raw early speed.`;
    } else if (kind === 'stamina') {
      eyebrow.textContent = 'RUNNER ATTRIBUTE';
      title.textContent = `Stamina · ${horse.stamina}/5`;
      body.textContent =
        'Determines how strongly a horse holds pace in furlongs 5 and 6. Low stamina horses fade near the finish wire unless fed a Carrot.';
      meta.textContent =
        horse.stamina >= 4
          ? `${horse.name} finishes strong down the final stretch.`
          : `${horse.name} risks fading late. Consider a Carrot edge.`;
    } else if (kind === 'mud') {
      const { label: fitLabel, fit: activeFit } = this.getHorseTrackFit(horse, track);
      const fitWord = activeFit.charAt(0).toUpperCase() + activeFit.slice(1);
      eyebrow.textContent = 'TRACK PREFERENCE';
      title.textContent = `${fitLabel === 'SNOW FIT' ? 'Snow Fit' : fitLabel === 'NIGHT FIT' ? 'Night Fit' : 'Mud Fit'} · ${fitWord}`;
      if (track === 'snow') {
        body.textContent =
          'Measures winter footing balance and stamina hold in packed snow. Runners who Love snow keep smooth stride while others fade faster.';
        meta.textContent = `Today's track is SNOW: ${horse.name} ${activeFit === 'loves' ? 'gains a strong winter edge.' : activeFit === 'hates' ? 'drains stamina faster in snow.' : 'runs neutrally.'}`;
      } else if (track === 'night') {
        body.textContent =
          'Measures focus and pacing confidence under warm stadium floodlights and evening shadows.';
        meta.textContent = `Today's track is NIGHT: ${horse.name} ${activeFit === 'loves' ? 'thrives under the stadium lights.' : activeFit === 'hates' ? 'can lose focus in light-pool shadows.' : 'runs neutrally.'}`;
      } else {
        body.textContent =
          'Measures footing confidence in wet weather. Runners who Love mud gain momentum on muddy days, while those who Hate it lose stride.';
        meta.textContent =
          track === 'muddy'
            ? `Today's track is MUDDY: ${horse.name} ${activeFit === 'loves' ? 'gains a strong advantage.' : activeFit === 'hates' ? 'faces a heavy penalty.' : 'runs neutrally.'}`
            : "Today's track is DRY: mud preference has no penalty today.";
      }
    } else if (kind === 'nerves') {
      eyebrow.textContent = 'TEMPERAMENT';
      title.textContent = `Nerves · ${horse.nerves.charAt(0).toUpperCase() + horse.nerves.slice(1)}`;
      body.textContent =
        'Reflects composure under grandstand noise and rival Bell rings. Nervous horses are significantly more likely to stumble when rattled.';
      meta.textContent =
        horse.nerves === 'nervous'
          ? `${horse.name} is sensitive to Loud crowds and rival Bells.`
          : `${horse.name} stays cool-headed even under heavy grandstand roar.`;
    } else if (kind === 'carrot') {
      eyebrow.textContent = 'PRE-RACE EDGE · CARROT';
      title.textContent = 'Feed Your Pick a Carrot';
      body.textContent =
        'Tuck a fresh carrot into your chosen horse stall before post time. Boosts late-race stamina so your runner holds top speed in the final stretch.';
      meta.textContent = 'Best used on high-Speed horses with low (2/5 or 3/5) Stamina.';
    } else if (kind === 'bell') {
      eyebrow.textContent = 'PRE-RACE EDGE · BRASS BELL';
      title.textContent = 'Ring a Bell on a Rival';
      body.textContent =
        'Ring a brass paddock bell next to a dangerous rival stall. Rattles the rival and raises the chance of a stumble mid-race.';
      meta.textContent = 'Most effective against Nervous favorites with heavy crowd backing.';
    }

    scrim.classList.remove('hidden');
  }

  private openPhotoLightboxModal() {
    const scrim = document.getElementById('photo-lightbox-scrim');
    const lbCanvas = document.getElementById('lightbox-photo-canvas') as HTMLCanvasElement | null;
    const plateCode = document.getElementById('lightbox-plate-code');
    const titleEl = document.getElementById('lightbox-photo-title');
    const subEl = document.getElementById('lightbox-photo-sub');
    if (!scrim || !lbCanvas || !this.resultData) return;

    sound.playCardFlip();
    this.ensurePhotoFinishRendered(lbCanvas);

    const winnerId = this.resultData.order[0];
    const winner = this.todayData.horses.find((h) => h.id === winnerId) || this.todayData.horses[0];
    const dayStr = String(this.todayData.day).padStart(2, '0');
    const { dist } = this.todayData.conditions;
    const condLabel = `${this.getTrackLabel(this.activeVisualTrack)} ${dist.charAt(0).toUpperCase() + dist.slice(1)}`;

    if (plateCode) plateCode.textContent = `DAILY DERBY · DAY ${dayStr} · PLATE 01`;
    if (titleEl) titleEl.textContent = `#${winner.id} ${winner.name} · Official Winner`;
    if (subEl) subEl.textContent = `Won ${this.resultData.margin} · ${condLabel} · Official finish`;

    scrim.classList.remove('hidden');
  }

  private downloadPhotoFinishPrint() {
    const srcCanvas = document.getElementById('lightbox-photo-canvas') as HTMLCanvasElement | null;
    if (!srcCanvas || !this.resultData) return;

    const winnerId = this.resultData.order[0];
    const winner = this.todayData.horses.find((h) => h.id === winnerId) || this.todayData.horses[0];
    const dayStr = String(this.todayData.day).padStart(2, '0');
    const { dist } = this.todayData.conditions;
    const condLabel = `${this.getTrackLabel(this.activeVisualTrack).toUpperCase()} ${dist.toUpperCase()}`;

    const exp = document.createElement('canvas');
    exp.width = 660;
    exp.height = 446;
    const ctx = exp.getContext('2d');
    if (!ctx) return;

    // Warm archival cream mount board
    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(0, 0, exp.width, exp.height);
    ctx.strokeStyle = '#1C1915';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, exp.width - 4, exp.height - 4);

    // Header row: Crimson Rubber Stamp + Day Plate Code
    ctx.strokeStyle = '#B03224';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 18, 178, 24);
    ctx.fillStyle = '#B03224';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('OFFICIAL PHOTO FINISH', 34, 34);

    ctx.fillStyle = '#5E584D';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`DAILY DERBY · DAY ${dayStr} · ${condLabel}`, exp.width - 24, 34);
    ctx.textAlign = 'left';

    // Dark photo bezel + crisp HD zoomed photo preserving aspect ratio
    ctx.fillStyle = '#141210';
    ctx.fillRect(24, 52, 612, 344);
    const dstH = Math.min(336, Math.round(600 * (srcCanvas.height / Math.max(1, srcCanvas.width))));
    const dstY = 58 + Math.round((336 - dstH) / 2);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(srcCanvas, 30, dstY, 600, dstH);

    // Bottom Press Caption
    ctx.fillStyle = '#1C1915';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText(`#${winner.id} ${winner.name} · Official Winner`, 24, 424);

    ctx.fillStyle = '#5E584D';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`WON ${this.resultData.margin.toUpperCase()} · MIRROR WIRE VERIFIED`, exp.width - 24, 422);

    const link = document.createElement('a');
    link.download = `daily-derby-day-${dayStr}-photo-finish.png`;
    link.href = exp.toDataURL('image/png');
    link.click();
    this.showToast('Official photo-finish print saved');
  }

  private openTicketSlipModal() {
    const scrim = document.getElementById('ticket-slip-scrim');
    if (!scrim || !this.todayData) return;

    sound.playCardFlip();

    const horseId = this.lockedTip?.horseId ?? this.selectedHorseId;
    const horse = this.todayData.horses.find((h) => h.id === horseId) || this.todayData.horses[0];
    const pal = resolveHorsePalette(horse.id);
    const dayStr = String(this.todayData.day).padStart(2, '0');
    const { dist } = this.todayData.conditions;
    const condLabel = `${this.getTrackLabel(this.activeVisualTrack).toUpperCase()} ${dist.toUpperCase()}`;

    const silkBar = document.getElementById('slip-silk-bar');
    if (silkBar) silkBar.style.backgroundImage = getHorseSilkStripCss(horse.id);

    const portrait = document.getElementById('slip-portrait') as HTMLCanvasElement | null;
    if (portrait) renderHorsePortraitToCanvas(portrait, horse.id, 2, this.getHorseOutfit(horse.id));

    const serialEl = document.getElementById('slip-serial');
    const dayCondEl = document.getElementById('slip-day-cond');
    const titleEl = document.getElementById('slip-horse-title');
    const swatchEl = document.getElementById('slip-silk-swatch');
    const tacticEl = document.getElementById('slip-tactic-line');
    const shareEl = document.getElementById('slip-crowd-share');
    const payoffEl = document.getElementById('slip-payoff-pts');
    const statusEl = document.getElementById('slip-result-status');
    const stampEl = document.getElementById('slip-status-stamp');

    const serialNum = 4000 + this.todayData.day * 137 + horse.id * 89;
    if (serialEl) serialEl.textContent = `TOTE NO. DD-${dayStr}-${serialNum}`;
    if (dayCondEl) dayCondEl.textContent = `DAY ${dayStr} · ${condLabel}`;
    if (titleEl) titleEl.textContent = `#${horse.id} ${horse.name}`;
    if (swatchEl) swatchEl.style.background = pal.silk;

    if (tacticEl) {
      if (this.lockedTip?.action?.kind === 'carrot') {
        tacticEl.textContent = 'Edge: Carrot (+stamina)';
      } else if (this.lockedTip?.action?.kind === 'bell') {
        const rival = this.todayData.horses.find((h) => h.id === this.lockedTip?.action?.horseId);
        tacticEl.textContent = `Edge: Brass Bell on #${rival?.id ?? ''}`;
      } else {
        tacticEl.textContent = 'Straight Win Ticket (No edge)';
      }
    }

    const horseIdx = this.getHorseIndex(horse.id);
    const share = horseIdx >= 0 ? this.crowdData?.share[horseIdx] : undefined;
    const estPts = share !== undefined ? pointsFor(0, share) : null;
    if (shareEl) shareEl.textContent = share !== undefined ? `${Math.round(share * 100)}%` : 'TBD';
    if (payoffEl) payoffEl.textContent = estPts !== null ? `+${estPts} PTS` : 'UPDATING';

    const finished = this.hasRevealedResults;
    const winnerId = finished ? (this.resultData?.order[0] ?? -1) : -1;
    const userRank = finished && this.resultData ? this.resultData.order.indexOf(horse.id) + 1 : 0;
    const suffix = ['st', 'nd', 'rd', 'th', 'th', 'th'];

    if (stampEl && statusEl) {
      stampEl.classList.remove('winner');
      if (finished && winnerId === horse.id) {
        stampEl.textContent = 'WINNER';
        stampEl.classList.add('winner');
        statusEl.textContent = estPts !== null ? `1ST (+${estPts})` : '1ST PLACE';
      } else if (finished) {
        stampEl.textContent = 'SETTLED';
        statusEl.textContent = `PLACED ${userRank}${suffix[userRank - 1]?.toUpperCase() || 'TH'}`;
      } else {
        stampEl.textContent = 'LOCKED';
        statusEl.textContent = 'AT POST';
      }
    }

    scrim.classList.remove('hidden');
  }

  private downloadTicketSlipPng() {
    const horseId = this.lockedTip?.horseId ?? this.selectedHorseId;
    const horse = this.todayData.horses.find((h) => h.id === horseId) || this.todayData.horses[0];
    const pal = resolveHorsePalette(horse.id);
    const dayStr = String(this.todayData.day).padStart(2, '0');
    const { dist } = this.todayData.conditions;
    const condLabel = `${this.getTrackLabel(this.activeVisualTrack).toUpperCase()} ${dist.toUpperCase()}`;
    const horseIdx = this.getHorseIndex(horse.id);
    const share = horseIdx >= 0 ? this.crowdData?.share[horseIdx] : undefined;
    const estPts = share !== undefined ? pointsFor(0, share) : null;
    const finished = this.hasRevealedResults;
    const won = finished && this.resultData?.order[0] === horse.id;

    const exp = document.createElement('canvas');
    exp.width = 560;
    exp.height = 310;
    const ctx = exp.getContext('2d');
    if (!ctx) return;

    // Warm Churchill Downs parchment body
    ctx.fillStyle = '#FBF6E8';
    ctx.fillRect(0, 0, exp.width, exp.height);

    // Top silk stripe
    ctx.fillStyle = pal.silk;
    ctx.fillRect(0, 0, exp.width, 16);
    ctx.fillStyle = pal.silkAccent;
    for (let x = 0; x < exp.width; x += 36) {
      ctx.fillRect(x, 0, 12, 16);
    }

    // Outer frame
    ctx.strokeStyle = '#1C1915';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, exp.width - 4, exp.height - 4);

    // Header
    ctx.fillStyle = '#8C651B';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('DAILY DERBY TURF CLUB · OFFICIAL TIP TICKET', 24, 44);

    ctx.fillStyle = '#5E584D';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(`DAY ${dayStr} · ${condLabel} · TOTE NO. DD-${dayStr}-${4000 + this.todayData.day * 137 + horse.id * 89}`, 24, 64);

    // Portrait box
    const pCanvas = document.getElementById('slip-portrait') as HTMLCanvasElement | null;
    ctx.fillStyle = '#E5DCC7';
    ctx.fillRect(24, 82, 84, 84);
    ctx.strokeStyle = '#1C1915';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 82, 84, 84);
    if (pCanvas) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(pCanvas, 28, 86, 76, 76);
    }

    // Horse name & edge
    ctx.fillStyle = '#1C1915';
    ctx.font = 'bold 28px Georgia, serif';
    ctx.fillText(`#${horse.id} ${horse.name}`, 124, 118);

    const tacticStr =
      this.lockedTip?.action?.kind === 'carrot'
        ? 'EDGE: CARROT (+STAMINA)'
        : this.lockedTip?.action?.kind === 'bell'
          ? `EDGE: BRASS BELL ON #${this.lockedTip.action.horseId}`
          : 'STRAIGHT WIN TICKET';
    ctx.fillStyle = '#5E584D';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(tacticStr, 124, 144);

    // Diagonal Rubber Stamp
    ctx.save();
    ctx.translate(458, 108);
    ctx.rotate(0.14);
    const stampColor = won ? '#245A2D' : '#B03224';
    ctx.strokeStyle = stampColor;
    ctx.lineWidth = 3;
    ctx.strokeRect(-62, -16, 124, 30);
    ctx.fillStyle = stampColor;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(won ? 'WINNER' : finished ? 'SETTLED' : 'LOCKED', 0, 5);
    ctx.restore();

    // Dashed perforation divider
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#B5AA92';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, 186);
    ctx.lineTo(exp.width - 24, 186);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ledger row
    const cols = [
      { k: 'CROWD BACKING', v: share !== undefined ? `${Math.round(share * 100)}%` : 'TBD' },
      { k: 'WIN POINTS', v: estPts !== null ? `+${estPts} PTS` : 'UPDATING' },
      { k: 'STATUS', v: won ? '1ST PLACE' : finished ? 'OFFICIAL' : 'AT POST' },
    ];
    cols.forEach((col, i) => {
      const bx = 24 + i * 174;
      ctx.fillStyle = '#F1E8D2';
      ctx.fillRect(bx, 202, 164, 54);
      ctx.strokeStyle = '#D6CCB6';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, 202, 164, 54);
      ctx.fillStyle = '#5E584D';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(col.k, bx + 10, 222);
      ctx.fillStyle = '#1C1915';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(col.v, bx + 10, 244);
    });

    // Barcode strip at bottom
    ctx.fillStyle = '#1C1915';
    for (let x = 24; x < exp.width - 24; x += 7) {
      const w = ((x * 13) % 3) + 1;
      ctx.fillRect(x, 270, w, 22);
    }

    const link = document.createElement('a');
    link.download = `daily-derby-day-${dayStr}-ticket.png`;
    link.href = exp.toDataURL('image/png');
    link.click();
    this.showToast('Official club tip ticket saved');
  }

  private renderRankBadgeHtml(rank: number): string {
    if (rank >= 1 && rank <= 3) {
      const tiers = {
        1: {
          cls: 'medal-gold',
          label: '1st place gold badge',
          title: '1st · Gold',
          rim: '#8A5A04',
          face: '#F7C948',
          inner: '#DFA01C',
          shine: '#FFF3B0',
          ribbonL: '#B03224',
          ribbonR: '#8A2218',
          ink: '#382000',
        },
        2: {
          cls: 'medal-silver',
          label: '2nd place silver badge',
          title: '2nd · Silver',
          rim: '#5B6675',
          face: '#DCE3EC',
          inner: '#B4BFCD',
          shine: '#FFFFFF',
          ribbonL: '#2D5278',
          ribbonR: '#1F3A56',
          ink: '#161E29',
        },
        3: {
          cls: 'medal-bronze',
          label: '3rd place bronze badge',
          title: '3rd · Bronze',
          rim: '#6B3410',
          face: '#E3975E',
          inner: '#C16E35',
          shine: '#FAD0AD',
          ribbonL: '#2F6637',
          ribbonR: '#1E4624',
          ink: '#2C1102',
        },
      }[rank as 1 | 2 | 3];
      return `<span class="standings-rank is-medal ${tiers.cls}" aria-label="${tiers.label}" title="${tiers.title}"><svg class="medal-badge-svg" viewBox="0 0 20 22" width="20" height="22" aria-hidden="true"><polygon points="4,1 9,1 10,8 6,8" fill="${tiers.ribbonL}" stroke="#1E1B16" stroke-width="0.9" stroke-linejoin="round"/><polygon points="16,1 11,1 10,8 14,8" fill="${tiers.ribbonR}" stroke="#1E1B16" stroke-width="0.9" stroke-linejoin="round"/><rect x="7.5" y="6.8" width="5" height="2" rx="0.8" fill="${tiers.face}" stroke="${tiers.rim}" stroke-width="0.8"/><circle cx="10" cy="14.5" r="6.6" fill="${tiers.face}" stroke="${tiers.rim}" stroke-width="1.2"/><circle cx="10" cy="14.5" r="4.9" fill="${tiers.inner}" stroke="${tiers.shine}" stroke-width="0.7" opacity="0.92"/><path d="M6.4 11.4 A4.8 4.8 0 0 1 13.2 11.1" fill="none" stroke="${tiers.shine}" stroke-width="1" stroke-linecap="round" opacity="0.85"/><text x="10" y="17.2" text-anchor="middle" fill="${tiers.ink}" font-family="ui-monospace,Consolas,monospace" font-size="8.2" font-weight="900">${rank}</text></svg></span>`;
    }
    return `<span class="standings-rank">#${rank}</span>`;
  }

  private openStandingsModal() {
    if (this.currentScreen !== 'standings') {
      this.returnFromStandingsScreen = this.currentScreen;
    }
    sound.playCardFlip();
    this.showScreen('standings');

    const flairToggle = document.getElementById('chk-top-tipster-flair') as HTMLInputElement | null;
    if (flairToggle) {
      void fetchFlairPreference().then(({ enabled }) => {
        flairToggle.checked = enabled;
      });
    }
  }

  private closeStandingsPage() {
    if (this.currentScreen !== 'standings') return;
    let target = this.returnFromStandingsScreen;
    if (target === 'standings') target = 'paddock';
    if (target === 'race' && this.hasWatchedOfficialFinish) target = 'results';
    this.showScreen(target, { autoStartRace: false });
  }

  private renderStandingsList() {
    const listEl = document.getElementById('standings-list');
    const tabPlayers = document.getElementById('tab-standings-players');
    const tabHorses = document.getElementById('tab-standings-horses');
    const tabSharpest = document.getElementById('tab-standings-sharpest');
    const meBar = document.getElementById('standings-me-bar');
    const meRank = document.getElementById('standings-me-rank');
    const mePts = document.getElementById('standings-me-pts');
    if (!listEl) return;

    const isPlayers = this.standingsTab === 'players';
    tabPlayers?.classList.toggle('active', isPlayers);
    tabPlayers?.setAttribute('aria-selected', String(isPlayers));
    tabHorses?.classList.toggle('active', this.standingsTab === 'horses');
    tabHorses?.setAttribute('aria-selected', String(this.standingsTab === 'horses'));
    tabSharpest?.classList.toggle('active', this.standingsTab === 'sharpest');
    tabSharpest?.setAttribute('aria-selected', String(this.standingsTab === 'sharpest'));
    const minSharpRaces = this.leaderboardData?.sharpMinRaces ?? 7;
    const sharpestNote = document.getElementById('standings-sharpest-note');
    if (sharpestNote) {
      // The rule lives in the column header ("Tipster · 7+ races") so the list keeps its room.
      sharpestNote.classList.add('hidden');
      sharpestNote.textContent = `How often your tip finishes in the top 3. You need ${minSharpRaces} races to be listed.`;
    }
    // Each tab names its two number columns; the rows use the same column widths (style.css, data-tab).
    const card = listEl.closest('.standings-page-card') as HTMLElement | null;
    if (card) card.dataset.tab = this.standingsTab;
    const colHead = document.getElementById('standings-col-head');
    if (colHead) {
      const [who, sub, main] = isPlayers
        ? ['Tipster', 'Wins', 'Points']
        : this.standingsTab === 'sharpest'
          ? [`Tipster · ${minSharpRaces}+ races`, 'Top-3 tips', 'Hit rate']
          : ['Horse', 'Record', 'Wins'];
      colHead.innerHTML = `<span class="col-who">${who}</span><span class="col-sub">${sub}</span><span class="col-main">${main}</span>`;
    }
    // The flair switch is about tipsters, not horses.
    document.querySelector('.standings-flair-bar')?.classList.toggle('hidden', this.standingsTab === 'horses');

    listEl.innerHTML = '';

    if (isPlayers) {
      const season = this.leaderboardData?.season ?? [];
      if (season.length === 0) {
        listEl.innerHTML =
          '<div class="standings-empty">Season standings will appear once the first daily race finishes.</div>';
      } else {
        const cleanMe = this.userHandle.replace(/^u\//, '');
        season.forEach((entry, idx) => {
          const rank = idx + 1;
          const isMe = entry.user === cleanMe || this.leaderboardData?.me?.rank === rank;
          const topClass = rank <= 3 ? `is-top-${rank}` : '';
          const row = document.createElement('div');
          row.className = `standings-row ${topClass} ${isMe ? 'is-me' : ''}`.trim();
          row.innerHTML = `
            <div class="standings-row-left">
              ${this.renderRankBadgeHtml(rank)}
              <span class="standings-name"></span>
            </div>
            <div class="standings-row-right">
              <span class="standings-sub">${entry.winners}</span>
              <span class="standings-pts">${entry.points}</span>
            </div>
          `;
          const nameEl = row.querySelector('.standings-name');
          if (nameEl) nameEl.textContent = `u/${entry.user}`;
          listEl.appendChild(row);
        });
      }

      if (meBar && this.leaderboardData?.me) {
        meBar.classList.remove('hidden');
        if (meRank) meRank.textContent = `YOUR RANK: #${this.leaderboardData.me.rank}`;
        if (mePts) mePts.textContent = `${this.leaderboardData.me.points} PTS`;
        const streakEl = document.getElementById('standings-me-streak');
        if (streakEl) {
          const streak = this.stableState.streak ?? 0;
          if (streak >= 1) {
            streakEl.textContent = `${streak}d streak`;
            streakEl.classList.remove('hidden');
          } else {
            streakEl.classList.add('hidden');
          }
        }
      } else {
        meBar?.classList.add('hidden');
      }
    } else if (this.standingsTab === 'sharpest') {
      meBar?.classList.add('hidden');
      const entries = this.leaderboardData?.sharpest ?? [];
      if (!entries.length) {
        listEl.innerHTML =
          `<div class="standings-empty">No one has ${minSharpRaces} races yet. Tip every day to get listed.</div>`;
      } else {
        const cleanMe = this.userHandle.replace(/^u\//, '');
        entries.forEach((entry, idx) => {
          const rank = idx + 1;
          const isMe = entry.user === cleanMe || this.leaderboardData?.me?.sharpRank === rank;
          const topClass = rank <= 3 ? `is-top-${rank}` : '';
          const row = document.createElement('div');
          row.className = `standings-row ${topClass} ${isMe ? 'is-me' : ''}`.trim();
          row.innerHTML = `
            <div class="standings-row-left">
              ${this.renderRankBadgeHtml(rank)}
              <span class="standings-name"></span>
            </div>
            <div class="standings-row-right">
              <span class="standings-sub">${entry.top3} of ${entry.races}</span>
              <span class="standings-pts">${entry.hitRate}%</span>
            </div>
          `;
          const nameEl = row.querySelector('.standings-name');
          if (nameEl) nameEl.textContent = `u/${entry.user}`;
          listEl.appendChild(row);
        });
      }
      const me = this.leaderboardData?.me;
      if (meBar && me?.sharpRank !== undefined) {
        meBar.classList.remove('hidden');
        if (meRank) meRank.textContent = `YOUR RANK: #${me.sharpRank}`;
        if (mePts) mePts.textContent = `${me.hitRate ?? 0}% TOP 3`;
        document.getElementById('standings-me-streak')?.classList.add('hidden');
      }
    } else {
      meBar?.classList.add('hidden');
      const horses = this.leaderboardData?.horses ?? [];
      if (horses.length === 0) {
        listEl.innerHTML =
          '<div class="standings-empty">Runner win records will appear after today\'s race concludes.</div>';
      } else {
        horses.forEach((entry, idx) => {
          const rank = idx + 1;
          const topClass = rank <= 3 ? `is-top-${rank}` : '';
          const pal = entry.guest ? { silk: entry.silk ?? '#8A7F6C', name: entry.name ?? 'Guest' } : resolveHorsePalette(entry.horseId);
          const racesCount = typeof entry.races === 'number' ? entry.races : 0;
          const racesLabel = `${racesCount} ${racesCount === 1 ? 'race' : 'races'}`;
          const winsLabel = `${entry.wins} ${entry.wins === 1 ? 'win' : 'wins'}`;
          const row = document.createElement('div');
          row.className = `standings-row ${topClass}`.trim();
          row.innerHTML = `
            <div class="standings-row-left">
              ${this.renderRankBadgeHtml(rank)}
              <span class="podium-silk-bar" style="background:${pal.silk}"></span>
              <span class="standings-name"></span>
            </div>
            <div class="standings-row-right">
              <span class="standings-sub">${racesLabel} · ${entry.top3} top 3</span>
              <span class="standings-pts">${winsLabel}</span>
            </div>
          `;
          const nameEl = row.querySelector('.standings-name');
          // Guests have no fixed number (they run in whichever lane is free): just their name.
          if (nameEl) nameEl.textContent = entry.guest
            ? displayHorseName(entry.name ?? pal.name)
            : `#${entry.horseId} ${displayHorseName(entry.name ?? pal.name)}`;
          listEl.appendChild(row);
        });
      }
    }
  }

  private renderSharpestProgress() {
    const el = document.getElementById('results-sharpest-progress');
    const me = this.leaderboardData?.me;
    if (!el) return;
    if (me?.races === undefined || me.top3 === undefined || me.hitRate === undefined) {
      el.classList.add('hidden');
      return;
    }
    const needed = Math.max(0, (this.leaderboardData.sharpMinRaces ?? 7) - me.races);
    el.textContent = needed > 0
      ? `${needed} more ${needed === 1 ? 'race' : 'races'} to join the Sharpest table`
      : `Top 3 in ${me.top3} of your ${me.races} races (${me.hitRate}%)`;
    el.classList.remove('hidden');
  }

  /* ------------------------------------------------------------------------
     STABLE SHOP: HAY CURRENCY, 15 ACCESSORIES & REDDIT USERNAME CLAIMS
     ------------------------------------------------------------------------ */
  private applyStableNamesToCard() {
    if (!this.todayData) return;
    for (const horse of this.todayData.horses) {
      const cust = this.stableState.horses[horse.id];
      const base = this.baseHorseNames[horse.id] ?? HORSE_PALETTES[horse.id]?.name ?? horse.name;
      horse.name = (NAME_CLAIMS_ENABLED ? cust?.customName?.name : undefined) ?? base;
    }
  }

  private getHorseOutfit(horseId: number): HorseOutfit | undefined {
    const cust = this.stableState.horses[horseId];
    if (!cust) return undefined;
    const outfit: HorseOutfit = {};
    if (cust.head) outfit.head = cust.head.id;
    if (cust.neck) outfit.neck = cust.neck.id;
    if (cust.hooves) outfit.hooves = cust.hooves.id;
    return outfit.head || outfit.neck || outfit.hooves ? outfit : undefined;
  }

  private refreshHayUI() {
    const btn = document.getElementById('btn-open-stable');
    const mastheadHay = document.getElementById('masthead-hay');
    const modalHay = document.getElementById('stable-hay-balance');
    if (btn) btn.classList.toggle('hidden', !this.stableState.available);
    if (mastheadHay) mastheadHay.textContent = String(this.stableState.hay);
    if (modalHay) modalHay.textContent = String(this.stableState.hay);
    this.refreshClubMetaStrip();
  }

  private syncStableVisualsAcrossApp() {
    this.applyStableNamesToCard();
    this.refreshHayUI();
    if (this.trackRenderer) {
      this.trackRenderer.setOutfits(extractOutfitsFromStable(this.stableState.horses));
    }
    this.buildPortraitRail();
    this.refreshLockedBannerAndRail();
    if (this.currentScreen === 'paddock') {
      this.renderSpotlightHero(false);
    } else if (this.currentScreen === 'race' && !this.isRacing) {
      this.enterPreRaceGatesState();
    } else if (this.currentScreen === 'results' && this.hasRevealedResults) {
      this.renderOfficialResults();
    }
  }

  private openStableShopModal() {
    if (!this.lockedTip) {
      this.showToast('Tip a horse to style it');
      return;
    }
    const scrim = document.getElementById('stable-shop-scrim');
    if (!scrim || !this.todayData) return;
    this.stableHorseId = this.lockedTip.horseId;
    this.stablePreviewAccId = null;
    this.refreshHayUI();
    this.renderStableShop();
    scrim.classList.remove('hidden');
    this.startStablePreviewLoop();
  }

  private startStablePreviewLoop() {
    this.stopStablePreviewLoop();
    this.stablePreviewTick = 0;
    this.renderStablePreview();
    this.stablePreviewTimer = window.setInterval(() => {
      this.stablePreviewTick++;
      this.renderStablePreview();
    }, 110);
  }

  private stopStablePreviewLoop() {
    if (this.stablePreviewTimer !== null) {
      window.clearInterval(this.stablePreviewTimer);
      this.stablePreviewTimer = null;
    }
  }

  private getEffectiveStablePreviewOutfit(horseId: number): HorseOutfit {
    const base = { ...(this.getHorseOutfit(horseId) ?? {}) };
    if (this.stableTab !== 'name' && this.stablePreviewAccId) {
      const acc = ACCESSORY_BY_ID[this.stablePreviewAccId];
      if (acc && acc.slot === this.stableTab) {
        base[acc.slot] = acc.id;
      }
    }
    return base;
  }

  private formatHorseStableCredit(horseId: number, isWinner = false): string {
    const cust = this.stableState.horses[horseId];
    if (!cust) return '';
    const contributors = Array.from(
      new Set(
        [cust.customName?.by, cust.head?.by, cust.neck?.by, cust.hooves?.by].filter((v): v is string => Boolean(v))
      )
    );
    if (contributors.length === 0) return '';
    const prefix = isWinner ? 'Winning look' : cust.customName && !cust.head && !cust.neck && !cust.hooves ? 'Named' : 'Styled';
    if (contributors.length === 1) {
      return `${prefix} by ${contributors[0]}`;
    }
    return `${prefix} by ${contributors[0]} +${contributors.length - 1}`;
  }

  private openHorseCreditsNote(horseId: number) {
    const cust = this.stableState.horses[horseId];
    if (!cust || !this.todayData) return;
    const scrim = document.getElementById('steward-note-scrim');
    const eyebrow = document.getElementById('steward-note-eyebrow');
    const title = document.getElementById('steward-note-title');
    const body = document.getElementById('steward-note-body');
    const meta = document.getElementById('steward-note-meta');
    const previewBox = document.getElementById('steward-track-preview');
    if (!scrim || !eyebrow || !title || !body || !meta) return;

    const horse = this.todayData.horses.find((h) => h.id === horseId);
    const origName = this.baseHorseNames[horseId] ?? HORSE_PALETTES[horseId]?.name ?? `Horse #${horseId}`;
    const lines: string[] = [];
    if (cust.customName) {
      lines.push(`Name: ${cust.customName.by} (was ${origName})`);
    }
    if (cust.head) {
      const accName = ACCESSORY_BY_ID[cust.head.id]?.name ?? 'Headgear';
      lines.push(`Head (${accName}): ${cust.head.by}`);
    }
    if (cust.neck) {
      const accName = ACCESSORY_BY_ID[cust.neck.id]?.name ?? 'Neck';
      lines.push(`Neck (${accName}): ${cust.neck.by}`);
    }
    if (cust.hooves) {
      const accName = ACCESSORY_BY_ID[cust.hooves.id]?.name ?? 'Hooves';
      lines.push(`Hooves (${accName}): ${cust.hooves.by}`);
    }
    if (lines.length === 0) return;

    sound.playCardFlip();
    previewBox?.classList.add('hidden');
    eyebrow.textContent = `DAY ${String(this.todayData.day).padStart(2, '0')} · STABLE CREDITS`;
    title.textContent = `#${horseId} ${horse?.name ?? origName}`;
    body.textContent = lines.join(' · ');
    meta.textContent = 'Each runner has 4 daily cosmetic slots (Name, Head, Neck, Hooves) locked for the whole subreddit.';
    scrim.classList.remove('hidden');
  }

  private startIntroGateLoop() {
    this.stopIntroGateLoop();
    const canvas = document.getElementById('intro-gate-canvas') as HTMLCanvasElement | null;
    if (!canvas || !this.todayData) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      if (this.currentScreen !== 'intro') return;
      if (canvas.offsetParent === null) return;
      renderSplashGateScene(
        ctx,
        this.todayData.horses,
        this.todayData.conditions,
        this.introGateTick,
        this.activeVisualTrack,
        extractOutfitsFromStable(this.stableState.horses)
      );
      this.introGateTick++;
    };
    draw();
    this.introGateTimer = window.setInterval(draw, 120);
  }

  private stopIntroGateLoop() {
    if (this.introGateTimer !== null) {
      window.clearInterval(this.introGateTimer);
      this.introGateTimer = null;
    }
  }

  private startPaddockGallopLoop() {
    this.stopPaddockGallopLoop();
    this.paddockGallopTick = 0;
    this.renderPaddockGallopFrame();
    this.paddockGallopTimer = window.setInterval(() => {
      if (this.currentScreen !== 'paddock') return;
      this.paddockGallopTick++;
      this.renderPaddockGallopFrame();
    }, 95);
  }

  private stopPaddockGallopLoop() {
    if (this.paddockGallopTimer !== null) {
      window.clearInterval(this.paddockGallopTimer);
      this.paddockGallopTimer = null;
    }
  }

  private renderPaddockGallopFrame() {
    const strip = document.getElementById('paddock-gallop-strip');
    const canvas = document.getElementById('paddock-gallop-canvas') as HTMLCanvasElement | null;
    const tagEl = document.getElementById('paddock-gallop-tag');
    if (!strip || !canvas || !this.todayData) return;

    const rect = strip.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;

    const targetH = 96;
    const targetW = Math.max(320, Math.min(640, Math.round(targetH * (rect.width / rect.height))));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId) || this.todayData.horses[0];
    if (!horse) return;

    const track = this.activeVisualTrack;
    const isNight = track === 'night';
    const isSnow = track === 'snow';
    const isMuddy = track === 'muddy';
    const trackWord = this.getTrackLabel(track).toUpperCase();
    if (tagEl) tagEl.textContent = `#${horse.id} ${horse.name.toUpperCase()} · ${trackWord} TURF`;

    ctx.imageSmoothingEnabled = false;
    const w = canvas.width;
    const h = canvas.height;
    const t = this.paddockGallopTick;

    // 1. Multi-band vintage sky
    const skyBands = isNight
      ? ['#0A1024', '#111B36', '#192647']
      : isSnow
        ? ['#94A9BD', '#B3C5D6', '#D2DFE9']
        : isMuddy
          ? ['#4F5B67', '#677480', '#838F99']
          : ['#7FA3BD', '#A4C1D4', '#D7DFCF'];
    ctx.fillStyle = skyBands[0];
    ctx.fillRect(0, 0, w, 10);
    ctx.fillStyle = skyBands[1];
    ctx.fillRect(0, 10, w, 10);
    ctx.fillStyle = skyBands[2];
    ctx.fillRect(0, 20, w, 12);

    // Stars (night) or drifting clouds (day/muddy/snow)
    if (isNight) {
      for (let i = 0; i < 28; i++) {
        const sx = (i * 29 + 13) % w;
        const sy = 2 + ((i * 7) % 18);
        const twinkle = (t + i) % 10 < 7;
        ctx.fillStyle = twinkle ? '#FFF4C8' : '#7C8FB5';
        ctx.fillRect(sx, sy, 1, 1);
      }
    } else {
      const cloudShift = Math.floor(t * 0.4);
      ctx.fillStyle = isMuddy ? 'rgba(210, 218, 224, 0.35)' : 'rgba(255, 252, 242, 0.72)';
      for (let i = 0; i < 6; i++) {
        const cx = ((i * 118 - cloudShift) % (w + 90) + (w + 90)) % (w + 90) - 45;
        const cy = 5 + (i % 2) * 5;
        ctx.fillRect(cx, cy + 2, 24, 4);
        ctx.fillRect(cx + 5, cy, 14, 3);
      }
    }

    // 2. Distant rolling countryside hills & cypress silhouettes (slow 0.25x parallax)
    const hillShift = Math.floor(t * 1.2);
    ctx.fillStyle = isNight ? '#131F2C' : isSnow ? '#A7BACB' : isMuddy ? '#4A5B50' : '#5F8456';
    for (let x = 0; x < w; x += 4) {
      const hillH = 4 + Math.round(Math.sin((x + hillShift) * 0.025) * 3);
      ctx.fillRect(x, 27 - hillH, 4, hillH + 4);
    }
    ctx.fillStyle = isNight ? '#0D171F' : isSnow ? '#7C93A8' : '#355433';
    for (let i = 0; i < Math.ceil(w / 68) + 2; i++) {
      const tx = ((i * 68 - hillShift) % (w + 68) + (w + 68)) % (w + 68) - 20;
      ctx.fillRect(tx, 19, 3, 9);
      ctx.fillRect(tx + 1, 17, 1, 2);
    }

    // 3. Vintage Ascot striped grandstand awning, waving pennants & cheering crowd (0.55x parallax)
    const standShift = Math.floor(t * 2.8);
    // Awning stripes
    const stripeW = 10;
    const stripeOff = standShift % (stripeW * 2);
    for (let x = -stripeOff; x < w + stripeW * 2; x += stripeW) {
      const idx = Math.floor((x + stripeOff) / stripeW);
      ctx.fillStyle =
        idx % 2 === 0
          ? isNight
            ? '#1E3A2A'
            : '#2C5C3E'
          : isNight
            ? '#C9BEA0'
            : '#FAF4E4';
      ctx.fillRect(x, 22, stripeW, 5);
    }
    ctx.fillStyle = '#1B1714';
    ctx.fillRect(0, 27, w, 1);

    // Waving pennants along roof
    const flagColors = ['#C83232', '#E2B448', '#2E5B88', '#FAF6EC'];
    const flagStep = 46;
    const flagOff = standShift % flagStep;
    for (let i = 0; i < Math.ceil(w / flagStep) + 2; i++) {
      const fx = i * flagStep - flagOff;
      ctx.fillStyle = '#3B342C';
      ctx.fillRect(fx, 15, 1, 7);
      ctx.fillStyle = flagColors[i % flagColors.length];
      const wave = (t + i) % 4 < 2 ? 0 : 1;
      ctx.fillRect(fx + 1, 15 + wave, 6, 3);
    }

    // Dark shaded grandstand interior + tiny spectator dots
    ctx.fillStyle = isNight ? '#1A1614' : '#322922';
    ctx.fillRect(0, 28, w, 12);
    const crowdColors = ['#D9534F', '#E8B84B', '#5A8AB5', '#FAF6EC', '#D97B48'];
    const crowdStep = 9;
    const crowdOff = standShift % crowdStep;
    for (let x = -crowdOff; x < w + crowdStep; x += crowdStep) {
      const ci = Math.abs(Math.floor((x + standShift) / crowdStep));
      const bob = (t + ci) % 6 < 3 ? 0 : 1;
      ctx.fillStyle = crowdColors[ci % crowdColors.length];
      ctx.fillRect(x + 2, 31 - bob, 4, 4);
      ctx.fillStyle = '#E8C5A0';
      ctx.fillRect(x + 3, 29 - bob, 2, 2);
    }

    // Night warm floodlight cones behind top rail
    if (isNight) {
      const lightStep = 140;
      const lightOff = (t * 5) % lightStep;
      for (let lx = -lightOff; lx < w + lightStep; lx += lightStep) {
        ctx.fillStyle = '#2B3548';
        ctx.fillRect(lx, 4, 3, 38);
        ctx.fillStyle = '#FFF0B8';
        ctx.fillRect(lx - 3, 3, 9, 3);
        ctx.fillStyle = 'rgba(255, 214, 128, 0.14)';
        ctx.beginPath();
        ctx.moveTo(lx - 2, 6);
        ctx.lineTo(lx + 5, 6);
        ctx.lineTo(lx + 38, 86);
        ctx.lineTo(lx - 34, 86);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 4. Lush hedge with marigold blooms + scrolling white timber rail & furlong poles (1.0x parallax)
    ctx.fillStyle = isNight ? '#192F1E' : isSnow ? '#D5E4F0' : '#3B6A36';
    ctx.fillRect(0, 39, w, 6);
    if (!isSnow) {
      const bloomOff = (t * 6) % 18;
      ctx.fillStyle = isNight ? '#E6B245' : '#E8B84B';
      for (let bx = -bloomOff; bx < w + 18; bx += 18) {
        ctx.fillRect(bx + 4, 41, 2, 1);
      }
    }

    const postStep = 28;
    const scrollOffset = (t * 7) % postStep;
    ctx.fillStyle = isNight ? '#D9CCB0' : '#FAF6EC';
    ctx.fillRect(0, 44, w, 2);
    for (let x = -scrollOffset; x < w + postStep; x += postStep) {
      ctx.fillRect(x, 42, 2, 8);
    }

    // Red-and-white furlong marker poles
    const poleStep = 130;
    const poleOff = (t * 7) % poleStep;
    for (let px = -poleOff; px < w + poleStep; px += poleStep) {
      ctx.fillStyle = '#FAF6EC';
      ctx.fillRect(px, 32, 2, 14);
      ctx.fillStyle = '#C83232';
      ctx.fillRect(px, 34, 2, 3);
      ctx.fillRect(px, 40, 2, 3);
    }

    // 5. Textured track surface + foreground turf verge
    ctx.fillStyle = isMuddy ? '#6B4F35' : isSnow ? '#DFEBF5' : isNight ? '#4C3929' : '#BC9261';
    ctx.fillRect(0, 48, w, h - 54);
    // Subtle deeper upper & lower track bands for depth
    ctx.fillStyle = isMuddy ? '#59402A' : isSnow ? '#CEDEEB' : isNight ? '#3E2E21' : '#AC8252';
    ctx.fillRect(0, 48, w, 5);
    ctx.fillRect(0, h - 13, w, 7);

    // Scrolling turf specks & mud puddles
    const speckStep = 34;
    const speckOff = (t * 9) % speckStep;
    ctx.fillStyle = isMuddy ? '#46311F' : isSnow ? '#B8CEE0' : isNight ? '#35261A' : '#9A7247';
    for (let x = -speckOff; x < w + speckStep; x += speckStep) {
      ctx.fillRect(x, 56, 6, 1);
      ctx.fillRect(x + 15, 68, 8, 1);
      ctx.fillRect(x + 25, 79, 5, 1);
    }
    if (isMuddy) {
      const pudStep = 95;
      const pudOff = (t * 9) % pudStep;
      for (let x = -pudOff; x < w + pudStep; x += pudStep) {
        ctx.fillStyle = '#4B5E6B';
        ctx.fillRect(x + 12, 74, 16, 3);
        ctx.fillStyle = 'rgba(200, 222, 236, 0.45)';
        ctx.fillRect(x + 15, 75, 8, 1);
      }
    }

    // Foreground lush verge & white rail strip at very bottom (y = 90..96)
    ctx.fillStyle = isNight ? '#152719' : isSnow ? '#C5D6E6' : '#355D2F';
    ctx.fillRect(0, h - 6, w, 6);
    ctx.fillStyle = isNight ? '#C9BC9E' : '#FAF6EC';
    ctx.fillRect(0, h - 7, w, 1);

    // 6. Selected horse galloping cleanly in center — full hooves, shadow & headgear visible!
    const scale = 2;
    const drawX = Math.round(w / 2 - (32 * scale) / 2);
    const drawY = 30;
    drawHorseSprite(ctx, horse.id, 'gallop', t % 6, drawX, drawY, scale, {
      showShadow: true,
      showNumber: true,
      outfit: this.getHorseOutfit(horse.id),
    });

    // 7. Animated hoof dust / mud splashes / unicorn starlight trail behind hooves
    const isUnicorn = Boolean(resolveHorsePalette(horse.id).isUnicorn);
    for (let i = 0; i < 6; i++) {
      const age = (t + i * 2) % 8;
      const px = drawX + 6 - age * 4 - (i % 3) * 3;
      const py = drawY + 46 - Math.sin((age / 8) * Math.PI) * 7 + (i % 2) * 3;
      if (isUnicorn) {
        const spark = ['#FFF4B8', '#FF94CC', '#8CC8FF', '#C79BFF'][i % 4];
        ctx.fillStyle = spark;
        ctx.fillRect(px, py - 10, 2, 2);
      }
      ctx.fillStyle = isMuddy ? '#4A3420' : isSnow ? '#FFFFFF' : '#E2C69B';
      ctx.fillRect(px, py, age < 4 ? 3 : 2, age < 4 ? 2 : 1);
    }

    // 8. Subtle weather overlay (rain streaks or snowflakes)
    if (isMuddy) {
      ctx.fillStyle = 'rgba(205, 224, 240, 0.42)';
      for (let i = 0; i < 22; i++) {
        const rx = ((i * 29 - t * 10) % w + w) % w;
        const ry = (i * 19 + t * 8) % h;
        ctx.fillRect(rx, ry, 1, 5);
      }
    } else if (isSnow) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      for (let i = 0; i < 24; i++) {
        const sx = ((i * 27 - t * 3) % w + w) % w;
        const sy = (i * 17 + t * 3) % h;
        ctx.fillRect(sx, sy, 2, 2);
      }
    }
  }

  private renderStablePreview() {
    const horse = this.todayData?.horses.find((h) => h.id === this.stableHorseId);
    if (!horse) return;

    const outfit = this.getEffectiveStablePreviewOutfit(horse.id);
    const portraitCanvas = document.getElementById('stable-preview-portrait') as HTMLCanvasElement | null;
    if (portraitCanvas) {
      renderHorsePortraitToCanvas(portraitCanvas, horse.id, 2, outfit);
    }

    const spriteCanvas = document.getElementById('stable-preview-sprite') as HTMLCanvasElement | null;
    if (spriteCanvas) {
      const ctx = spriteCanvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        const w = spriteCanvas.width;
        const h = spriteCanvas.height;
        const track = this.activeVisualTrack;
        // Mini-turf dressing room backdrop matched to today's live track
        ctx.fillStyle =
          track === 'night'
            ? '#131C34'
            : track === 'snow'
              ? '#CFDCE8'
              : track === 'muddy'
                ? '#78848F'
                : '#CFE0EC';
        ctx.fillRect(0, 0, w, h);

        // White mini rail & track ground strip
        ctx.fillStyle = track === 'night' ? '#1A2D1E' : track === 'snow' ? '#E4EFF7' : '#3C6B37';
        ctx.fillRect(0, h - 34, w, 10);
        ctx.fillStyle = track === 'night' ? '#D9CEB4' : '#FAF6EC';
        ctx.fillRect(0, h - 25, w, 2);
        ctx.fillStyle =
          track === 'muddy'
            ? '#694E35'
            : track === 'snow'
              ? '#DEE9F2'
              : track === 'night'
                ? '#523E2D'
                : '#BC9261';
        ctx.fillRect(0, h - 23, w, 23);

        drawHorseSprite(ctx, horse.id, 'gallop', this.stablePreviewTick % 6, 4, -2, 3.2, {
          showShadow: true,
          showNumber: true,
          outfit,
        });
      }
    }
  }

  private renderStableShop() {
    if (!this.todayData) return;
    this.refreshHayUI();

    const horse = this.todayData.horses.find((h) => h.id === this.stableHorseId) || this.todayData.horses[0];
    const cust = this.stableState.horses[horse.id] ?? {};
    const dayStr = String(this.todayData.day).padStart(2, '0');

    // 1. Render 6-horse selector rail
    const rail = document.getElementById('stable-horse-rail');
    if (rail) {
      rail.innerHTML = '';
      this.todayData.horses.forEach((h) => {
        const pal = resolveHorsePalette(h.id);
        const hc = this.stableState.horses[h.id];
        const hasGear = Boolean(hc && (hc.head || hc.neck || hc.hooves || hc.customName));
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.disabled = h.id !== this.lockedTip?.horseId;
        btn.className = `stable-horse-pill ${h.id === horse.id ? 'active' : ''} ${hasGear ? 'has-gear' : ''}`;
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(h.id === horse.id));
        btn.innerHTML = `
          <span class="stable-pill-top">
            <span class="stable-silk-dot" style="background:${pal?.silk ?? h.silk}"></span>
            <span>#${h.id}</span>
          </span>
          <span class="stable-pill-name">${this.getShortHorseLabel(h.name)}</span>
        `;
        btn.addEventListener('click', () => {
          if (this.stableHorseId === h.id) return;
          sound.playCardFlip();
          this.stableHorseId = h.id;
          this.stablePreviewAccId = null;
          this.renderStableShop();
        });
        rail.appendChild(btn);
      });
    }

    // 2. Preview banner metadata
    const nameEl = document.getElementById('stable-horse-name');
    const badgeEl = document.getElementById('stable-horse-badge');
    const subEl = document.getElementById('stable-horse-sub');
    const styledCount = [cust.head, cust.neck, cust.hooves, cust.customName].filter(Boolean).length;

    if (nameEl) nameEl.textContent = `#${horse.id} ${horse.name}`;
    if (badgeEl) {
      badgeEl.classList.toggle('hidden', !cust.customName);
      if (cust.customName) badgeEl.textContent = `CLAIMED · ${cust.customName.by}`;
    }
    if (subEl) {
      if (cust.customName) {
        const orig = this.baseHorseNames[horse.id] ?? HORSE_PALETTES[horse.id]?.name ?? '';
        subEl.textContent = `was ${orig} · Day ${dayStr}`;
        subEl.classList.remove('hidden');
      } else {
        subEl.textContent = '';
        subEl.classList.add('hidden');
      }
    }

    const slotPillsEl = document.getElementById('stable-slot-pills');
    if (slotPillsEl) {
      const slots: Array<{ label: string; entry?: { id: AccessoryId; by: string } }> = [
        { label: 'Head', entry: cust.head },
        { label: 'Neck', entry: cust.neck },
        { label: 'Hooves', entry: cust.hooves },
      ];
      slotPillsEl.innerHTML = slots
        .map((s) => {
          if (s.entry) {
            return `<span class="stable-slot-pill is-locked" title="${s.label} locked by ${s.entry.by}">${s.label} ✓</span>`;
          }
          return `<span class="stable-slot-pill">${s.label}</span>`;
        })
        .join('');
    }

    // 3. Sync category tabs
    document.querySelectorAll<HTMLButtonElement>('[data-stable-tab]').forEach((tabBtn) => {
      const isAct = tabBtn.dataset.stableTab === this.stableTab;
      tabBtn.classList.toggle('active', isAct);
      tabBtn.setAttribute('aria-selected', String(isAct));
    });

    // 4. Render either Accessory Grid OR Username Claim Panel
    const accGrid = document.getElementById('stable-acc-grid');
    const namePanel = document.getElementById('stable-name-panel');
    const footerNote = document.getElementById('stable-footer-note');
    const claimBtn = document.getElementById('btn-stable-claim') as HTMLButtonElement | null;

    const hayBtnPrice = (label: string, cost: number) =>
      `<span>${label}</span><span class="btn-hay-price"><span class="icon-slot icon-xs">${ICONS.hay}</span><span>${cost}</span></span>`;

    if (this.stableTab === 'name') {
      accGrid?.classList.add('hidden');
      namePanel?.classList.remove('hidden');

      const nameOld = document.getElementById('stable-name-old');
      const nameHead = document.getElementById('stable-name-headline');
      const nameDesc = document.getElementById('stable-name-desc');
      const displayHandle = this.userHandle.startsWith('u/') ? this.userHandle : `u/${this.userHandle}`;
      const origName = this.baseHorseNames[horse.id] ?? HORSE_PALETTES[horse.id]?.name ?? horse.name;
      const cooldownActive =
        typeof this.stableState.myClaimedNameDay === 'number' &&
        this.todayData.day === this.stableState.myClaimedNameDay;

      if (nameOld) nameOld.textContent = `#${horse.id} ${origName}`;

      if (cust.customName) {
        if (nameHead) nameHead.textContent = cust.customName.by;
        if (nameDesc) {
          nameDesc.textContent = `Claimed for Day ${dayStr} · Resets fresh tomorrow`;
        }
        if (footerNote) footerNote.textContent = `Locked by ${cust.customName.by}`;
        if (claimBtn) {
          claimBtn.disabled = true;
          claimBtn.textContent = 'Claimed Today';
        }
      } else {
        if (nameHead) nameHead.textContent = displayHandle;
        if (nameDesc) {
          nameDesc.textContent = `Shown to everyone on Day ${dayStr} · One name claim per day`;
        }
        if (cooldownActive) {
          if (footerNote) footerNote.textContent = 'You have already claimed a name today';
          if (claimBtn) {
            claimBtn.disabled = true;
            claimBtn.innerHTML = hayBtnPrice('Claim', NAME_CLAIM_COST_HAY);
          }
        } else if (this.stableState.hay < NAME_CLAIM_COST_HAY) {
          if (footerNote) {
            footerNote.innerHTML = `Need <span class="inline-hay-need"><span class="icon-slot icon-xs">${ICONS.hay}</span>${NAME_CLAIM_COST_HAY - this.stableState.hay}</span> more`;
          }
          if (claimBtn) {
            claimBtn.disabled = true;
            claimBtn.innerHTML = hayBtnPrice('Claim', NAME_CLAIM_COST_HAY);
          }
        } else {
          if (footerNote) footerNote.textContent = 'Verified Reddit username only';
          if (claimBtn) {
            claimBtn.disabled = false;
            claimBtn.innerHTML = hayBtnPrice('Claim', NAME_CLAIM_COST_HAY);
          }
        }
      }
    } else {
      accGrid?.classList.remove('hidden');
      namePanel?.classList.add('hidden');

      const slot = this.stableTab;
      const items = ACCESSORIES.filter((a) => a.slot === slot);
      const lockedEntry = cust[slot];

      if (!this.stablePreviewAccId || ACCESSORY_BY_ID[this.stablePreviewAccId]?.slot !== slot) {
        this.stablePreviewAccId = lockedEntry?.id ?? items[0]?.id ?? null;
      }

      if (accGrid) {
        accGrid.innerHTML = '';
        for (const item of items) {
          const isEquipped = lockedEntry?.id === item.id;
          const isSelected = this.stablePreviewAccId === item.id;
          const card = document.createElement('button');
          card.type = 'button';
          card.className = `stable-acc-card ${isSelected ? 'selected' : ''} ${isEquipped ? 'is-equipped' : ''}`;
          card.title = item.tagline;

          const iconCanvas = document.createElement('canvas');
          iconCanvas.className = 'stable-acc-icon';
          renderAccessoryIconToCanvas(iconCanvas, item.id, 3);

          const nm = document.createElement('span');
          nm.className = 'stable-acc-name';
          nm.textContent = item.name;

          const costEl = document.createElement('span');
          if (isEquipped) {
            costEl.className = 'stable-acc-equipped-tag';
            costEl.textContent = 'EQUIPPED';
          } else {
            costEl.className = 'stable-acc-cost';
            costEl.innerHTML = `<span class="icon-slot icon-xs">${ICONS.hay}</span><span>${item.costHay}</span>`;
          }

          card.append(iconCanvas, nm, costEl);
          card.addEventListener('click', () => {
            this.stablePreviewAccId = item.id;
            sound.playAccessoryEquip(item.id);
            this.renderStableShop();
          });
          accGrid.appendChild(card);
        }
      }

      const selectedItem = this.stablePreviewAccId ? ACCESSORY_BY_ID[this.stablePreviewAccId] : undefined;
      const styledOthers = (this.stableState.myStyledHorseIds ?? []).filter((id) => id !== horse.id);

      if (lockedEntry) {
        const eqName = ACCESSORY_BY_ID[lockedEntry.id]?.name ?? 'Accessory';
        if (footerNote) footerNote.textContent = `${eqName} · by ${lockedEntry.by}`;
        if (claimBtn) {
          claimBtn.disabled = true;
          claimBtn.textContent = 'Slot Locked Today';
        }
      } else if (styledOthers.length > 0) {
        if (footerNote) footerNote.textContent = `1 horse/day limit (styled #${styledOthers[0]})`;
        if (claimBtn) {
          claimBtn.disabled = true;
          claimBtn.innerHTML = selectedItem ? hayBtnPrice('Equip', selectedItem.costHay) : 'Select Item';
        }
      } else if (selectedItem) {
        const canAfford = this.stableState.hay >= selectedItem.costHay;
        if (footerNote) {
          if (canAfford) {
            footerNote.textContent = `${selectedItem.tagline} · Day ${dayStr}`;
          } else {
            footerNote.innerHTML = `Need <span class="inline-hay-need"><span class="icon-slot icon-xs">${ICONS.hay}</span>${selectedItem.costHay - this.stableState.hay}</span> more`;
          }
        }
        if (claimBtn) {
          claimBtn.disabled = !canAfford;
          claimBtn.innerHTML = hayBtnPrice('Equip', selectedItem.costHay);
        }
      }
    }

    const shopClosed = this.isRaceClosed() || this.isRaceFinished();
    if (shopClosed) {
      if (footerNote) footerNote.textContent = "Race closed · Style tomorrow's runners!";
      if (claimBtn) {
        claimBtn.disabled = true;
        claimBtn.textContent = 'Race Closed';
      }
    }

    this.renderStablePreview();
  }

  private async handleStableClaim() {
    if (!this.todayData) return;
    const claimBtn = document.getElementById('btn-stable-claim') as HTMLButtonElement | null;
    if (claimBtn) claimBtn.disabled = true;

    try {
      const updated = await claimStableItem({
        day: this.todayData.day,
        horseId: this.stableHorseId,
        slot: this.stableTab,
        accessoryId: this.stableTab === 'name' ? undefined : this.stablePreviewAccId ?? undefined,
        userHandle: this.userHandle.startsWith('u/') ? this.userHandle : `u/${this.userHandle}`,
      });
      this.stableState = updated;

      if (this.stableTab === 'name') {
        sound.playNameClaimFanfare();
        this.showToast(`Horse #${this.stableHorseId} is now riding as ${this.userHandle} for Day ${String(this.todayData.day).padStart(2, '0')}!`);
      } else if (this.stablePreviewAccId) {
        const acc = ACCESSORY_BY_ID[this.stablePreviewAccId];
        sound.playHaySpend();
        window.setTimeout(() => {
          if (this.stablePreviewAccId) sound.playAccessoryEquip(this.stablePreviewAccId);
        }, 120);
        this.showToast(`Equipped ${acc?.name ?? 'accessory'} on #${this.stableHorseId} for the whole subreddit!`);
      }

      this.syncStableVisualsAcrossApp();
      this.renderStableShop();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not complete stable claim';
      this.showToast(msg);
      this.renderStableShop();
    }
  }

  /* ------------------------------------------------------------------------
     MODERATOR HORSE STUDIO (IMAGE-TO-PALETTE + LIVE PREVIEW)
     ------------------------------------------------------------------------ */
  private bindModStudioUI() {
    const openBtn = document.getElementById('btn-open-mod-studio');
    const closeBtn = document.getElementById('btn-close-mod-studio');
    const modal = document.getElementById('mod-studio-modal');
    const nameInput = document.getElementById('mod-studio-name') as HTMLInputElement | null;
    const coatCustom = document.getElementById('mod-studio-coat-custom') as HTMLInputElement | null;
    const silkCustom = document.getElementById('mod-studio-silk-custom') as HTMLInputElement | null;
    const eyeCustom = document.getElementById('mod-studio-eye-custom') as HTMLInputElement | null;
    const bootCustom = document.getElementById('mod-studio-boot-custom') as HTMLInputElement | null;
    const fileInput = document.getElementById('mod-studio-image-input') as HTMLInputElement | null;
    const dropzone = document.getElementById('mod-studio-dropzone');
    const cancelPaletteBtn = document.getElementById('btn-mod-cancel-palette');
    const applyPaletteBtn = document.getElementById('btn-mod-apply-palette');
    const resetBtn = document.getElementById('btn-mod-reset-slot');
    const saveBtn = document.getElementById('btn-mod-save-slot');

    openBtn?.addEventListener('click', () => {
      if (!IS_MOCK_MODE && this.todayData.isMod !== true) return;
      sound.playButtonTap();
      // Opens in place, like the Stable Shop: no jump to full screen.
      this.openModStudio(this.selectedHorseId || 1);
    });

    closeBtn?.addEventListener('click', () => {
      sound.playSwitchClick();
      this.closeModStudio();
    });

    modal?.addEventListener('click', (e) => {
      if (e.target === modal) this.closeModStudio();
    });

    nameInput?.addEventListener('input', () => {
      this.modStudioDraft.name = nameInput.value;
      const errEl = document.getElementById('mod-studio-name-error');
      if (errEl) errEl.classList.add('hidden');
    });

    coatCustom?.addEventListener('input', () => {
      this.modStudioDraft.coat = coatCustom.value.toUpperCase();
      this.syncModStudioControls();
    });

    silkCustom?.addEventListener('input', () => {
      this.modStudioDraft.silk = silkCustom.value.toUpperCase();
      this.syncModStudioControls();
    });

    eyeCustom?.addEventListener('input', () => {
      this.modStudioDraft.eyeColor = eyeCustom.value.toUpperCase();
      this.syncModStudioControls();
    });

    bootCustom?.addEventListener('input', () => {
      this.modStudioDraft.bootColor = bootCustom.value.toUpperCase();
      this.syncModStudioControls();
    });

    const handleImageFile = async (file: File | undefined) => {
      if (!file || !file.type.startsWith('image/')) {
        this.showToast('Please select an image file.');
        return;
      }
      try {
        const colors = await extractPaletteFromFile(file, 12);
        this.modExtractedPalette = colors;
        this.modImageChoices = [null, null, null, null];
        this.modImageTarget = 0;
        this.modPaletteOpen = true;
        sound.playCardFlip();
        this.renderModExtractedChips();
        const statusEl = document.getElementById('mod-studio-status');
        if (statusEl) {
          statusEl.textContent = `Found ${colors.length} image colors. Choose four to apply.`;
        }
      } catch {
        this.showToast('Could not read that image file.');
      }
    };

    fileInput?.addEventListener('change', () => {
      void handleImageFile(fileInput.files?.[0]);
      fileInput.value = '';
    });

    dropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone?.addEventListener('dragleave', () => {
      dropzone.classList.remove('is-dragover');
    });
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      void handleImageFile(e.dataTransfer?.files?.[0]);
    });

    cancelPaletteBtn?.addEventListener('click', () => {
      this.modPaletteOpen = false;
      this.renderModExtractedChips();
    });
    applyPaletteBtn?.addEventListener('click', () => {
      if (this.modImageChoices.some((color) => color === null)) return;
      const [coat, silk, eyeColor, bootColor] = this.modImageChoices as string[];
      Object.assign(this.modStudioDraft, { coat, silk, eyeColor, bootColor });
      this.modPaletteOpen = false;
      sound.playCardFlip();
      this.renderModExtractedChips();
      this.syncModStudioControls();
      const statusEl = document.getElementById('mod-studio-status');
      if (statusEl) statusEl.textContent = 'Four image colors applied to preview. Save Horse to keep them.';
    });

    resetBtn?.addEventListener('click', () => {
      void this.handleModStudioReset().catch((error: unknown) => {
        const errorEl = document.getElementById('mod-studio-name-error');
        if (errorEl) {
          errorEl.textContent = error instanceof Error ? error.message : 'Could not reset horse setup';
          errorEl.classList.remove('hidden');
        }
      });
    });

    saveBtn?.addEventListener('click', () => {
      void this.handleModStudioSave().catch((error: unknown) => {
        const errorEl = document.getElementById('mod-studio-name-error');
        if (errorEl) {
          errorEl.textContent = error instanceof Error ? error.message : 'Could not save horse setup';
          errorEl.classList.remove('hidden');
        }
      });
    });
  }

  private openModStudio(slotId: number) {
    if (!IS_MOCK_MODE && this.todayData.isMod !== true) return;
    this.modStudioSlotId = slotId;
    this.modExtractedPalette = [];
    this.modPaletteOpen = false;
    this.loadModStudioSlot(slotId);
    const modal = document.getElementById('mod-studio-modal');
    modal?.classList.remove('hidden');
    this.startModPreviewLoop();
  }

  private closeModStudio() {
    if (this.modPreviewTimer !== null) {
      window.clearInterval(this.modPreviewTimer);
      this.modPreviewTimer = null;
    }
    // Restore active card colors in case user previewed unsaved draft colors
    setHorseColorOverrides(this.todayData.horses);
    document.getElementById('mod-studio-modal')?.classList.add('hidden');
  }

  private loadModStudioSlot(slotId: number) {
    this.modStudioSlotId = slotId;
    this.modPaletteOpen = false;
    const pending = this.todayData.pendingHorses?.find((h) => h.id === slotId);
    const horse = pending ?? this.todayData.horses.find((h) => h.id === slotId) ?? this.todayData.horses[0];
    const pal = resolveHorsePalette(horse.id);

    const extHorse = horse as RaceCard['horses'][number] & {
      eyeColor?: string;
      eyeStyle?: HorseEyeStyle;
      bootColor?: string;
    };

    this.modStudioDraft = {
      // The horse's own name, never a player's bought name for today (that's on the card only until tomorrow).
      name: this.modSlotName(horse.id),
      coat: (horse.coat || pal.coat).toUpperCase(),
      silk: (horse.silk || pal.silk).toUpperCase(),
      eyeColor: (extHorse.eyeColor || (pal.hasGlowingRedEyes ? '#FF2638' : pal.eye)).toUpperCase(),
      eyeStyle: extHorse.eyeStyle || pal.eyeStyle || (pal.hasGlowingRedEyes ? 'glowing' : 'classic'),
      bootColor: (extHorse.bootColor || pal.boot).toUpperCase(),
    };

    const nameInput = document.getElementById('mod-studio-name') as HTMLInputElement | null;
    if (nameInput) nameInput.value = this.modStudioDraft.name;
    document.getElementById('mod-studio-name-error')?.classList.add('hidden');

    this.renderModSlotBar();
    this.renderModSwatchGrids();
    this.renderModExtractedChips();
    this.syncModStudioControls();
  }

  /** A slot's own name in the Mod Studio: the saved (next-day) name, else today's card name before any player claim. */
  private modSlotName(id: number): string {
    return (
      this.todayData.pendingHorses?.find((h) => h.id === id)?.name ??
      this.baseHorseNames[id] ??
      this.todayData.horses.find((h) => h.id === id)?.name ??
      `Horse ${id}`
    );
  }

  private renderModSlotBar() {
    const bar = document.getElementById('mod-studio-slots');
    if (!bar) return;
    bar.innerHTML = '';
    for (const h of this.todayData.horses) {
      const pal = resolveHorsePalette(h.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mod-slot-btn ${h.id === this.modStudioSlotId ? 'active' : ''}`;
      btn.innerHTML = `<span class="mod-slot-dot" style="background:${pal.silk}"></span><span class="mod-slot-name">#${h.id} ${this.getShortHorseLabel(this.modSlotName(h.id))}</span>`;
      if (this.todayData.pendingHorses?.some((pending) => pending.id === h.id)) {
        const badge = document.createElement('span');
        badge.className = 'mod-slot-pending';
        badge.textContent = 'Next race';
        btn.title = 'Saved changes start from the next race day';
        btn.appendChild(badge);
      }
      btn.addEventListener('click', () => {
        sound.playCardFlip();
        this.loadModStudioSlot(h.id);
      });
      bar.appendChild(btn);
    }
  }

  private renderModSwatchGrids() {
    const coatGrid = document.getElementById('mod-studio-coat-swatches');
    const silkGrid = document.getElementById('mod-studio-silk-swatches');
    if (coatGrid) {
      coatGrid.innerHTML = '';
      for (const c of COATS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `mod-swatch ${this.modStudioDraft.coat.toUpperCase() === c.hex.toUpperCase() ? 'active' : ''}`;
        b.style.background = c.hex;
        b.title = c.label;
        b.setAttribute('aria-label', `Coat ${c.label}`);
        b.addEventListener('click', () => {
          sound.playSwitchClick();
          this.modStudioDraft.coat = c.hex.toUpperCase();
          this.syncModStudioControls();
        });
        coatGrid.appendChild(b);
      }
    }
    if (silkGrid) {
      silkGrid.innerHTML = '';
      for (const s of SILKS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `mod-swatch ${this.modStudioDraft.silk.toUpperCase() === s.hex.toUpperCase() ? 'active' : ''}`;
        b.style.background = s.hex;
        b.title = s.label;
        b.setAttribute('aria-label', `Rider ${s.label}`);
        b.addEventListener('click', () => {
          sound.playSwitchClick();
          this.modStudioDraft.silk = s.hex.toUpperCase();
          this.syncModStudioControls();
        });
        silkGrid.appendChild(b);
      }
    }
    const eyeStyleGrid = document.getElementById('mod-studio-eye-styles');
    if (eyeStyleGrid) {
      eyeStyleGrid.innerHTML = '';
      for (const st of EYE_STYLE_PRESETS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `mod-eyestyle-btn ${this.modStudioDraft.eyeStyle === st.id ? 'active' : ''}`;
        b.textContent = st.label;
        b.addEventListener('click', () => {
          sound.playSwitchClick();
          this.modStudioDraft.eyeStyle = st.id;
          this.syncModStudioControls();
        });
        eyeStyleGrid.appendChild(b);
      }
    }
    const eyeGrid = document.getElementById('mod-studio-eye-swatches');
    if (eyeGrid) {
      eyeGrid.innerHTML = '';
      for (const eCol of EYE_COLOR_PRESETS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `mod-swatch ${this.modStudioDraft.eyeColor.toUpperCase() === eCol.hex.toUpperCase() ? 'active' : ''}`;
        b.style.background = eCol.hex;
        b.title = eCol.label;
        b.setAttribute('aria-label', `Eye ${eCol.label}`);
        b.addEventListener('click', () => {
          sound.playSwitchClick();
          this.modStudioDraft.eyeColor = eCol.hex.toUpperCase();
          this.syncModStudioControls();
        });
        eyeGrid.appendChild(b);
      }
    }
    const bootGrid = document.getElementById('mod-studio-boot-swatches');
    if (bootGrid) {
      bootGrid.innerHTML = '';
      for (const bt of BOOT_COLOR_PRESETS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `mod-swatch ${this.modStudioDraft.bootColor.toUpperCase() === bt.hex.toUpperCase() ? 'active' : ''}`;
        b.style.background = bt.hex;
        b.title = bt.label;
        b.setAttribute('aria-label', `Boot ${bt.label}`);
        b.addEventListener('click', () => {
          sound.playSwitchClick();
          this.modStudioDraft.bootColor = bt.hex.toUpperCase();
          this.syncModStudioControls();
        });
        bootGrid.appendChild(b);
      }
    }
  }

  private renderModExtractedChips() {
    const row = document.getElementById('mod-studio-extracted-row');
    const chips = document.getElementById('mod-studio-extracted-chips');
    const slots = document.getElementById('mod-studio-palette-slots');
    const card = document.querySelector('.mod-studio-card');
    if (!row || !chips || !slots || !card) return;
    row.classList.toggle('hidden', !this.modPaletteOpen);
    card.classList.toggle('palette-picking', this.modPaletteOpen);
    if (!this.modPaletteOpen) {
      this.drawModPreviewFrame();
      return;
    }
    const horseLabel = document.getElementById('mod-studio-palette-horse');
    if (horseLabel) horseLabel.textContent = `#${this.modStudioSlotId} ${this.modStudioDraft.name}`;
    const labels = ['Coat', 'Silks', 'Eyes', 'Hooves'];
    slots.replaceChildren();
    labels.forEach((label, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `mod-palette-slot ${this.modImageTarget === index ? 'active' : ''}`;
      button.textContent = `${index + 1}. ${label}`;
      button.style.setProperty('--picked-color', this.modImageChoices[index] ?? 'transparent');
      button.setAttribute('aria-label', `${label}: ${this.modImageChoices[index] ?? 'choose a color'}`);
      button.addEventListener('click', () => {
        this.modImageTarget = index;
        this.renderModExtractedChips();
      });
      slots.appendChild(button);
    });
    chips.innerHTML = '';
    for (const hex of this.modExtractedPalette) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mod-extracted-chip ${this.modImageChoices[this.modImageTarget] === hex ? 'active' : ''}`;
      btn.style.background = hex;
      btn.title = hex;
      btn.setAttribute('aria-label', `Use ${hex} for ${labels[this.modImageTarget]}`);
      btn.addEventListener('click', () => {
        sound.playSwitchClick();
        this.modImageChoices[this.modImageTarget] = hex;
        const next = this.modImageChoices.findIndex((choice) => choice === null);
        if (next !== -1) this.modImageTarget = next;
        this.renderModExtractedChips();
      });
      chips.appendChild(btn);
    }
    const apply = document.getElementById('btn-mod-apply-palette') as HTMLButtonElement | null;
    if (apply) apply.disabled = this.modImageChoices.some((color) => color === null);
    this.drawModPreviewFrame();
  }

  private syncModStudioControls() {
    const coatHexEl = document.getElementById('mod-studio-coat-hex');
    const silkHexEl = document.getElementById('mod-studio-silk-hex');
    const eyeHexEl = document.getElementById('mod-studio-eye-hex');
    const bootHexEl = document.getElementById('mod-studio-boot-hex');
    const coatInput = document.getElementById('mod-studio-coat-custom') as HTMLInputElement | null;
    const silkInput = document.getElementById('mod-studio-silk-custom') as HTMLInputElement | null;
    const eyeInput = document.getElementById('mod-studio-eye-custom') as HTMLInputElement | null;
    const bootInput = document.getElementById('mod-studio-boot-custom') as HTMLInputElement | null;
    const tagEl = document.getElementById('mod-studio-preview-tag');

    if (coatHexEl) coatHexEl.textContent = this.modStudioDraft.coat;
    if (silkHexEl) silkHexEl.textContent = this.modStudioDraft.silk;
    if (eyeHexEl) eyeHexEl.textContent = this.modStudioDraft.eyeColor;
    if (bootHexEl) bootHexEl.textContent = this.modStudioDraft.bootColor;
    if (coatInput) coatInput.value = this.modStudioDraft.coat;
    if (silkInput) silkInput.value = this.modStudioDraft.silk;
    if (eyeInput) eyeInput.value = this.modStudioDraft.eyeColor;
    if (bootInput) bootInput.value = this.modStudioDraft.bootColor;
    if (tagEl) tagEl.textContent = 'LIVE';

    this.renderModSwatchGrids();
    this.drawModPreviewFrame();
  }

  private startModPreviewLoop() {
    if (this.modPreviewTimer !== null) window.clearInterval(this.modPreviewTimer);
    this.modPreviewTick = 0;
    this.drawModPreviewFrame();
    this.modPreviewTimer = window.setInterval(() => {
      this.modPreviewTick++;
      this.drawModPreviewFrame();
    }, 95);
  }

  private drawModPreviewFrame() {
    const canvasId = this.modPaletteOpen ? 'mod-studio-palette-preview' : 'mod-studio-preview';
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Unassigned image slots retain the current draft color in the live preview.
    const previewColors = this.modPaletteOpen
      ? {
          coat: this.modImageChoices[0] ?? this.modStudioDraft.coat,
          silk: this.modImageChoices[1] ?? this.modStudioDraft.silk,
          eyeColor: this.modImageChoices[2] ?? this.modStudioDraft.eyeColor,
          bootColor: this.modImageChoices[3] ?? this.modStudioDraft.bootColor,
        }
      : this.modStudioDraft;
    const previewHorses = this.todayData.horses.map((h) =>
      h.id === this.modStudioSlotId
        ? {
            ...h,
            coat: previewColors.coat,
            silk: previewColors.silk,
            eyeColor: previewColors.eyeColor,
            eyeStyle: this.modStudioDraft.eyeStyle,
            bootColor: previewColors.bootColor,
          }
        : h
    );
    setHorseColorOverrides(previewHorses);

    ctx.imageSmoothingEnabled = false;
    const w = canvas.width;
    const h = canvas.height;
    // Crisp sky + rail + scrolling turf backdrop
    ctx.fillStyle = '#C9E1EE';
    ctx.fillRect(0, 0, w, 28);
    ctx.fillStyle = '#2D5939';
    ctx.fillRect(0, 24, w, 6);
    ctx.fillStyle = '#FAF6EC';
    ctx.fillRect(0, 29, w, 3);
    ctx.fillStyle = '#B88C5A';
    ctx.fillRect(0, 32, w, h - 32);
    // Scrolling dirt dashes so the horse looks like it is flying down the track
    ctx.fillStyle = '#9D7243';
    const offset = (this.modPreviewTick * 8) % 28;
    for (let x = -offset; x < w + 28; x += 28) {
      ctx.fillRect(x, 48, 10, 2);
      ctx.fillRect(x + 14, 72, 12, 2);
    }

    drawHorseSprite(ctx, this.modStudioSlotId, 'gallop', this.modPreviewTick % 6, 20, 14, 3, {
      showShadow: true,
      showNumber: true,
      outfit: this.getHorseOutfit(this.modStudioSlotId),
    });
  }

  private async handleModStudioSave() {
    const otherNames = this.todayData.horses
      .filter((h) => h.id !== this.modStudioSlotId)
      .map((h) => this.todayData.pendingHorses?.find((pending) => pending.id === h.id)?.name ?? h.name);
    const cleaned = cleanName(this.modStudioDraft.name, otherNames);
    const errEl = document.getElementById('mod-studio-name-error');
    if ('error' in cleaned) {
      if (errEl) {
        errEl.textContent = cleaned.error;
        errEl.classList.remove('hidden');
      }
      return;
    }
    errEl?.classList.add('hidden');

    const res = await saveModHorseSetup({
      horseId: this.modStudioSlotId,
      name: cleaned.name,
      coat: this.modStudioDraft.coat,
      silk: this.modStudioDraft.silk,
      eyeColor: this.modStudioDraft.eyeColor,
      eyeStyle: this.modStudioDraft.eyeStyle,
      bootColor: this.modStudioDraft.bootColor,
    });
    if (!res.ok) throw new Error(res.message || 'Could not save horse setup');

    if (res.appliedImmediately) {
      const prevName = this.todayData.horses.find((h) => h.id === this.modStudioSlotId)?.name;
      this.todayData.horses = this.todayData.horses.map((h) =>
        h.id === this.modStudioSlotId
          ? {
              ...h,
              name: cleaned.name,
              coat: this.modStudioDraft.coat,
              silk: this.modStudioDraft.silk,
              eyeColor: this.modStudioDraft.eyeColor,
              eyeStyle: this.modStudioDraft.eyeStyle,
              bootColor: this.modStudioDraft.bootColor,
            }
          : h
      );
      if (prevName && prevName !== cleaned.name) {
        this.rewriteCachedResultHorseName(prevName, cleaned.name);
      }
      this.baseHorseNames[this.modStudioSlotId] = cleaned.name;
      setHorseColorOverrides(this.todayData.horses);
      this.trackRenderer = new RaceTrackRenderer(
        this.todayData.horses,
        this.todayData.conditions,
        this.todayData.day,
        this.activeVisualTrack
      );
      this.trackRenderer.setOutfits(extractOutfitsFromStable(this.stableState.horses));
      this.buildPortraitRail();
      this.renderSpotlightHero(false);
      if (IS_MOCK_MODE && !new URLSearchParams(window.location.search).get('fixture')) {
        await this.resimulateMockResultWithTip();
      }
    }

    if (res.pendingHorses) this.todayData.pendingHorses = res.pendingHorses;
    this.closeModStudio();
    sound.playTicketStamp();
    this.renderModSlotBar();
    this.showToast(res.message || `Saved #${this.modStudioSlotId} ${cleaned.name}!`);
  }

  private async handleModStudioReset() {
    const res = await saveModHorseSetup({ horseId: this.modStudioSlotId, reset: true });
    if (!res.ok) throw new Error(res.message || 'Could not reset horse setup');
    if (res.pendingHorses) this.todayData.pendingHorses = res.pendingHorses;
    if (res.appliedImmediately) {
      const prevName = this.todayData.horses.find((h) => h.id === this.modStudioSlotId)?.name;
      const pal = HORSE_PALETTES[this.modStudioSlotId] || HORSE_PALETTES[1];
      this.todayData.horses = this.todayData.horses.map((h) =>
        h.id === this.modStudioSlotId
          ? {
              ...h,
              name: pal.name,
              coat: pal.coat,
              silk: pal.silk,
              eyeColor: undefined,
              eyeStyle: undefined,
              bootColor: undefined,
            }
          : h
      );
      if (prevName && prevName !== pal.name) {
        this.rewriteCachedResultHorseName(prevName, pal.name);
      }
      this.baseHorseNames[this.modStudioSlotId] = pal.name;
      setHorseColorOverrides(this.todayData.horses);
      this.trackRenderer = new RaceTrackRenderer(
        this.todayData.horses,
        this.todayData.conditions,
        this.todayData.day,
        this.activeVisualTrack
      );
      this.trackRenderer.setOutfits(extractOutfitsFromStable(this.stableState.horses));
      this.buildPortraitRail();
      this.renderSpotlightHero(false);
      this.loadModStudioSlot(this.modStudioSlotId);
      if (IS_MOCK_MODE && !new URLSearchParams(window.location.search).get('fixture')) {
        await this.resimulateMockResultWithTip();
      }
    }
    sound.playSwitchClick();
    this.closeModStudio();
    this.showToast(res.message || `Reset slot #${this.modStudioSlotId} to default.`);
  }

  private async resimulateMockResultWithTip() {
    if (!IS_MOCK_MODE || !this.todayData) return;
    const baseCrowd: CrowdView = this.crowdData ?? {
      players: 1,
      share: [0.17, 0.17, 0.17, 0.17, 0.16, 0.16],
      carrots: [0, 0, 0, 0, 0, 0],
      bells: [0, 0, 0, 0, 0, 0],
    };
    const carrots = [...baseCrowd.carrots];
    const bells = [...baseCrowd.bells];
    if (this.lockedTip?.action) {
      const idx = this.getHorseIndex(this.lockedTip.action.horseId);
      if (idx >= 0) {
        if (this.lockedTip.action.kind === 'carrot') carrots[idx] = (carrots[idx] ?? 0) + 1;
        else if (this.lockedTip.action.kind === 'bell') bells[idx] = (bells[idx] ?? 0) + 1;
      }
    }
    this.resultData = await fetchResult(this.todayData.day, this.todayData, {
      ...baseCrowd,
      carrots,
      bells,
    });
  }

  private rewriteCachedResultHorseName(oldName: string, newName: string) {
    if (!this.resultData || !oldName || oldName === newName) return;
    const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'g');
    this.resultData = {
      ...this.resultData,
      events: this.resultData.events.map((ev) => ({ ...ev, text: ev.text.replace(re, newName) })),
      ...(this.resultData.why ? { why: this.resultData.why.map((line) => line.replace(re, newName)) } : {}),
      ...(this.resultData.whyMine ? { whyMine: this.resultData.whyMine.replace(re, newName) } : {}),
    };
  }

  /** Local dev helper only (compiled out in Reddit production builds): Clear Storage bar outside the game UI. */
  private mountLocalDevResetButton() {
    if (!IS_MOCK_MODE || document.getElementById('local-dev-clear-storage')) return;
    const bar = document.createElement('div');
    bar.id = 'local-dev-bar';
    Object.assign(bar.style, {
      display: 'flex',
      justifyContent: 'center',
      padding: '1px 6px 2px',
      flexShrink: '0',
    });
    const btn = document.createElement('button');
    btn.id = 'local-dev-clear-storage';
    btn.type = 'button';
    btn.textContent = 'DEV · Clear Storage';
    btn.title = 'Local dev only: clears localStorage & sessionStorage and reloads';
    Object.assign(btn.style, {
      padding: '2px 8px',
      borderRadius: '999px',
      border: '1px solid #D9A638',
      background: 'rgba(24, 19, 15, 0.92)',
      color: '#FAF6EC',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: '9px',
      fontWeight: '700',
      letterSpacing: '0.04em',
      cursor: 'pointer',
    });
    btn.addEventListener('click', () => {
      try {
        window.localStorage.clear();
        window.sessionStorage.clear();
      } catch {
        // Ignore storage errors
      }
      window.location.reload();
    });
    bar.appendChild(btn);
    document.body.appendChild(bar);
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
