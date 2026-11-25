import type { RaceCard, CrowdView, RaceResult, Leaderboard, Horse } from '../shared/types.js';
import { fetchToday, submitTip, fetchCrowd, fetchResult, fetchLeaderboard } from './api.js';
import { drawHorseSprite, renderHorsePortraitToCanvas, HORSE_PALETTES } from './sprites/horses.js';
import { ICONS } from './sprites/icons.js';

class DerbyGame {
  private todayData!: RaceCard;
  private crowdData!: CrowdView;
  private resultData!: RaceResult;
  private leaderboardData!: Leaderboard;

  private selectedHorseId: number | null = null;
  private selectedAction: 'carrot' | 'bell' | null = null;
  private lockedIn = false;

  private raceTimer: number | null = null;
  private isRacing = false;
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

      const item = document.createElement('div');
      item.className = 'crowd-item';
      item.innerHTML = `
        <div class="crowd-item-top">
          <div class="crowd-horse-label">
            <span class="silk-swatch" style="background:${horse.silk}"></span>
            <b>#${horse.id} ${horse.name}</b>
          </div>
          <span class="crowd-payoff">${sharePct}% picked (+${pointsPayoff} pts if wins)</span>
        </div>
        <div class="crowd-bar-container">
          <div class="crowd-bar-fill" style="width: ${sharePct}%; background: ${horse.silk};"></div>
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
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const btnStart = document.getElementById('btn-start-race') as HTMLButtonElement;
    const btnSkip = document.getElementById('btn-skip-race') as HTMLButtonElement;
    const commText = document.getElementById('commentary-text')!;
    const statusText = document.getElementById('replay-status')!;
    const resultsSummary = document.getElementById('results-summary')!;
    const resultsOrder = document.getElementById('results-order')!;
    const marginEl = document.getElementById('result-margin')!;

    const isMuddy = this.todayData.conditions.track === 'muddy';
    const isLoud = this.todayData.conditions.crowd === 'loud';

    // Pre-generate deterministic mud puddles / turf speckles
    const puddles: { x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < 24; i++) {
      const px = ((i * 173 + 47) % 780) + 80;
      const lane = (i * 5) % 6;
      const py = 70 + lane * 50 + ((i * 19) % 30) + 12;
      puddles.push({ x: px, y: py, w: 18 + (i % 3) * 8, h: 6 });
    }

    const drawScene = (positions: number[], tick: number, finished: boolean) => {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // 1. Grandstand & Sky Strip (Y: 0..70)
      ctx.fillStyle = isMuddy ? '#5B646B' : '#85A1B8';
      ctx.fillRect(0, 0, canvas.width, 28);

      // Grandstand wooden roof & canopy
      ctx.fillStyle = '#3B2F26';
      ctx.fillRect(0, 22, canvas.width, 44);
      ctx.fillStyle = '#A83624';
      ctx.fillRect(0, 22, canvas.width, 6);

      // Spectators in stands (bounce based on quiet vs loud crowd)
      const crowdStep = isLoud ? 14 : 26;
      const bounceSpeed = isLoud ? 0.35 : 0.08;
      const bounceAmp = isLoud ? 3 : 1;
      for (let sx = 12; sx < canvas.width - 12; sx += crowdStep) {
        const bounce = this.isRacing
          ? Math.round(Math.sin(tick * bounceSpeed + sx) * bounceAmp)
          : 0;
        const shirtColors = ['#E63946', '#457B9D', '#E9C46A', '#F4EFE6', '#2A9D8F'];
        ctx.fillStyle = shirtColors[(sx / crowdStep) % shirtColors.length | 0];
        ctx.fillRect(sx, 48 + bounce, 6, 8);
        ctx.fillStyle = '#F0C097';
        ctx.fillRect(sx + 1, 43 + bounce, 4, 4);
      }

      // White track top rail
      ctx.fillStyle = '#EAE3D2';
      ctx.fillRect(0, 66, canvas.width, 4);

      // 2. 6-Lane Dirt / Muddy Track (Y: 70..370)
      const trackTop = 70;
      const laneHeight = 50;
      ctx.fillStyle = isMuddy ? '#634A32' : '#B58D5D';
      ctx.fillRect(0, trackTop, canvas.width, laneHeight * 6);

      // Mud puddles or dry turf texture
      if (isMuddy) {
        ctx.fillStyle = '#4A3623';
        for (const p of puddles) {
          ctx.fillRect(p.x, p.y, p.w, p.h);
        }
      } else {
        ctx.fillStyle = '#A37B4D';
        for (const p of puddles) {
          ctx.fillRect(p.x, p.y, 6, 2);
        }
      }

      // Lane dividers & Lane numbers
      for (let i = 0; i < 6; i++) {
        const ly = trackTop + i * laneHeight;
        if (i > 0) {
          ctx.fillStyle = isMuddy ? '#4D3926' : '#966F42';
          ctx.fillRect(0, ly, canvas.width, 2);
        }

        // Lane number stenciled near starting gate
        ctx.fillStyle = 'rgba(253, 251, 247, 0.35)';
        ctx.font = 'bold 14px monospace';
        ctx.fillText(String(i + 1), 16, ly + 31);
      }

      // Starting Gate (X: 38..62)
      ctx.fillStyle = '#D8D1C2';
      ctx.fillRect(40, trackTop, 3, laneHeight * 6);
      ctx.fillStyle = '#24221C';
      ctx.fillRect(43, trackTop, 2, laneHeight * 6);

      // Checkered Finish Line (X: 874..890)
      const finishX = 874;
      const sq = 8;
      for (let ry = trackTop; ry < trackTop + laneHeight * 6; ry += sq) {
        const rowParity = Math.floor((ry - trackTop) / sq) % 2;
        ctx.fillStyle = rowParity === 0 ? '#FDFBF7' : '#1F1D17';
        ctx.fillRect(finishX, ry, sq, sq);
        ctx.fillStyle = rowParity === 0 ? '#1F1D17' : '#FDFBF7';
        ctx.fillRect(finishX + sq, ry, sq, sq);
      }
      // Red finish pole
      ctx.fillStyle = '#A83624';
      ctx.fillRect(finishX + 4, trackTop - 16, 4, 16);

      // Bottom rail & turf strip (Y: 370..384)
      ctx.fillStyle = '#EAE3D2';
      ctx.fillRect(0, 370, canvas.width, 4);
      ctx.fillStyle = '#3F6B3A';
      ctx.fillRect(0, 374, canvas.width, 10);

      // 3. Draw 6 Pixel Horses
      const startX = 28;
      const runDistance = finishX - startX - 52; // nose crosses finish line cleanly at progress = 1.0

      for (let i = 0; i < 6; i++) {
        const horse = this.todayData.horses[i];
        const pos = positions[i] || 0;
        const progress = Math.min(1.03, pos / 1000);
        const hx = Math.round(startX + progress * runDistance);
        const hy = trackTop + i * laneHeight + 1;

        let kind: 'idle' | 'gallop' | 'stumble' = 'idle';
        let frameIdx = 0;

        if (this.isRacing && pos < 1000) {
          if ((this.stumbleUntil[horse.id] || 0) > tick) {
            kind = 'stumble';
          } else {
            kind = 'gallop';
            // Offset phase per horse so they don't gallop in robotic unison
            frameIdx = Math.floor((tick + i * 2) / 3) % 4;
          }
        } else if (finished) {
          kind = 'idle';
        }

        drawHorseSprite(ctx, horse.id, kind, frameIdx, hx, hy, 2);
      }
    };

    const showFinalResults = () => {
      this.isRacing = false;
      if (this.raceTimer) {
        window.clearInterval(this.raceTimer);
        this.raceTimer = null;
      }

      const finalPositions =
        this.resultData.frames[this.resultData.frames.length - 1] || [1000, 1000, 1000, 1000, 1000, 1000];
      drawScene(finalPositions, this.resultData.frames.length, true);

      const winnerId = this.resultData.order[0];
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

    // Draw initial standing gate view
    drawScene([0, 0, 0, 0, 0, 0], 0, false);

    btnStart.addEventListener('click', () => {
      if (this.isRacing) return;

      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) {
        showFinalResults();
        return;
      }

      this.isRacing = true;
      this.stumbleUntil = {};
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

      this.raceTimer = window.setInterval(() => {
        if (frameIdx >= frames.length) {
          showFinalResults();
          return;
        }

        const currentPositions = frames[frameIdx];
        drawScene(currentPositions, frameIdx, false);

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
