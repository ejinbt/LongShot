import type { RaceCard, CrowdView, RaceResult, Leaderboard } from '../shared/types.js';
import { fetchToday, submitTip, fetchCrowd, fetchResult, fetchLeaderboard } from './api.js';
import { renderHorsePortraitToCanvas, HORSE_PALETTES } from './sprites/horses.js';
import { RaceTrackRenderer, CANVAS_W, CANVAS_H } from './sprites/track.js';
import {
  getSignatureRibbonCss,
  getHorseSilkStripCss,
  getTicketStubCss,
  getWinnerRosetteSvg,
} from './sprites/patterns.js';
import { ICONS } from './sprites/icons.js';

type GameStage = 'pick' | 'waiting' | 'finished';

const ONBOARD_KEY = 'daily_derby_onboarded_v2';

class DerbyGame {
  private todayData!: RaceCard;
  private crowdData!: CrowdView;
  private resultData!: RaceResult;
  private leaderboardData!: Leaderboard;

  private stage: GameStage = 'pick';
  private selectedHorseId: number | null = null;
  private actionKind: 'carrot' | 'bell' | null = null;
  private bellTargetId: number | null = null;
  private lockedTip: { horseId: number; action?: { kind: 'carrot' | 'bell'; horseId: number } } | null = null;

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
    this.applyGeometricPatterns();
    this.injectStaticIcons();
    this.setupPrimaryTabs();
    this.setupOnboarding();
    await this.loadData();
    this.setupCanvasRenderer();
    this.renderHeaderAndHud();
    this.renderHorseCards();
    this.renderStandings();
    this.setupDockAndActions();
    this.setupBroadcastControls();
    this.setupMockStageSwitcher();
    this.startCountdown();

    // Determine initial stage from RaceCard
    if (this.todayData.status === 'finished') {
      this.setStage('finished');
    } else if (this.todayData.myTip) {
      this.lockedTip = this.todayData.myTip;
      this.selectedHorseId = this.todayData.myTip.horseId;
      this.trackRenderer.setTipHorse(this.selectedHorseId);
      this.setStage('waiting');
    } else {
      this.setStage('pick');
    }
  }

  private applyGeometricPatterns() {
    const ribbon = document.getElementById('app-ribbon');
    if (ribbon) ribbon.style.backgroundImage = getSignatureRibbonCss();

    const stubEdge = document.getElementById('ticket-pattern-edge');
    if (stubEdge) stubEdge.style.backgroundImage = getTicketStubCss();
  }

  private injectStaticIcons() {
    const carrotSlot = document.getElementById('icon-carrot');
    const bellSlot = document.getElementById('icon-bell');
    if (carrotSlot) carrotSlot.innerHTML = ICONS.carrot;
    if (bellSlot) bellSlot.innerHTML = ICONS.bell;
  }

  private setupOnboarding() {
    const slip = document.getElementById('onboarding-slip');
    const closeBtn = document.getElementById('btn-close-onboarding');
    const openHelpBtn = document.getElementById('btn-open-help');

    if (window.localStorage.getItem(ONBOARD_KEY) !== '1') {
      slip?.classList.remove('hidden');
    }

    closeBtn?.addEventListener('click', () => {
      slip?.classList.add('hidden');
      window.localStorage.setItem(ONBOARD_KEY, '1');
    });

    openHelpBtn?.addEventListener('click', () => {
      slip?.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  private setupPrimaryTabs() {
    const tabs = document.querySelectorAll<HTMLButtonElement>('.tab-btn');
    const todayPanel = document.getElementById('tab-today')!;
    const standingsPanel = document.getElementById('tab-standings')!;

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');

        const which = tab.getAttribute('data-tab');
        if (which === 'standings') {
          todayPanel.classList.remove('active');
          standingsPanel.classList.add('active');
          this.updateDockVisibility(false);
        } else {
          standingsPanel.classList.remove('active');
          todayPanel.classList.add('active');
          this.updateDockVisibility(this.stage === 'pick');
        }
      });
    });
  }

  private updateDockVisibility(show: boolean) {
    const dock = document.getElementById('pick-dock');
    const shell = document.getElementById('app');
    dock?.classList.toggle('hidden', !show);
    shell?.classList.toggle('no-dock', !show);
  }

  private async loadData() {
    this.todayData = await fetchToday();
    this.crowdData = await fetchCrowd(this.todayData.day);
    this.resultData = await fetchResult(this.todayData.day, this.todayData, this.crowdData);
    this.leaderboardData = await fetchLeaderboard();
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
      if (this.isRacing || this.hasFinishedReplay) return;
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
    document.getElementById('countdown-pill')?.classList.remove('hidden');
    document.getElementById('btn-skip-race')?.classList.add('hidden');
    const watchBtn = document.getElementById('btn-watch-replay') as HTMLButtonElement | null;
    if (watchBtn) watchBtn.disabled = false;
  }

  private setStage(nextStage: GameStage) {
    this.stopActiveRace();
    this.stage = nextStage;
    this.hasFinishedReplay = false;

    const ticketStub = document.getElementById('ticket-stub')!;
    const resultsCard = document.getElementById('results-card')!;
    const paddockHeading = document.getElementById('paddock-heading')!;
    const paddockMeta = document.getElementById('paddock-meta')!;
    const watchBtn = document.getElementById('btn-watch-replay') as HTMLButtonElement;
    const hudDot = document.getElementById('hud-dot')!;
    const commBadge = document.getElementById('comm-badge')!;
    const commText = document.getElementById('commentary-text')!;

    if (nextStage === 'pick') {
      ticketStub.classList.add('hidden');
      resultsCard.classList.add('hidden');
      paddockHeading.textContent = "Today's Runners";
      paddockMeta.textContent = '6 horses · tap to tip';
      watchBtn.textContent = 'Preview Race';
      hudDot.className = 'status-dot open';
      commBadge.textContent = 'PADDOCK';
      commText.textContent = this.buildConditionSentence();
      this.trackRenderer.resetCamera();
      this.startIdleLoop();
    } else if (nextStage === 'waiting') {
      this.renderTicketStub();
      ticketStub.classList.remove('hidden');
      resultsCard.classList.add('hidden');
      paddockHeading.textContent = 'Crowd Picks Unlocked';
      paddockMeta.textContent = `${this.crowdData.players} tipsters`;
      watchBtn.textContent = "Watch Yesterday's Race";
      hudDot.className = 'status-dot locked';
      commBadge.textContent = 'WAITING';
      commText.textContent = "Today's race runs at 00:00 UTC. Watch yesterday's replay anytime.";
      this.trackRenderer.resetCamera();
      this.startIdleLoop();
    } else {
      ticketStub.classList.add('hidden');
      paddockHeading.textContent = 'Crowd Breakdown';
      paddockMeta.textContent = `${this.crowdData.players} tipsters`;
      watchBtn.textContent = 'Watch Official Race';
      hudDot.className = 'status-dot live';
      commBadge.textContent = 'OFFICIAL';
      commText.textContent = "Today's race is complete. Tap Watch Official Race to replay.";
      this.showFinalResults(false);
    }

    const isTodayTabActive = document.getElementById('tab-today')?.classList.contains('active');
    this.updateDockVisibility(Boolean(isTodayTabActive && nextStage === 'pick'));
    this.renderHorseCards();

    document.querySelectorAll<HTMLButtonElement>('.stage-chip').forEach((chip) => {
      chip.classList.toggle('active', chip.getAttribute('data-stage') === nextStage);
    });
  }

  private buildConditionSentence(): string {
    const { track, dist, crowd } = this.todayData.conditions;
    const trackWord = track === 'muddy' ? 'Muddy' : 'Dry';
    const crowdWord = crowd === 'loud' ? 'Loud crowd packing the stands.' : 'Quiet crowd in the stands.';
    return `${trackWord} ${dist} today. ${crowdWord}`;
  }

  private renderHeaderAndHud() {
    const dayStr = String(this.todayData.day).padStart(2, '0');
    document.getElementById('race-day')!.textContent = dayStr;
    const ticketDay = document.getElementById('ticket-day');
    if (ticketDay) ticketDay.textContent = dayStr;

    const { track, dist } = this.todayData.conditions;
    const hudTitle = document.getElementById('hud-title');
    if (hudTitle) {
      hudTitle.textContent = `DAY ${dayStr} · ${track.toUpperCase()} ${dist.toUpperCase()}`;
    }

    const btnTrack = document.getElementById('btn-toggle-track');
    const btnCrowd = document.getElementById('btn-toggle-crowd');
    if (btnTrack) btnTrack.textContent = track === 'muddy' ? 'Muddy' : 'Dry';
    if (btnCrowd) btnCrowd.textContent = this.todayData.conditions.crowd === 'loud' ? 'Loud' : 'Quiet';

    if (this.leaderboardData.me) {
      document.getElementById('user-points')!.textContent = `${this.leaderboardData.me.points} pts`;
      const rankMeta = document.getElementById('my-rank-meta');
      if (rankMeta) rankMeta.textContent = `Your rank: #${this.leaderboardData.me.rank}`;
    }
  }

  private startCountdown() {
    const el = document.getElementById('countdown-pill');
    if (!el) return;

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
      el.textContent = `${pad(hrs)}:${pad(mins)}:${pad(secs)} UTC`;
    };

    update();
    if (this.countdownTimer) window.clearInterval(this.countdownTimer);
    this.countdownTimer = window.setInterval(update, 1000);
  }

  private renderTicketStub() {
    const pickEl = document.getElementById('ticket-pick')!;
    const payoffEl = document.getElementById('ticket-payoff')!;

    const tip = this.lockedTip ?? { horseId: this.selectedHorseId ?? 2 };
    const horse = this.todayData.horses.find((h) => h.id === tip.horseId) || this.todayData.horses[0];
    const idx = this.todayData.horses.findIndex((h) => h.id === horse.id);
    const share = this.crowdData.share[idx] ?? 0.2;
    const payoff = Math.round(10 + 100 * (1 - share));

    let actionText = '';
    if (tip.action?.kind === 'carrot') {
      actionText = ' + Carrot';
    } else if (tip.action?.kind === 'bell') {
      const rival = this.todayData.horses.find((h) => h.id === tip.action?.horseId);
      actionText = rival ? ` + Bell on #${rival.id} ${rival.name}` : '';
    }

    pickEl.textContent = `You backed #${horse.id} ${horse.name}${actionText}.`;
    payoffEl.textContent = `If wins: +${payoff} pts`;
  }

  private renderHorseCards() {
    const grid = document.getElementById('horses-grid')!;
    grid.innerHTML = '';

    const isMuddy = this.todayData.conditions.track === 'muddy';
    const isLoud = this.todayData.conditions.crowd === 'loud';
    const showCrowd = this.stage !== 'pick';
    const activePickId = this.lockedTip?.horseId ?? this.selectedHorseId;

    this.todayData.horses.forEach((horse, idx) => {
      const isSelected = activePickId === horse.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `horse-card ${isSelected ? 'selected' : ''} ${showCrowd ? 'locked-mode' : ''}`;
      card.setAttribute('data-horse-id', String(horse.id));

      const mudClass =
        isMuddy && horse.mud === 'loves'
          ? 'good'
          : isMuddy && horse.mud === 'hates'
          ? 'warn'
          : '';
      const nervesClass = isLoud && horse.nerves === 'nervous' ? 'warn' : '';

      const share = this.crowdData.share[idx] || 0;
      const sharePct = Math.round(share * 100);
      const payoff = Math.round(10 + 100 * (1 - share));
      const pal = HORSE_PALETTES[horse.id];

      const crowdHtml = showCrowd
        ? `
          <div class="inline-crowd">
            <div class="inline-crowd-top">
              <span class="inline-crowd-pct">${sharePct}% of crowd</span>
              <span class="inline-crowd-payoff">+${payoff} pts if wins</span>
            </div>
            <div class="crowd-bar-track">
              <div class="crowd-bar-fill" style="width:${sharePct}%; background:${pal.silk};"></div>
            </div>
            <div class="crowd-meta">
              <span class="meta-chip">${ICONS.carrot} ${this.crowdData.carrots[idx]}</span>
              <span class="meta-chip">${ICONS.bell} ${this.crowdData.bells[idx]}</span>
            </div>
          </div>
        `
        : '';

      card.innerHTML = `
        <div class="horse-silk-strip" style="background-image: ${getHorseSilkStripCss(horse.id)}"></div>
        <div class="horse-card-inner">
          <div class="horse-main-row">
            <canvas class="horse-portrait" aria-label="${horse.name} portrait"></canvas>
            <div class="horse-body">
              <div class="horse-top-row">
                <div class="horse-name-wrap">
                  <span class="lane-tag">#${horse.id}</span>
                  <span class="horse-name">${horse.name}</span>
                </div>
                ${
                  isSelected
                    ? '<span class="tip-stamp">YOUR TIP</span>'
                    : `<div class="form-strip" aria-label="Recent finishes">
                        ${horse.form
                          .map((pos) => `<span class="form-pill ${pos === 1 ? 'win' : ''}">${pos}</span>`)
                          .join('')}
                       </div>`
                }
              </div>
              <div class="horse-traits">
                <div class="trait-cell">
                  <span>Speed</span>
                  <span class="pips" aria-label="${horse.speed} of 5">${this.renderPips(horse.speed)}</span>
                </div>
                <div class="trait-cell">
                  <span>Stamina</span>
                  <span class="pips" aria-label="${horse.stamina} of 5">${this.renderPips(horse.stamina)}</span>
                </div>
                <div class="trait-cell">
                  <span>Mud</span>
                  <span class="trait-val ${mudClass}">${horse.mud}</span>
                </div>
                <div class="trait-cell">
                  <span>Nerves</span>
                  <span class="trait-val ${nervesClass}">${horse.nerves}</span>
                </div>
              </div>
            </div>
          </div>
          ${crowdHtml}
        </div>
      `;

      const portraitCanvas = card.querySelector('.horse-portrait') as HTMLCanvasElement;
      renderHorsePortraitToCanvas(portraitCanvas, horse.id, 2);

      if (!showCrowd) {
        card.addEventListener('click', () => this.selectHorse(horse.id));
      }
      grid.appendChild(card);
    });
  }

  private renderPips(value: number): string {
    let html = '';
    for (let i = 1; i <= 5; i++) {
      html += `<span class="pip ${i <= value ? 'filled' : ''}"></span>`;
    }
    return html;
  }

  private selectHorse(id: number) {
    if (this.stage !== 'pick') return;
    this.selectedHorseId = id;
    this.trackRenderer.setTipHorse(id);

    // Immediately redraw starting gate so the bobbing gold pointer snaps to the selected horse!
    if (!this.isRacing && !this.hasFinishedReplay) {
      this.trackRenderer.render(this.canvasCtx, [0, 0, 0, 0, 0, 0], this.idleTick, {
        isRacing: false,
        finished: false,
      });
    }

    if (this.bellTargetId === id) {
      const other = this.todayData.horses.find((h) => h.id !== id);
      this.bellTargetId = other ? other.id : null;
    }

    this.renderHorseCards();
    this.refreshDockUI();
  }

  private refreshDockUI() {
    const dockEmpty = document.getElementById('dock-empty')!;
    const dockActive = document.getElementById('dock-active')!;
    const carrotBtn = document.getElementById('btn-carrot')!;
    const bellBtn = document.getElementById('btn-bell')!;
    const carrotLabel = document.getElementById('label-carrot')!;
    const bellLabel = document.getElementById('label-bell')!;
    const bellRow = document.getElementById('bell-target-row')!;
    const bellChips = document.getElementById('bell-target-chips')!;
    const lockBtn = document.getElementById('btn-lock-in') as HTMLButtonElement;

    if (!this.selectedHorseId) {
      dockEmpty.classList.remove('hidden');
      dockActive.classList.add('hidden');
      return;
    }

    dockEmpty.classList.add('hidden');
    dockActive.classList.remove('hidden');

    const chosen = this.todayData.horses.find((h) => h.id === this.selectedHorseId)!;
    carrotBtn.classList.toggle('active', this.actionKind === 'carrot');
    bellBtn.classList.toggle('active', this.actionKind === 'bell');

    carrotLabel.textContent = `Carrot (${chosen.name.split(' ')[0]})`;

    if (this.actionKind === 'bell') {
      if (!this.bellTargetId || this.bellTargetId === chosen.id) {
        const defaultRival = this.todayData.horses.find((h) => h.id !== chosen.id);
        this.bellTargetId = defaultRival ? defaultRival.id : null;
      }
      bellRow.classList.remove('hidden');
      bellChips.innerHTML = '';

      this.todayData.horses
        .filter((h) => h.id !== chosen.id)
        .forEach((rival) => {
          const pal = HORSE_PALETTES[rival.id];
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `rival-chip ${this.bellTargetId === rival.id ? 'active' : ''}`;
          chip.innerHTML = `<span class="silk-swatch" style="background:${pal.silk}"></span>#${rival.id} ${rival.name.split(' ')[0]}`;
          chip.addEventListener('click', () => {
            this.bellTargetId = rival.id;
            this.refreshDockUI();
          });
          bellChips.appendChild(chip);
        });

      const targetHorse = this.todayData.horses.find((h) => h.id === this.bellTargetId);
      bellLabel.textContent = targetHorse ? `Bell (#${targetHorse.id})` : 'Bell (Rival)';
      lockBtn.textContent = targetHorse
        ? `Lock in ${chosen.name} + Bell on #${targetHorse.id}`
        : `Lock in ${chosen.name}`;
    } else {
      bellRow.classList.add('hidden');
      bellLabel.textContent = 'Bell (Rival)';
      lockBtn.textContent =
        this.actionKind === 'carrot'
          ? `Lock in ${chosen.name} + Carrot`
          : `Lock in ${chosen.name}`;
    }
  }

  private setupDockAndActions() {
    document.getElementById('btn-carrot')?.addEventListener('click', () => {
      this.actionKind = this.actionKind === 'carrot' ? null : 'carrot';
      this.refreshDockUI();
    });

    document.getElementById('btn-bell')?.addEventListener('click', () => {
      this.actionKind = this.actionKind === 'bell' ? null : 'bell';
      this.refreshDockUI();
    });

    document.getElementById('btn-lock-in')?.addEventListener('click', async () => {
      if (!this.selectedHorseId) return;

      const tipPayload: { horseId: number; action?: { kind: 'carrot' | 'bell'; horseId: number } } = {
        horseId: this.selectedHorseId,
      };
      if (this.actionKind === 'carrot') {
        tipPayload.action = { kind: 'carrot', horseId: this.selectedHorseId };
      } else if (this.actionKind === 'bell' && this.bellTargetId) {
        tipPayload.action = { kind: 'bell', horseId: this.bellTargetId };
      }

      await submitTip(tipPayload);
      this.lockedTip = tipPayload;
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

  private setupBroadcastControls() {
    const btnTrack = document.getElementById('btn-toggle-track') as HTMLButtonElement | null;
    const btnCrowd = document.getElementById('btn-toggle-crowd') as HTMLButtonElement | null;
    const btnWatch = document.getElementById('btn-watch-replay') as HTMLButtonElement;
    const btnSkip = document.getElementById('btn-skip-race') as HTMLButtonElement;

    const rebuildWeather = async () => {
      this.stopActiveRace();
      this.hasFinishedReplay = false;
      this.trackRenderer = new RaceTrackRenderer(
        this.todayData.horses,
        this.todayData.conditions,
        this.todayData.day
      );
      const tippedId = this.lockedTip?.horseId ?? this.selectedHorseId;
      if (tippedId) this.trackRenderer.setTipHorse(tippedId);
      this.resultData = await fetchResult(this.todayData.day, this.todayData, this.crowdData);
      this.renderHeaderAndHud();
      this.renderHorseCards();
      if (this.stage === 'pick') {
        document.getElementById('commentary-text')!.textContent = this.buildConditionSentence();
      }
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

    btnWatch.addEventListener('click', () => {
      this.startRaceReplay();
    });

    btnSkip.addEventListener('click', () => {
      this.showFinalResults(true);
    });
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
    const btnSkip = document.getElementById('btn-skip-race') as HTMLButtonElement;
    const commBadge = document.getElementById('comm-badge')!;
    const commText = document.getElementById('commentary-text')!;
    const hudDot = document.getElementById('hud-dot')!;
    const orderStrip = document.getElementById('live-order-strip')!;
    const countdown = document.getElementById('countdown-pill')!;

    btnWatch.disabled = true;
    btnSkip.classList.remove('hidden');
    hudDot.className = 'status-dot live';
    commBadge.textContent = 'LIVE CALL';
    commText.textContent = "The gates burst open and they're off!";
    countdown.classList.add('hidden');
    orderStrip.classList.remove('hidden');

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

      // Update live running order chips every 6 ticks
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
      if (call) {
        commText.textContent = call;
      }

      frameIdx++;
    }, 33);
  }

  private showFinalResults(animateFinishFrame: boolean) {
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

    const commBadge = document.getElementById('comm-badge')!;
    const commText = document.getElementById('commentary-text')!;
    const btnWatch = document.getElementById('btn-watch-replay') as HTMLButtonElement;
    const resultsCard = document.getElementById('results-card')!;
    const winnerPortrait = document.getElementById('winner-portrait') as HTMLCanvasElement;
    const winnerRosette = document.getElementById('winner-rosette')!;
    const winnerHeadline = document.getElementById('result-winner-headline')!;
    const marginEl = document.getElementById('result-margin')!;
    const yourScoreEl = document.getElementById('result-your-score')!;
    const resultsOrder = document.getElementById('results-order')!;
    const resultEyebrow = document.getElementById('result-eyebrow')!;

    commBadge.textContent = 'FINISH';
    commText.textContent = `${winner.name} wins ${this.resultData.margin}!`;
    btnWatch.textContent = 'Watch Again';

    resultEyebrow.textContent =
      this.stage === 'finished' ? 'OFFICIAL WINNER' : 'REPLAY RESULT';
    winnerHeadline.textContent = `${winner.name} wins`;
    marginEl.textContent = `Won ${this.resultData.margin}`;
    renderHorsePortraitToCanvas(winnerPortrait, winner.id, 2);
    winnerRosette.innerHTML = getWinnerRosetteSvg(winnerPal.silk, winnerPal.silkAccent);

    const tippedId = this.lockedTip?.horseId ?? this.selectedHorseId;
    if (tippedId) {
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
    } else {
      yourScoreEl.classList.add('hidden');
    }

    resultsOrder.innerHTML = this.resultData.order
      .map((id, placeIdx) => {
        const h = this.todayData.horses.find((item) => item.id === id);
        const pal = HORSE_PALETTES[id];
        const hIdx = this.todayData.horses.findIndex((item) => item.id === id);
        const share = this.crowdData.share[hIdx] ?? 0.2;
        const pts =
          placeIdx === 0
            ? `+${Math.round(10 + 100 * (1 - share))} pts`
            : placeIdx === 1
            ? '+20 pts'
            : placeIdx === 2
            ? '+10 pts'
            : '0 pts';
        return `
          <div class="order-row">
            <span class="order-horse">
              <span class="silk-swatch" style="background:${pal.silk}"></span>
              <b>${placeIdx + 1}.</b> #${id} ${h?.name}
            </span>
            <span class="order-pts">${pts}</span>
          </div>
        `;
      })
      .join('');

    if (animateFinishFrame || this.stage === 'finished') {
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
        <td class="num-col" style="text-align:left !important;">${idx + 1}</td>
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
            <span class="silk-swatch" style="background:${pal ? pal.silk : horse.silk}"></span>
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
        const target = chip.getAttribute('data-stage') as GameStage | null;
        if (!target) return;
        document.querySelector<HTMLButtonElement>('[data-tab="today"]')?.click();
        this.setStage(target);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }
}

const game = new DerbyGame();
game.init();
