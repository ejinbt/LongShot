import type { RaceCard, CrowdView, RaceResult, Leaderboard } from '../shared/types.js';
import { fetchToday, submitTip, fetchCrowd, fetchResult, fetchLeaderboard } from './api.js';
import { renderHorsePortraitToCanvas, HORSE_PALETTES } from './sprites/horses.js';
import { RaceTrackRenderer, CANVAS_W, CANVAS_H } from './sprites/track.js';
import { ICONS } from './sprites/icons.js';

class DerbyGame {
  private todayData!: RaceCard;
  private crowdData!: CrowdView;
  private resultData!: RaceResult;
  private leaderboardData!: Leaderboard;

  private selectedHorseId: number | null = null;
  private selectedAction: 'carrot' | 'bell' | null = null;
  private lockedIn = false;

  private trackRenderer!: RaceTrackRenderer;
  private raceTimer: number | null = null;
  private idleTimer: number | null = null;
  private idleTick = 0;
  private isRacing = false;
  private hasFinished = false;
  private stumbleUntil: Record<number, number> = {};

  async init() {
    this.setupTabNavigation();
    this.injectStaticIcons();
    await this.loadData();
    this.renderRaceCard();
    this.renderCrowd();
    this.renderLeaderboard();
    this.setupReplayCanvas();
    this.setupEventListeners();
  }

  private injectStaticIcons() {
    const carrotSlot = document.getElementById('icon-carrot');
    const bellSlot = document.getElementById('icon-bell');
    if (carrotSlot) carrotSlot.innerHTML = ICONS.carrot;
    if (bellSlot) bellSlot.innerHTML = ICONS.bell;
  }

  private setupTabNavigation() {
    const tabs = document.querySelectorAll<HTMLButtonElement>('.tab-btn');
    const panels = document.querySelectorAll<HTMLElement>('.view-panel');

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach((t) => t.classList.remove('active'));
        panels.forEach((p) => p.classList.remove('active'));

        tab.classList.add('active');
        const targetView = tab.getAttribute('data-view');
        if (targetView) {
          document.getElementById(targetView)?.classList.add('active');
        }
      });
    });
  }

  private async loadData() {
    this.todayData = await fetchToday();
    this.crowdData = await fetchCrowd(this.todayData.day);
    this.resultData = await fetchResult(this.todayData.day, this.todayData, this.crowdData);
    this.leaderboardData = await fetchLeaderboard();
  }

  private renderRaceCard() {
    const grid = document.getElementById('horses-grid')!;
    grid.innerHTML = '';

    document.getElementById('race-day')!.textContent = String(this.todayData.day);

    const trackEl = document.getElementById('cond-track')!;
    const trackIcon = this.todayData.conditions.track === 'muddy' ? ICONS.muddy : ICONS.dry;
    const trackText = this.todayData.conditions.track === 'muddy' ? 'TRACK: MUDDY' : 'TRACK: DRY';
    trackEl.innerHTML = `${trackIcon}<span>${trackText}</span>`;

    document.getElementById('cond-dist')!.textContent = `DISTANCE: ${this.todayData.conditions.dist.toUpperCase()}`;

    const crowdEl = document.getElementById('cond-crowd')!;
    const crowdIcon = this.todayData.conditions.crowd === 'loud' ? ICONS.crowdLoud : ICONS.crowdQuiet;
    const crowdText = this.todayData.conditions.crowd === 'loud' ? 'CROWD: LOUD' : 'CROWD: QUIET';
    crowdEl.innerHTML = `${crowdIcon}<span>${crowdText}</span>`;

    this.todayData.horses.forEach((horse) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'horse-card';
      card.setAttribute('data-horse-id', String(horse.id));

      const speedPips = this.renderPips(horse.speed);
      const staminaPips = this.renderPips(horse.stamina);

      card.innerHTML = `
        <div class="horse-card-top">
          <canvas class="horse-portrait" aria-label="${horse.name} portrait"></canvas>
          <div class="horse-identity">
            <div class="horse-card-header">
              <span class="lane-tag">#${horse.id}</span>
              <span class="horse-name">${horse.name}</span>
            </div>
            <div class="form-badges">
              <span class="form-label">FORM:</span>
              ${horse.form.map((pos) => `<span class="form-pill">${pos}</span>`).join('')}
            </div>
          </div>
        </div>
        <div class="horse-stats">
          <div class="stat-row">
            <span class="stat-label">${ICONS.speed} Speed</span>
            <span class="pips" aria-label="${horse.speed} of 5">${speedPips}</span>
          </div>
          <div class="stat-row">
            <span class="stat-label">${ICONS.stamina} Stamina</span>
            <span class="pips" aria-label="${horse.stamina} of 5">${staminaPips}</span>
          </div>
          <div class="stat-row">
            <span class="stat-label">Mud</span>
            <span class="trait-val">${horse.mud}</span>
          </div>
          <div class="stat-row">
            <span class="stat-label">Nerves</span>
            <span class="trait-val">${horse.nerves}</span>
          </div>
        </div>
      `;

      const portraitCanvas = card.querySelector('.horse-portrait') as HTMLCanvasElement;
      renderHorsePortraitToCanvas(portraitCanvas, horse.id, 2);

      card.addEventListener('click', () => this.selectHorse(horse.id));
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
    if (this.lockedIn) return;
    this.selectedHorseId = id;
    this.trackRenderer?.setTipHorse(id);

    const cards = document.querySelectorAll('.horse-card');
    cards.forEach((c) => {
      if (c.getAttribute('data-horse-id') === String(id)) {
        c.classList.add('selected');
      } else {
        c.classList.remove('selected');
      }
    });

    const chosen = this.todayData.horses.find((h) => h.id === id);
    const lockBtn = document.getElementById('btn-lock-in') as HTMLButtonElement;
    lockBtn.disabled = false;
    lockBtn.textContent = `LOCK IN TIP: ${chosen?.name.toUpperCase()}`;
  }

  private setupEventListeners() {
    const carrotBtn = document.getElementById('btn-carrot')!;
    const bellBtn = document.getElementById('btn-bell')!;

    carrotBtn.addEventListener('click', () => {
      if (this.lockedIn) return;
      if (this.selectedAction === 'carrot') {
        this.selectedAction = null;
        carrotBtn.classList.remove('active');
      } else {
        this.selectedAction = 'carrot';
        carrotBtn.classList.add('active');
        bellBtn.classList.remove('active');
      }
    });

    bellBtn.addEventListener('click', () => {
      if (this.lockedIn) return;
      if (this.selectedAction === 'bell') {
        this.selectedAction = null;
        bellBtn.classList.remove('active');
      } else {
        this.selectedAction = 'bell';
        bellBtn.classList.add('active');
        carrotBtn.classList.remove('active');
      }
    });

    const lockBtn = document.getElementById('btn-lock-in') as HTMLButtonElement;
    lockBtn.addEventListener('click', async () => {
      if (!this.selectedHorseId || this.lockedIn) return;
      const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
      if (!horse) return;

      await submitTip({
        horseId: this.selectedHorseId,
        action: this.selectedAction
          ? { kind: this.selectedAction, horseId: this.selectedHorseId }
          : undefined,
      });

      this.lockedIn = true;
      lockBtn.disabled = true;
      lockBtn.textContent = `TIP LOCKED: ${horse.name.toUpperCase()}`;

      document.querySelector<HTMLButtonElement>('[data-view="crowd-view"]')?.click();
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

  private renderCrowd() {
    const list = document.getElementById('crowd-list')!;
    list.innerHTML = '';
    document.getElementById('crowd-total-players')!.textContent = String(this.crowdData.players);

    this.todayData.horses.forEach((horse, idx) => {
      const share = this.crowdData.share[idx] || 0;
      const sharePct = Math.round(share * 100);
      const pointsPayoff = Math.round(10 + 100 * (1 - share));
      const pal = HORSE_PALETTES[horse.id];

      const item = document.createElement('div');
      item.className = 'crowd-item';
      item.innerHTML = `
        <div class="crowd-item-top">
          <div class="crowd-horse-label">
            <span class="silk-swatch" style="background:${pal ? pal.silk : horse.silk}"></span>
            <b>#${horse.id} ${horse.name}</b>
          </div>
          <span class="crowd-payoff">${sharePct}% picked (+${pointsPayoff} pts if wins)</span>
        </div>
        <div class="crowd-bar-container">
          <div class="crowd-bar-fill" style="width: ${sharePct}%; background: ${pal ? pal.silk : horse.silk};"></div>
        </div>
        <div class="crowd-actions-meta">
          <span class="meta-chip">${ICONS.carrot} ${this.crowdData.carrots[idx]} carrots</span>
          <span class="meta-chip">${ICONS.bell} ${this.crowdData.bells[idx]} bells</span>
        </div>
      `;
      list.appendChild(item);
    });
  }

  private renderLeaderboard() {
    const tbody = document.querySelector('#leaderboard-table tbody')!;
    tbody.innerHTML = '';

    this.leaderboardData.season.forEach((entry, idx) => {
      const row = document.createElement('tr');
      row.innerHTML = `
        <td><b>${idx + 1}</b></td>
        <td>u/${entry.user}</td>
        <td>${entry.winners}</td>
        <td><b>${entry.points}</b></td>
      `;
      tbody.appendChild(row);
    });
  }

  private setupReplayCanvas() {
    const canvas = document.getElementById('raceCanvas') as HTMLCanvasElement;
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const btnStart = document.getElementById('btn-start-race') as HTMLButtonElement;
    const btnSkip = document.getElementById('btn-skip-race') as HTMLButtonElement;
    const btnTrack = document.getElementById('btn-toggle-track') as HTMLButtonElement | null;
    const btnCrowd = document.getElementById('btn-toggle-crowd') as HTMLButtonElement | null;
    const commText = document.getElementById('commentary-text')!;
    const statusText = document.getElementById('replay-status')!;
    const resultsSummary = document.getElementById('results-summary')!;
    const resultsOrder = document.getElementById('results-order')!;
    const marginEl = document.getElementById('result-margin')!;

    const rebuildRenderer = async () => {
      this.trackRenderer = new RaceTrackRenderer(
        this.todayData.horses,
        this.todayData.conditions,
        this.todayData.day
      );
      if (this.selectedHorseId) {
        this.trackRenderer.setTipHorse(this.selectedHorseId);
      }
      this.resultData = await fetchResult(this.todayData.day, this.todayData, this.crowdData);
      if (btnTrack) {
        btnTrack.textContent = this.todayData.conditions.track === 'muddy' ? 'MUDDY' : 'DRY';
      }
      if (btnCrowd) {
        btnCrowd.textContent = this.todayData.conditions.crowd === 'loud' ? 'LOUD CROWD' : 'QUIET CROWD';
      }
    };

    this.trackRenderer = new RaceTrackRenderer(
      this.todayData.horses,
      this.todayData.conditions,
      this.todayData.day
    );

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const startIdleLoop = () => {
      if (this.idleTimer) window.clearInterval(this.idleTimer);
      this.trackRenderer.render(ctx, [0, 0, 0, 0, 0, 0], this.idleTick, {
        isRacing: false,
        finished: false,
      });
      if (reducedMotion) return;

      this.idleTimer = window.setInterval(() => {
        if (this.isRacing || this.hasFinished) return;
        this.idleTick++;
        this.trackRenderer.render(ctx, [0, 0, 0, 0, 0, 0], this.idleTick, {
          isRacing: false,
          finished: false,
        });
      }, 66);
    };

    const showFinalResults = () => {
      this.isRacing = false;
      this.hasFinished = true;
      if (this.raceTimer) {
        window.clearInterval(this.raceTimer);
        this.raceTimer = null;
      }

      const finalPositions =
        this.resultData.frames[this.resultData.frames.length - 1] || [1000, 1000, 1000, 1000, 1000, 1000];
      const winnerId = this.resultData.order[0];

      this.trackRenderer.render(ctx, finalPositions, this.resultData.frames.length, {
        isRacing: false,
        finished: true,
        winnerId,
      });

      const winner = this.todayData.horses.find((h) => h.id === winnerId);
      statusText.textContent = `OFFICIAL: ${winner?.name.toUpperCase()} WINS`;
      commText.textContent = `${winner?.name} wins ${this.resultData.margin}!`;
      marginEl.textContent = `Won ${this.resultData.margin}`;

      btnStart.disabled = false;
      btnStart.textContent = 'WATCH AGAIN';
      btnSkip.classList.add('hidden');

      resultsSummary.classList.remove('hidden');
      resultsOrder.innerHTML = this.resultData.order
        .map((id, placeIdx) => {
          const h = this.todayData.horses.find((item) => item.id === id);
          const pal = HORSE_PALETTES[id];
          const placeNum = placeIdx + 1;
          const pts = placeIdx === 0 ? '+78 pts' : placeIdx === 1 ? '+20 pts' : placeIdx === 2 ? '+10 pts' : '0 pts';
          return `
            <div class="order-row">
              <span class="order-horse">
                <span class="silk-swatch" style="background:${pal.silk}"></span>
                <b>${placeNum}.</b> #${id} ${h?.name}
              </span>
              <span class="order-pts">${pts}</span>
            </div>
          `;
        })
        .join('');
    };

    // Preview toggles for inspecting Dry/Muddy & Quiet/Loud track art immediately
    btnTrack?.addEventListener('click', async () => {
      if (this.isRacing) return;
      this.todayData.conditions.track = this.todayData.conditions.track === 'muddy' ? 'dry' : 'muddy';
      this.hasFinished = false;
      resultsSummary.classList.add('hidden');
      await rebuildRenderer();
      this.renderRaceCard();
      startIdleLoop();
    });

    btnCrowd?.addEventListener('click', async () => {
      if (this.isRacing) return;
      this.todayData.conditions.crowd = this.todayData.conditions.crowd === 'loud' ? 'quiet' : 'loud';
      this.hasFinished = false;
      resultsSummary.classList.add('hidden');
      await rebuildRenderer();
      this.renderRaceCard();
      startIdleLoop();
    });

    startIdleLoop();

    btnStart.addEventListener('click', () => {
      if (this.isRacing) return;

      if (reducedMotion) {
        showFinalResults();
        return;
      }

      this.isRacing = true;
      this.hasFinished = false;
      this.stumbleUntil = {};
      this.trackRenderer.resetCamera();
      resultsSummary.classList.add('hidden');
      btnStart.disabled = true;
      btnSkip.classList.remove('hidden');
      statusText.textContent = 'RACE IN PROGRESS';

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
          showFinalResults();
          return;
        }

        const currentPositions = frames[frameIdx];
        const anyFinished = currentPositions.some((p) => p >= 1000);
        this.trackRenderer.render(ctx, currentPositions, frameIdx, {
          isRacing: true,
          finished: anyFinished,
          stumbleUntil: this.stumbleUntil,
          winnerId: anyFinished ? winnerId : undefined,
        });

        const call = eventsByTick.get(frameIdx);
        if (call) {
          commText.textContent = call;
        }

        frameIdx++;
      }, 33);
    });

    btnSkip.addEventListener('click', () => {
      showFinalResults();
    });
  }
}

const game = new DerbyGame();
game.init();
