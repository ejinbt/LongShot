import type { RaceCard, CrowdView, RaceResult, Leaderboard, Horse } from '../src/shared/types';

class DerbyApp {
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
      this.todayData.conditions.track === 'muddy' ? '🌧️ MUDDY TRACK' : '☀️ DRY TRACK';
    document.getElementById('cond-dist')!.textContent = `📏 ${this.todayData.conditions.dist.toUpperCase()}`;
    document.getElementById('cond-crowd')!.textContent =
      this.todayData.conditions.crowd === 'loud' ? '📣 LOUD CROWD' : '🤫 QUIET CROWD';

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
          <span>⚡ Speed: ${'★'.repeat(horse.speed)}${'☆'.repeat(5 - horse.speed)}</span>
          <span>🫁 Stamina: ${'★'.repeat(horse.stamina)}${'☆'.repeat(5 - horse.stamina)}</span>
          <span>🌧️ Mud: <b>${horse.mud}</b> · 😰 Nerves: <b>${horse.nerves}</b></span>
        </div>
        <div class="form-badges">
          <span style="color: var(--muted); font-size: 11px;">Past Form:</span>
          ${horse.form.map((pos) => `<span class="form-pill">#${pos}</span>`).join('')}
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
      alert(`Tip locked in for ${horse?.name}! Switching to Crowd Odds...`);
      document.querySelector<HTMLButtonElement>('[data-view="crowd-view"]')?.click();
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
          <span>${sharePct}% of players (<b>+${pointsPayoff} pts</b> if wins)</span>
        </div>
        <div class="crowd-bar-container">
          <div class="crowd-bar-fill" style="width: ${sharePct}%;"></div>
        </div>
        <div style="font-size: 12px; color: var(--muted);">
          🥕 ${this.crowdData.carrots[idx]} carrots · 🔔 ${this.crowdData.bells[idx]} bells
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
        <td><b>#${idx + 1}</b></td>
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

    const drawTrack = (positions: number[]) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const trackHeight = canvas.height;
      const laneHeight = trackHeight / 6;

      for (let i = 0; i < 6; i++) {
        // Lane line
        ctx.strokeStyle = '#4e3b28';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, i * laneHeight);
        ctx.lineTo(canvas.width, i * laneHeight);
        ctx.stroke();

        // Finish line
        ctx.strokeStyle = '#fff';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(canvas.width - 50, 0);
        ctx.lineTo(canvas.width - 50, canvas.height);
        ctx.stroke();
        ctx.setLineDash([]);

        // Horse sprite representation
        const horse = this.todayData.horses[i];
        const progress = (positions[i] || 0) / 1000;
        const x = Math.min(canvas.width - 60, progress * (canvas.width - 70));
        const y = i * laneHeight + laneHeight / 2 - 8;

        ctx.fillStyle = horse.silk;
        ctx.fillRect(x, y, 22, 16);

        ctx.fillStyle = '#fff';
        ctx.font = '10px monospace';
        ctx.fillText(String(horse.id), x + 8, y + 12);
      }
    };

    // Initial gate position
    drawTrack([0, 0, 0, 0, 0, 0]);

    btn.addEventListener('click', () => {
      btn.setAttribute('disabled', 'true');
      let frameIdx = 0;
      const totalFrames = 280;

      const interval = setInterval(() => {
        frameIdx++;
        // Interpolate rough test positions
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

        // Commentary events
        if (frameIdx === 20) commText.textContent = "And they're off! Thunderhoof surges ahead early.";
        if (frameIdx === 100) commText.textContent = "Thunderhoof feels the mud pulling on his hooves!";
        if (frameIdx === 180) commText.textContent = "Mudlark finds his stride in the muck, moving up!";
        if (frameIdx === 240) commText.textContent = "Comet Kid stumbles! Biscuit pushes into third!";
        if (frameIdx >= totalFrames) {
          clearInterval(interval);
          commText.textContent = "Mudlark takes the lead at the post by a neck! 🏆";
          btn.removeAttribute('disabled');
        }
      }, 33);
    });
  }
}

// Start app
const app = new DerbyApp();
app.init();
