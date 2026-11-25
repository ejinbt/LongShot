import type { RaceCard, CrowdView, RaceResult, Leaderboard } from '../shared/types.js';

class DerbyGame {
  private todayData!: RaceCard;
  private crowdData!: CrowdView;
  private resultData!: RaceResult;
  private leaderboardData!: Leaderboard;

  private selectedHorseId: number | null = null;
  private selectedAction: 'carrot' | 'bell' | null = null;

  async init() {
    this.setupTabNavigation();
    await this.loadMockData();
    this.renderRaceCard();
    this.renderCrowd();
    this.renderLeaderboard();
    this.setupReplayCanvas();
    this.setupEventListeners();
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

  private async loadMockData() {
    const [todayRes, crowdRes, resultRes, lbRes] = await Promise.all([
      fetch('/mock/today.json').then((r) => r.json()),
      fetch('/mock/crowd.json').then((r) => r.json()),
      fetch('/mock/result.json').then((r) => r.json()),
      fetch('/mock/leaderboard.json').then((r) => r.json()),
    ]);

    this.todayData = todayRes;
    this.crowdData = crowdRes;
    this.resultData = resultRes;
    this.leaderboardData = lbRes;
  }

  private renderRaceCard() {
    const grid = document.getElementById('horses-grid')!;
    grid.innerHTML = '';

    document.getElementById('race-day')!.textContent = String(this.todayData.day);
    document.getElementById('cond-track')!.textContent =
      this.todayData.conditions.track === 'muddy' ? 'TRACK: MUDDY' : 'TRACK: DRY';
    document.getElementById('cond-dist')!.textContent = `DISTANCE: ${this.todayData.conditions.dist.toUpperCase()}`;
    document.getElementById('cond-crowd')!.textContent =
      this.todayData.conditions.crowd === 'loud' ? 'CROWD: LOUD' : 'CROWD: QUIET';

    this.todayData.horses.forEach((horse) => {
      const card = document.createElement('div');
      card.className = 'horse-card';
      card.setAttribute('data-horse-id', String(horse.id));

      card.innerHTML = `
        <div class="horse-card-header">
          <div class="horse-name">${horse.name}</div>
          <div class="silk-indicator" style="background-color: ${horse.silk};"></div>
        </div>
        <div class="horse-stats">
          <div class="stat-row">
            <span>Speed:</span>
            <span>${horse.speed} / 5</span>
          </div>
          <div class="stat-row">
            <span>Stamina:</span>
            <span>${horse.stamina} / 5</span>
          </div>
          <div class="stat-row">
            <span>Mud:</span>
            <span>${horse.mud}</span>
          </div>
          <div class="stat-row">
            <span>Temperament:</span>
            <span>${horse.nerves}</span>
          </div>
        </div>
        <div class="form-badges">
          <span style="color: var(--muted); font-size: 11px;">Recent Form:</span>
          ${horse.form.map((pos) => `<span class="form-pill">${pos}</span>`).join('')}
        </div>
      `;

      card.addEventListener('click', () => this.selectHorse(horse.id));
      grid.appendChild(card);
    });
  }

  private selectHorse(id: number) {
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
      if (this.selectedAction === 'bell') {
        this.selectedAction = null;
        bellBtn.classList.remove('active');
      } else {
        this.selectedAction = 'bell';
        bellBtn.classList.add('active');
        carrotBtn.classList.remove('active');
      }
    });

    const lockBtn = document.getElementById('btn-lock-in')!;
    lockBtn.addEventListener('click', () => {
      if (!this.selectedHorseId) return;
      const horse = this.todayData.horses.find((h) => h.id === this.selectedHorseId);
      alert(`Tip recorded for ${horse?.name}. Switching to Crowd Picks view.`);
      document.querySelector<HTMLButtonElement>('[data-view="crowd-view"]')?.click();
    });

    // Score sharing confirmation (Section 16 Devvit Rules Compliance)
    const shareBtn = document.getElementById('btn-share-result');
    shareBtn?.addEventListener('click', () => {
      const confirmed = confirm(
        'Post your score as a comment reply under the official results sticky using your Reddit username u/Trickstreet955?'
      );
      if (confirmed) {
        alert('Score posted to comments.');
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
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <b>${horse.name}</b>
          <span style="font-size:12px;">${sharePct}% of tips (+${pointsPayoff} pts on win)</span>
        </div>
        <div class="crowd-bar-container">
          <div class="crowd-bar-fill" style="width: ${sharePct}%;"></div>
        </div>
        <div style="font-size: 11px; color: var(--muted);">
          Actions applied: ${this.crowdData.carrots[idx]} carrots, ${this.crowdData.bells[idx]} bells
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
    const btn = document.getElementById('btn-start-race')!;
    const commText = document.getElementById('commentary-text')!;
    const resultsSummary = document.getElementById('results-summary')!;
    const resultsOrder = document.getElementById('results-order')!;

    const drawTrack = (positions: number[]) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const trackHeight = canvas.height;
      const laneHeight = trackHeight / 6;

      for (let i = 0; i < 6; i++) {
        // Lane line
        ctx.strokeStyle = '#383025';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, i * laneHeight);
        ctx.lineTo(canvas.width, i * laneHeight);
        ctx.stroke();

        // Finish line
        ctx.strokeStyle = '#D8D1C2';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(canvas.width - 50, 0);
        ctx.lineTo(canvas.width - 50, canvas.height);
        ctx.stroke();
        ctx.setLineDash([]);

        // Horse block
        const horse = this.todayData.horses[i];
        const progress = (positions[i] || 0) / 1000;
        const x = Math.min(canvas.width - 60, progress * (canvas.width - 70));
        const y = i * laneHeight + laneHeight / 2 - 8;

        ctx.fillStyle = horse.silk;
        ctx.fillRect(x, y, 20, 14);

        ctx.fillStyle = '#fff';
        ctx.font = '10px sans-serif';
        ctx.fillText(String(horse.id), x + 7, y + 11);
      }
    };

    drawTrack([0, 0, 0, 0, 0, 0]);

    btn.addEventListener('click', () => {
      btn.setAttribute('disabled', 'true');
      resultsSummary.classList.add('hidden');
      let frameIdx = 0;
      const totalFrames = 280;

      const interval = setInterval(() => {
        frameIdx++;
        const progress = frameIdx / totalFrames;
        const simulatedPositions = [
          progress * 940,
          progress * 1000,
          progress * 985,
          progress * 995,
          progress * 960,
          progress * 940,
        ];

        drawTrack(simulatedPositions);

        if (frameIdx === 20) commText.textContent = "The gates open and the field breaks cleanly.";
        if (frameIdx === 100) commText.textContent = "Thunderhoof sets the early pace on the inside rail.";
        if (frameIdx === 180) commText.textContent = "Mudlark finds footing on the turn and begins to close.";
        if (frameIdx === 240) commText.textContent = "Comet Kid stumbles! Lady Zoom challenges down the stretch.";
        if (frameIdx >= totalFrames) {
          clearInterval(interval);
          commText.textContent = "Mudlark claims victory by a neck at the wire.";
          btn.removeAttribute('disabled');

          // Show results
          resultsSummary.classList.remove('hidden');
          resultsOrder.innerHTML = `
            <div class="order-row"><span>1st: Mudlark (#2)</span><span>+78 pts</span></div>
            <div class="order-row"><span>2nd: Lady Zoom (#4)</span><span>+20 pts</span></div>
            <div class="order-row"><span>3rd: Biscuit (#3)</span><span>+10 pts</span></div>
            <div class="order-row"><span>4th: Old Rusty (#5)</span><span>0 pts</span></div>
            <div class="order-row"><span>5th: Thunderhoof (#1)</span><span>0 pts</span></div>
            <div class="order-row"><span>6th: Comet Kid (#6)</span><span>0 pts</span></div>
          `;
        }
      }, 33);
    });
  }
}

const game = new DerbyGame();
game.init();
