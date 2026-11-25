import type { RaceCard, CrowdView, RaceResult, Leaderboard } from '../shared/types.js';
import { fetchToday, submitTip, fetchCrowd, fetchResult, fetchLeaderboard } from './api.js';
import { renderHorsePortraitToCanvas, HORSE_PALETTES } from './sprites/horses.js';
import { RaceTrackRenderer, CANVAS_W, CANVAS_H } from './sprites/track.js';
import { ICONS } from './sprites/icons.js';

type TodayStage = 'pick' | 'waiting' | 'replay';

const ONBOARD_KEY = 'daily_derby_onboarded_v1';

class DerbyGame {
  private todayData!: RaceCard;
  private crowdData!: CrowdView;
  private resultData!: RaceResult;
  private leaderboardData!: Leaderboard;

  private activeStage: TodayStage = 'pick';
  private viewingYesterday = false;

  private selectedHorseId: number | null = null;
  private actionKind: 'carrot' | 'bell' | null = null;
  private bellTargetId: number | null = null;
  private lockedTip: { horseId: number; action?: { kind: 'carrot' | 'bell'; horseId: number } } | null = null;

  private trackRenderer!: RaceTrackRenderer;
  private raceTimer: number | null = null;
  private idleTimer: number | null = null;
  private countdownTimer: number | null = null;
  private idleTick = 0;
  private isRacing = false;
  private hasFinished = false;
  private stumbleUntil: Record<number, number> = {};

  async init() {
    this.setupPrimaryTabs();
    this.setupOnboarding();
    this.injectStaticIcons();
    await this.loadData();
    this.renderHeaderAndConditions();
    this.renderRaceCard();
    this.renderCrowd();
    this.renderStandings();
    this.setupReplayCanvas();
    this.setupDockAndActions();
    this.setupMockStageSwitcher();
    this.startCountdown();

    // Respect initial status from RaceCard
    if (this.todayData.status === 'finished') {
      this.setStage('replay');
    } else if (this.todayData.myTip) {
      this.lockedTip = this.todayData.myTip;
      this.setStage('waiting');
    } else {
      this.setStage('pick');
    }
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

    const alreadySeen = window.localStorage.getItem(ONBOARD_KEY) === '1';
    if (!alreadySeen) {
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
          this.updateDockVisibility(this.activeStage === 'pick');
        }
      });
    });
  }

  private updateDockVisibility(show: boolean) {
    const dock = document.getElementById('pick-dock');
    const shell = document.getElementById('app');
    if (show) {
      dock?.classList.remove('hidden');
      shell?.classList.remove('no-dock');
    } else {
      dock?.classList.add('hidden');
      shell?.classList.add('no-dock');
    }
  }

  private setStage(stage: TodayStage, isYesterday = false) {
    this.activeStage = stage;
    this.viewingYesterday = isYesterday;

    const pickEl = document.getElementById('stage-pick')!;
    const waitEl = document.getElementById('stage-waiting')!;
    const replayEl = document.getElementById('stage-replay')!;
    const backBtn = document.getElementById('btn-back-to-waiting')!;
    const replayBadge = document.getElementById('replay-badge')!;

    pickEl.classList.toggle('hidden', stage !== 'pick');
    waitEl.classList.toggle('hidden', stage !== 'waiting');
    replayEl.classList.toggle('hidden', stage !== 'replay');

    backBtn.classList.toggle('hidden', !isYesterday);
    replayBadge.textContent = isYesterday
      ? `YESTERDAY · DAY ${Math.max(0, this.todayData.day - 1)}`
      : `RACE DAY ${String(this.todayData.day).padStart(2, '0')}`;

    const isTodayTabActive = document.getElementById('tab-today')?.classList.contains('active');
    this.updateDockVisibility(Boolean(isTodayTabActive && stage === 'pick'));

    // Sync mock stage switcher chips
    document.querySelectorAll<HTMLButtonElement>('.stage-chip').forEach((chip) => {
      chip.classList.toggle('active', chip.getAttribute('data-stage') === stage);
    });

    if (stage === 'waiting') {
      this.renderWaitingBanner();
    }
  }

  private async loadData() {
    this.todayData = await fetchToday();
    this.crowdData = await fetchCrowd(this.todayData.day);
    this.resultData = await fetchResult(this.todayData.day, this.todayData, this.crowdData);
    this.leaderboardData = await fetchLeaderboard();
  }

  private renderHeaderAndConditions() {
    const dayStr = String(this.todayData.day).padStart(2, '0');
    document.getElementById('race-day')!.textContent = dayStr;
    const lockedDay = document.getElementById('locked-day');
    if (lockedDay) lockedDay.textContent = dayStr;

    const { track, dist, crowd } = this.todayData.conditions;
    const trackWord = track === 'muddy' ? 'Muddy' : 'Dry';
    const crowdSentence =
      crowd === 'loud' ? 'Loud crowd packing the stands.' : 'Quiet crowd in the stands.';

    document.getElementById('conditions-sentence')!.textContent =
      `${trackWord} ${dist} today. ${crowdSentence}`;

    const iconSlot = document.getElementById('cond-track-icon');
    if (iconSlot) {
      iconSlot.innerHTML = track === 'muddy' ? ICONS.muddy : ICONS.dry;
    }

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
      // Next 00:00 UTC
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
      el.textContent = `Closes in ${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    };

    update();
    if (this.countdownTimer) window.clearInterval(this.countdownTimer);
    this.countdownTimer = window.setInterval(update, 1000);
  }

  private renderRaceCard() {
    const grid = document.getElementById('horses-grid')!;
    grid.innerHTML = '';

    const isMuddy = this.todayData.conditions.track === 'muddy';
    const isLoud = this.todayData.conditions.crowd === 'loud';

    this.todayData.horses.forEach((horse) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'horse-card';
      if (this.selectedHorseId === horse.id) card.classList.add('selected');
      card.setAttribute('data-horse-id', String(horse.id));

      const mudClass =
        isMuddy && horse.mud === 'loves'
          ? 'good'
          : isMuddy && horse.mud === 'hates'
          ? 'warn'
          : '';
      const nervesClass = isLoud && horse.nerves === 'nervous' ? 'warn' : '';

      card.innerHTML = `
        <canvas class="horse-portrait" aria-label="${horse.name} portrait"></canvas>
        <div class="horse-body">
          <div class="horse-top-row">
            <div class="horse-name-wrap">
              <span class="lane-tag">#${horse.id}</span>
              <span class="horse-name">${horse.name}</span>
            </div>
            <div class="form-strip" aria-label="Recent finishes">
              ${horse.form
                .map((pos) => `<span class="form-pill ${pos === 1 ? 'win' : ''}">${pos}</span>`)
                .join('')}
            </div>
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
    this.selectedHorseId = id;
    this.trackRenderer?.setTipHorse(id);

    // If the user had bell targeting this horse, move bell to another rival automatically
    if (this.bellTargetId === id) {
      const other = this.todayData.horses.find((h) => h.id !== id);
      this.bellTargetId = other ? other.id : null;
    }

    document.querySelectorAll('.horse-card').forEach((c) => {
      c.classList.toggle('selected', c.getAttribute('data-horse-id') === String(id));
    });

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
      this.renderCrowd();
      this.setStage('waiting');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('btn-watch-yesterday')?.addEventListener('click', () => {
      this.setStage('replay', true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('btn-back-to-waiting')?.addEventListener('click', () => {
      this.setStage('waiting', false);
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

  private renderWaitingBanner() {
    const summaryEl = document.getElementById('locked-summary')!;
    const payoffEl = document.getElementById('locked-payoff')!;

    const tip = this.lockedTip ?? { horseId: 2 };
    const horse = this.todayData.horses.find((h) => h.id === tip.horseId) || this.todayData.horses[0];
    const idx = this.todayData.horses.findIndex((h) => h.id === horse.id);
    const share = this.crowdData.share[idx] ?? 0.2;
    const payoff = Math.round(10 + 100 * (1 - share));

    let actionText = '';
    if (tip.action?.kind === 'carrot') {
      actionText = ` with a carrot`;
    } else if (tip.action?.kind === 'bell') {
      const rival = this.todayData.horses.find((h) => h.id === tip.action?.horseId);
      actionText = rival ? ` and rang the bell on ${rival.name}` : '';
    }

    summaryEl.textContent = `You backed #${horse.id} ${horse.name}${actionText}.`;
    payoffEl.textContent = `If wins: +${payoff} pts`;
  }

  private renderCrowd() {
    const list = document.getElementById('crowd-list')!;
    list.innerHTML = '';
    document.getElementById('crowd-total-players')!.textContent = String(this.crowdData.players);

    const tippedId = this.lockedTip?.horseId ?? this.selectedHorseId;

    this.todayData.horses.forEach((horse, idx) => {
      const share = this.crowdData.share[idx] || 0;
      const sharePct = Math.round(share * 100);
      const pointsPayoff = Math.round(10 + 100 * (1 - share));
      const pal = HORSE_PALETTES[horse.id];

      const item = document.createElement('div');
      item.className = `crowd-item ${tippedId === horse.id ? 'my-pick' : ''}`;
      item.innerHTML = `
        <div class="crowd-item-top">
          <div class="crowd-horse-label">
            <span class="silk-swatch" style="background:${pal ? pal.silk : horse.silk}"></span>
            <b>#${horse.id} ${horse.name}</b>
          </div>
          <span class="crowd-payoff">${sharePct}% · +${pointsPayoff} pts</span>
        </div>
        <div class="crowd-bar-track">
          <div class="crowd-bar-fill" style="width: ${sharePct}%; background: ${pal ? pal.silk : horse.silk};"></div>
        </div>
        <div class="crowd-meta">
          <span class="meta-chip">${ICONS.carrot} ${this.crowdData.carrots[idx]} carrots</span>
          <span class="meta-chip">${ICONS.bell} ${this.crowdData.bells[idx]} bells</span>
        </div>
      `;
      list.appendChild(item);
    });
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
        const target = chip.getAttribute('data-stage') as TodayStage | null;
        if (!target) return;
        // Switch back to Today tab if user was on Standings
        document.querySelector<HTMLButtonElement>('[data-tab="today"]')?.click();
        this.setStage(target, false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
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
    const winnerHeadline = document.getElementById('result-winner-headline')!;
    const marginEl = document.getElementById('result-margin')!;
    const yourScoreEl = document.getElementById('result-your-score')!;

    const rebuildRenderer = async () => {
      this.trackRenderer = new RaceTrackRenderer(
        this.todayData.horses,
        this.todayData.conditions,
        this.todayData.day
      );
      const tippedId = this.lockedTip?.horseId ?? this.selectedHorseId;
      if (tippedId) this.trackRenderer.setTipHorse(tippedId);

      this.resultData = await fetchResult(this.todayData.day, this.todayData, this.crowdData);
      if (btnTrack) {
        btnTrack.textContent = this.todayData.conditions.track === 'muddy' ? 'Muddy' : 'Dry';
      }
      if (btnCrowd) {
        btnCrowd.textContent = this.todayData.conditions.crowd === 'loud' ? 'Loud' : 'Quiet';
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
      statusText.textContent = `Official: ${winner?.name} wins`;
      commText.textContent = `${winner?.name} wins ${this.resultData.margin}!`;
      winnerHeadline.textContent = `${winner?.name} wins`;
      marginEl.textContent = this.resultData.margin;

      btnStart.disabled = false;
      btnStart.textContent = 'Replay';
      btnSkip.classList.add('hidden');

      const tippedId = this.lockedTip?.horseId ?? this.selectedHorseId;
      if (tippedId && !this.viewingYesterday) {
        const placeIdx = this.resultData.order.indexOf(tippedId);
        const horse = this.todayData.horses.find((h) => h.id === tippedId);
        const share = this.crowdData.share[this.todayData.horses.findIndex((h) => h.id === tippedId)] ?? 0.2;
        const pts =
          placeIdx === 0
            ? Math.round(10 + 100 * (1 - share))
            : placeIdx === 1
            ? 20
            : placeIdx === 2
            ? 10
            : 0;
        yourScoreEl.textContent = `Your tip (#${tippedId} ${horse?.name}) finished #${placeIdx + 1}: +${pts} pts.`;
        yourScoreEl.classList.remove('hidden');
      } else {
        yourScoreEl.classList.add('hidden');
      }

      resultsSummary.classList.remove('hidden');
      resultsOrder.innerHTML = this.resultData.order
        .map((id, placeIdx) => {
          const h = this.todayData.horses.find((item) => item.id === id);
          const pal = HORSE_PALETTES[id];
          const share = this.crowdData.share[this.todayData.horses.findIndex((item) => item.id === id)] ?? 0.2;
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
    };

    btnTrack?.addEventListener('click', async () => {
      if (this.isRacing) return;
      this.todayData.conditions.track = this.todayData.conditions.track === 'muddy' ? 'dry' : 'muddy';
      this.hasFinished = false;
      resultsSummary.classList.add('hidden');
      await rebuildRenderer();
      this.renderHeaderAndConditions();
      this.renderRaceCard();
      startIdleLoop();
    });

    btnCrowd?.addEventListener('click', async () => {
      if (this.isRacing) return;
      this.todayData.conditions.crowd = this.todayData.conditions.crowd === 'loud' ? 'quiet' : 'loud';
      this.hasFinished = false;
      resultsSummary.classList.add('hidden');
      await rebuildRenderer();
      this.renderHeaderAndConditions();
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
      statusText.textContent = 'Race in progress';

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
