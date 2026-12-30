import { GAMES, GAME_MAP } from './registry.js';
import { GAME_ICONS } from './icons.js';
import {
  getSettings,
  updateSettings,
  isFavorite,
  toggleFavorite,
  getStats,
  recordMatch,
  recordTournamentWin,
  resetStats
} from './store.js';
import { audio, unlockAudio } from './audio.js';
import { OnlineRoom, generateRoomCode, normalizeRelayUrl } from './net.js';
import { SHARE_BASE_URL, CF_RELAY_URL } from './netConfig.js';

// Suppress accidental long-press context menu / selection popups on mobile (e.g. Xiaomi HyperOS/MIUI)
function isEditableTarget(el) {
  return !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
}
window.addEventListener('contextmenu', (e) => {
  if (!isEditableTarget(e.target)) e.preventDefault();
}, { passive: false });
document.addEventListener('selectstart', (e) => {
  if (!isEditableTarget(e.target)) e.preventDefault();
});
document.addEventListener('dragstart', (e) => {
  if (!isEditableTarget(e.target)) e.preventDefault();
});

// Register Service Worker for offline PWA support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// DOM refs
const screenHome = document.getElementById('screen-home');
const screenGame = document.getElementById('screen-game');
const screenStats = document.getElementById('screen-stats');
const gameGrid = document.getElementById('game-grid');
const emptyFavMsg = document.getElementById('empty-fav-msg');
const gameStage = document.getElementById('game-stage');

const homeBlueName = document.getElementById('home-blue-name');
const homeRedName = document.getElementById('home-red-name');
const homeBlueWins = document.getElementById('home-blue-wins');
const homeRedWins = document.getElementById('home-red-wins');

const hudBlueBox = document.getElementById('hud-blue-box');
const hudRedBox = document.getElementById('hud-red-box');
const hudBlueLabel = document.getElementById('hud-blue-label');
const hudRedLabel = document.getElementById('hud-red-label');
const hudBlueScore = document.getElementById('hud-blue-score');
const hudRedScore = document.getElementById('hud-red-score');
const hudGameTitle = document.getElementById('hud-game-title');
const hudCupBadge = document.getElementById('hud-cup-badge');

const dialogMode = document.getElementById('dialog-mode');
const dialogTournament = document.getElementById('dialog-tournament');
const dialogPause = document.getElementById('dialog-pause');
const dialogResult = document.getElementById('dialog-result');
const dialogSettings = document.getElementById('dialog-settings');
const dialogOnline = document.getElementById('dialog-online');
const onlineEmoteBar = document.getElementById('online-emote-bar');
const emoteToastLayer = document.getElementById('emote-toast-layer');

const onlineRoom = new OnlineRoom();

// App State
let activeCategory = 'all';
let pendingGame = null;
let selectedDifficulty = getSettings().defaultDifficulty || 'normal';
let activeSession = null; // { game, mode, difficulty, instance, paused, token }
let sessionSeq = 0;
let tournament = null; // { mode, difficulty, rounds, gameIds, index, results, redTrophies, blueTrophies }

// Tournament setup state
let cupSetup = {
  mode: '2p',
  difficulty: 'normal',
  rounds: 3,
  pick: 'random',
  pickedIds: []
};

function showScreen(el) {
  [screenHome, screenGame, screenStats].forEach((s) => s.classList.remove('is-active'));
  el.classList.add('is-active');
}

function getDisplayNames(mode) {
  const s = getSettings();
  if (mode === 'online' && onlineRoom.isJoined()) {
    if (onlineRoom.role === 'red') {
      return {
        redName: onlineRoom.name || '红方',
        blueName: onlineRoom.peerName || '蓝方'
      };
    }
    return {
      redName: onlineRoom.peerName || '红方',
      blueName: onlineRoom.name || '蓝方'
    };
  }
  return {
    redName: s.redName || '红方',
    blueName: mode === 'ai' ? 'AI' : (s.blueName || '蓝方')
  };
}

function refreshHomeBanner() {
  const s = getSettings();
  const st = getStats();
  homeBlueName.textContent = s.blueName;
  homeRedName.textContent = s.redName;
  homeBlueWins.textContent = String(st.blueWins);
  homeRedWins.textContent = String(st.redWins);
}

function renderGameGrid() {
  const filtered = GAMES.filter((g) => {
    if (activeCategory === 'all') return true;
    if (activeCategory === 'fav') return isFavorite(g.id);
    return g.category === activeCategory;
  });

  gameGrid.innerHTML = '';
  emptyFavMsg.classList.toggle('hidden', filtered.length > 0);

  for (const g of filtered) {
    const card = document.createElement('div');
    card.className = 'game-card';
    card.style.setProperty('--card-accent', g.accent);
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');

    const fav = isFavorite(g.id);
    card.innerHTML = `
      <button type="button" class="fav-btn ${fav ? 'is-fav' : ''}" aria-label="${fav ? '取消收藏' : '收藏'}">${fav ? '★' : '☆'}</button>
      <div class="game-card-icon">${GAME_ICONS[g.id] || ''}</div>
      <div class="game-card-title">${g.name}</div>
      <div class="game-card-tag">${g.tag}</div>
    `;

    card.querySelector('.fav-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      audio.tap();
      toggleFavorite(g.id);
      renderGameGrid();
    });

    card.addEventListener('click', () => {
      unlockAudio();
      audio.tap();
      openModeDialog(g);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openModeDialog(g);
      }
    });

    gameGrid.appendChild(card);
  }
}

function openModeDialog(game) {
  pendingGame = game;
  document.getElementById('mode-icon').innerHTML = GAME_ICONS[game.id] || '';
  document.getElementById('mode-title').textContent = game.name;
  document.getElementById('mode-summary').textContent = game.summary;
  document.getElementById('mode-rule-box').innerHTML = `
    <div><strong>双人：</strong>${game.controls2p}</div>
    <div><strong>单人：</strong>${game.controls1p}</div>
  `;
  syncSegActive('#ai-diff-group', 'diff', selectedDifficulty);
  dialogMode.showModal();
}

function syncSegActive(containerSel, dataKey, value) {
  document.querySelectorAll(`${containerSel} .seg-btn`).forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset[dataKey] === String(value));
  });
}

function destroyActiveGame() {
  if (activeSession && activeSession.instance) {
    try { activeSession.instance.destroy(); } catch { /* ignore */ }
  }
  activeSession = null;
  gameStage.innerHTML = '';
  onlineEmoteBar.classList.add('hidden');
}

function startGame(game, mode, difficulty) {
  destroyActiveGame();
  const { redName, blueName } = getDisplayNames(mode);
  const isOnline = mode === 'online' && onlineRoom.isJoined();

  hudBlueLabel.textContent = (isOnline && onlineRoom.role === 'blue') ? `${blueName}(我)` : blueName;
  hudRedLabel.textContent = (isOnline && onlineRoom.role === 'red') ? `${redName}(我)` : redName;
  hudBlueBox.classList.toggle('is-me', isOnline && onlineRoom.role === 'blue');
  hudRedBox.classList.toggle('is-me', isOnline && onlineRoom.role === 'red');
  hudBlueScore.textContent = '0';
  hudRedScore.textContent = '0';
  hudGameTitle.textContent = game.name;
  onlineEmoteBar.classList.toggle('hidden', !isOnline);

  if (tournament) {
    hudCupBadge.textContent = `${tournament.index + 1}/${tournament.rounds}`;
    hudCupBadge.classList.remove('hidden');
  } else {
    hudCupBadge.classList.add('hidden');
  }

  showScreen(screenGame);

  const token = ++sessionSeq;
  let finishedOnce = false;
  const instance = game.create(gameStage, {
    mode,
    difficulty,
    redName,
    blueName,
    net: isOnline ? onlineRoom : null,
    localRole: isOnline ? onlineRoom.role : 'red',
    onScoreChange(r, b) {
      if (!activeSession || activeSession.token !== token) return;
      hudRedScore.textContent = String(r);
      hudBlueScore.textContent = String(b);
    },
    onFinish(result) {
      if (finishedOnce || !activeSession || activeSession.token !== token) return;
      finishedOnce = true;
      handleGameFinish(game, mode, difficulty, result);
    }
  });

  activeSession = { game, mode, difficulty, instance, paused: false, token };
}

function spawnConfetti() {
  const layer = document.getElementById('confetti-layer');
  layer.innerHTML = '';
  const colors = ['#FF3B4E', '#2575FF', '#FFD34D', '#18C97E', '#A855F7', '#FFFFFF'];
  for (let i = 0; i < 36; i++) {
    const bit = document.createElement('div');
    bit.className = 'confetti-bit';
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.background = colors[i % colors.length];
    bit.style.animationDelay = `${Math.random() * 0.45}s`;
    bit.style.animationDuration = `${1.3 + Math.random() * 0.9}s`;
    layer.appendChild(bit);
  }
}

function handleGameFinish(game, mode, difficulty, { winner, redScore, blueScore }) {
  const { redName, blueName } = getDisplayNames(mode);
  recordMatch({
    gameId: game.id,
    gameName: game.name,
    mode,
    difficulty,
    winner,
    redScore,
    blueScore
  });
  refreshHomeBanner();
  audio.victory();
  spawnConfetti();

  const trophyEl = document.getElementById('result-trophy');
  const titleEl = document.getElementById('result-title');
  const subEl = document.getElementById('result-sub');
  const cupArea = document.getElementById('result-cup-area');
  const primaryBtn = document.getElementById('btn-result-primary');

  document.getElementById('result-blue-name').textContent = blueName;
  document.getElementById('result-red-name').textContent = redName;
  document.getElementById('result-blue-score').textContent = String(blueScore);
  document.getElementById('result-red-score').textContent = String(redScore);

  if (tournament) {
    tournament.results.push({ gameName: game.name, winner, redScore, blueScore });
    if (winner === 'red') tournament.redTrophies += 1;
    else if (winner === 'blue') tournament.blueTrophies += 1;

    const isLast = tournament.index + 1 >= tournament.rounds;
    const pipsHtml = tournament.gameIds.map((_, i) => {
      const r = tournament.results[i];
      if (!r) return `<div class="cup-pip">${i + 1}</div>`;
      if (r.winner === 'red') return `<div class="cup-pip win-red">红</div>`;
      if (r.winner === 'blue') return `<div class="cup-pip win-blue">蓝</div>`;
      return `<div class="cup-pip win-draw">平</div>`;
    }).join('');

    const rowsHtml = tournament.results.map((r) => {
      const wLabel = r.winner === 'red' ? `${redName}胜` : r.winner === 'blue' ? `${blueName}胜` : '平局';
      return `<div class="cup-summary-row"><span>${r.gameName}</span><span>${r.blueScore}:${r.redScore} · ${wLabel}</span></div>`;
    }).join('');

    cupArea.innerHTML = `<div class="cup-pips">${pipsHtml}</div>${rowsHtml}`;
    cupArea.classList.remove('hidden');

    if (isLast) {
      const champ = tournament.redTrophies > tournament.blueTrophies
        ? 'red'
        : tournament.blueTrophies > tournament.redTrophies
          ? 'blue'
          : 'draw';
      if (champ !== 'draw') recordTournamentWin(champ);
      trophyEl.textContent = champ === 'draw' ? '🤝' : '👑';
      titleEl.textContent = champ === 'draw' ? '势均力敌 · 并列冠军！' : `${champ === 'red' ? redName : blueName} 夺得总冠军！`;
      subEl.textContent = `奖杯比分：${blueName} ${tournament.blueTrophies} - ${tournament.redTrophies} ${redName}`;
      primaryBtn.textContent = '再来一届锦标赛';
      primaryBtn.onclick = () => {
        dialogResult.close();
        destroyActiveGame();
        openTournamentDialog();
      };
    } else {
      trophyEl.textContent = winner === 'draw' ? '🤝' : '🏅';
      titleEl.textContent = winner === 'draw' ? '本局平局！' : `${winner === 'red' ? redName : blueName} 赢得本局！`;
      const nextGame = GAME_MAP[tournament.gameIds[tournament.index + 1]];
      subEl.textContent = `下一局：${nextGame.name}（第 ${tournament.index + 2}/${tournament.rounds} 局）`;
      primaryBtn.textContent = `进入下一局：${nextGame.name} ›`;
      primaryBtn.onclick = () => {
        dialogResult.close();
        tournament.index += 1;
        startGame(nextGame, tournament.mode, tournament.difficulty);
      };
    }
  } else {
    cupArea.classList.add('hidden');
    trophyEl.textContent = winner === 'draw' ? '🤝' : '🏆';
    titleEl.textContent = winner === 'draw' ? '势均力敌 · 平局！' : `${winner === 'red' ? redName : blueName} 获胜！`;
    subEl.textContent = `${game.name} · ${mode === 'online' ? '远程联机对战' : mode === 'ai' ? `单人 AI (${difficulty === 'easy' ? '简单' : difficulty === 'hard' ? '困难' : '普通'})` : '双人同屏对战'}`;
    if (mode === 'online' && onlineRoom.role === 'blue') {
      primaryBtn.textContent = '回到联机房间等待';
      primaryBtn.onclick = () => {
        dialogResult.close();
        destroyActiveGame();
        showScreen(screenHome);
        openOnlineDialog();
      };
    } else if (mode === 'online' && onlineRoom.role === 'red') {
      primaryBtn.textContent = '再来一局';
      primaryBtn.onclick = () => {
        dialogResult.close();
        onlineRoom.send('start_game', { gameId: game.id });
        startGame(game, 'online', selectedDifficulty);
      };
    } else {
      primaryBtn.textContent = '再来一局';
      primaryBtn.onclick = () => {
        dialogResult.close();
        startGame(game, mode, difficulty);
      };
    }
  }

  dialogResult.showModal();
}

function openTournamentDialog() {
  renderCupCustomGrid();
  syncSegActive('#cup-mode-group', 'cupMode', cupSetup.mode);
  syncSegActive('#cup-diff-group', 'cupDiff', cupSetup.difficulty);
  syncSegActive('#cup-rounds-group', 'cupRounds', cupSetup.rounds);
  syncSegActive('#cup-pick-group', 'cupPick', cupSetup.pick);
  document.getElementById('cup-diff-row').classList.toggle('hidden', cupSetup.mode !== 'ai');
  document.getElementById('cup-custom-wrap').classList.toggle('hidden', cupSetup.pick !== 'custom');
  document.getElementById('cup-need-count').textContent = String(cupSetup.rounds);
  document.getElementById('cup-picked-count').textContent = String(cupSetup.pickedIds.length);
  dialogTournament.showModal();
}

function renderCupCustomGrid() {
  const wrap = document.getElementById('cup-custom-grid');
  wrap.innerHTML = '';
  for (const g of GAMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cup-pick-btn ${cupSetup.pickedIds.includes(g.id) ? 'is-picked' : ''}`;
    btn.textContent = `${cupSetup.pickedIds.includes(g.id) ? '✓ ' : ''}${g.name}`;
    btn.addEventListener('click', () => {
      audio.tap();
      const idx = cupSetup.pickedIds.indexOf(g.id);
      if (idx >= 0) cupSetup.pickedIds.splice(idx, 1);
      else if (cupSetup.pickedIds.length < cupSetup.rounds) cupSetup.pickedIds.push(g.id);
      else {
        cupSetup.pickedIds.shift();
        cupSetup.pickedIds.push(g.id);
      }
      document.getElementById('cup-picked-count').textContent = String(cupSetup.pickedIds.length);
      renderCupCustomGrid();
    });
    wrap.appendChild(btn);
  }
}

function renderStatsScreen() {
  const s = getSettings();
  const st = getStats();
  const totalDecided = st.redWins + st.blueWins;
  const bluePct = totalDecided > 0 ? Math.round((st.blueWins / totalDecided) * 100) : 50;
  const redPct = 100 - bluePct;

  const streakSide = st.bestStreak.side === 'red' ? s.redName : st.bestStreak.side === 'blue' ? s.blueName : '-';
  const byGameRows = GAMES
    .filter((g) => st.byGame[g.id] && st.byGame[g.id].plays > 0)
    .sort((a, b) => st.byGame[b.id].plays - st.byGame[a.id].plays)
    .map((g) => {
      const r = st.byGame[g.id];
      return `
        <div class="stat-row">
          <span class="stat-row-title">${g.name}</span>
          <span class="stat-row-meta">
            <span class="pill-blue">${r.blueWins}</span> - <span class="pill-red">${r.redWins}</span> · 共 ${r.plays} 局
          </span>
        </div>
      `;
    }).join('') || '<div class="stat-row-meta" style="text-align:center;padding:8px 0;">暂无对战记录，快去开一局吧！</div>';

  const recentRows = st.recentHistory.slice(0, 12).map((h) => {
    const wText = h.winner === 'red' ? `<span class="pill-red">${s.redName}胜</span>` : h.winner === 'blue' ? `<span class="pill-blue">${h.mode === 'ai' ? 'AI' : s.blueName}胜</span>` : `<span class="pill-gold">平局</span>`;
    return `
      <div class="stat-row">
        <span><strong>${h.gameName}</strong> <small style="color:#A9B4D4">(${h.blueScore}:${h.redScore})</small></span>
        <span>${wText}</span>
      </div>
    `;
  }).join('') || '<div class="stat-row-meta" style="text-align:center;padding:8px 0;">最近对局将显示在这里</div>';

  document.getElementById('stats-content').innerHTML = `
    <div class="stat-card">
      <h4>总战绩概览</h4>
      <div class="stat-kpis">
        <div class="kpi-box"><strong>${st.totalMatches}</strong><span>总对局数</span></div>
        <div class="kpi-box"><strong class="pill-gold">${st.bestStreak.count}</strong><span>最高连胜 (${streakSide})</span></div>
        <div class="kpi-box"><strong class="pill-gold">${st.tournamentsWon.blue}:${st.tournamentsWon.red}</strong><span>锦标赛奖杯</span></div>
      </div>
      <div class="vs-bar-wrap">
        <div class="vs-bar-labels">
          <span class="pill-blue">${s.blueName} ${st.blueWins} 胜 (${bluePct}%)</span>
          <span class="pill-red">${s.redName} ${st.redWins} 胜 (${redPct}%)</span>
        </div>
        <div class="vs-bar">
          <div class="vs-bar-blue" style="width:${bluePct}%"></div>
          <div class="vs-bar-red" style="width:${redPct}%"></div>
        </div>
      </div>
    </div>

    <div class="stat-card">
      <h4>各游戏胜负明细</h4>
      ${byGameRows}
    </div>

    <div class="stat-card">
      <h4>最近 12 场对局</h4>
      ${recentRows}
    </div>
  `;
}

// Wire Events
document.querySelectorAll('.tab-pill').forEach((tab) => {
  tab.addEventListener('click', () => {
    audio.tap();
    document.querySelectorAll('.tab-pill').forEach((t) => t.classList.remove('is-active'));
    tab.classList.add('is-active');
    activeCategory = tab.dataset.cat;
    renderGameGrid();
  });
});

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.tap();
    const dlg = document.getElementById(btn.dataset.close);
    if (dlg) dlg.close();
  });
});

// Backdrop light-dismiss for setup/settings dialogs
[dialogMode, dialogTournament, dialogSettings, dialogOnline].forEach((dlg) => {
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close();
  });
});

// Pressing Escape on pause dialog resumes gameplay cleanly
dialogPause.addEventListener('cancel', () => {
  if (activeSession) {
    activeSession.paused = false;
    if (activeSession.instance.setPaused) activeSession.instance.setPaused(false);
  }
});

// Pressing Escape on result dialog returns to home instead of stranding on a finished board
dialogResult.addEventListener('cancel', (e) => {
  e.preventDefault();
  dialogResult.close();
  tournament = null;
  destroyActiveGame();
  showScreen(screenHome);
});

document.querySelectorAll('#ai-diff-group .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.tap();
    selectedDifficulty = btn.dataset.diff;
    updateSettings({ defaultDifficulty: selectedDifficulty });
    syncSegActive('#ai-diff-group', 'diff', selectedDifficulty);
  });
});

document.getElementById('btn-start-2p').addEventListener('click', () => {
  if (!pendingGame) return;
  audio.go();
  tournament = null;
  dialogMode.close();
  startGame(pendingGame, '2p', selectedDifficulty);
});

document.getElementById('btn-start-ai').addEventListener('click', () => {
  if (!pendingGame) return;
  audio.go();
  tournament = null;
  dialogMode.close();
  startGame(pendingGame, 'ai', selectedDifficulty);
});

// Tournament setup listeners
document.getElementById('btn-open-tournament').addEventListener('click', () => {
  unlockAudio();
  audio.tap();
  openTournamentDialog();
});

document.querySelectorAll('#cup-mode-group .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.tap();
    cupSetup.mode = btn.dataset.cupMode;
    syncSegActive('#cup-mode-group', 'cupMode', cupSetup.mode);
    document.getElementById('cup-diff-row').classList.toggle('hidden', cupSetup.mode !== 'ai');
  });
});

document.querySelectorAll('#cup-diff-group .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.tap();
    cupSetup.difficulty = btn.dataset.cupDiff;
    syncSegActive('#cup-diff-group', 'cupDiff', cupSetup.difficulty);
  });
});

document.querySelectorAll('#cup-rounds-group .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.tap();
    cupSetup.rounds = Number(btn.dataset.cupRounds);
    if (cupSetup.pickedIds.length > cupSetup.rounds) {
      cupSetup.pickedIds = cupSetup.pickedIds.slice(0, cupSetup.rounds);
    }
    syncSegActive('#cup-rounds-group', 'cupRounds', cupSetup.rounds);
    document.getElementById('cup-need-count').textContent = String(cupSetup.rounds);
    document.getElementById('cup-picked-count').textContent = String(cupSetup.pickedIds.length);
    renderCupCustomGrid();
  });
});

document.querySelectorAll('#cup-pick-group .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.tap();
    cupSetup.pick = btn.dataset.cupPick;
    syncSegActive('#cup-pick-group', 'cupPick', cupSetup.pick);
    document.getElementById('cup-custom-wrap').classList.toggle('hidden', cupSetup.pick !== 'custom');
  });
});

document.getElementById('btn-start-cup').addEventListener('click', () => {
  let ids = [];
  if (cupSetup.pick === 'custom' && cupSetup.pickedIds.length === cupSetup.rounds) {
    ids = [...cupSetup.pickedIds];
  } else {
    ids = [...GAMES].sort(() => Math.random() - 0.5).slice(0, cupSetup.rounds).map((g) => g.id);
  }
  tournament = {
    mode: cupSetup.mode,
    difficulty: cupSetup.difficulty,
    rounds: cupSetup.rounds,
    gameIds: ids,
    index: 0,
    results: [],
    redTrophies: 0,
    blueTrophies: 0
  };
  audio.go();
  dialogTournament.close();
  startGame(GAME_MAP[ids[0]], tournament.mode, tournament.difficulty);
});

// Pause controls
function updateInlineSoundLabel() {
  document.getElementById('btn-toggle-sound-inline').textContent = `音效：${getSettings().sound ? '开' : '关'}`;
}

document.getElementById('btn-pause').addEventListener('click', () => {
  if (!activeSession) return;
  audio.tap();
  activeSession.paused = true;
  if (activeSession.instance.setPaused) activeSession.instance.setPaused(true);
  updateInlineSoundLabel();
  dialogPause.showModal();
});

document.getElementById('btn-resume').addEventListener('click', () => {
  audio.tap();
  dialogPause.close();
  if (activeSession) {
    activeSession.paused = false;
    if (activeSession.instance.setPaused) activeSession.instance.setPaused(false);
  }
});

document.getElementById('btn-restart').addEventListener('click', () => {
  audio.tap();
  dialogPause.close();
  if (activeSession) {
    startGame(activeSession.game, activeSession.mode, activeSession.difficulty);
  }
});

document.getElementById('btn-toggle-sound-inline').addEventListener('click', () => {
  const next = !getSettings().sound;
  updateSettings({ sound: next });
  updateInlineSoundLabel();
  if (next) audio.tap();
});

document.getElementById('btn-quit').addEventListener('click', () => {
  audio.tap();
  dialogPause.close();
  tournament = null;
  destroyActiveGame();
  showScreen(screenHome);
});

document.getElementById('btn-result-home').addEventListener('click', () => {
  audio.tap();
  dialogResult.close();
  tournament = null;
  destroyActiveGame();
  showScreen(screenHome);
});

// Stats screen
document.getElementById('btn-open-stats').addEventListener('click', () => {
  audio.tap();
  renderStatsScreen();
  showScreen(screenStats);
});

document.getElementById('btn-stats-back').addEventListener('click', () => {
  audio.tap();
  showScreen(screenHome);
});

// Settings dialog
const toggleSoundBtn = document.getElementById('toggle-sound');
const toggleHapticsBtn = document.getElementById('toggle-haptics');
let draftSound = true;
let draftHaptics = true;

function syncToggleBtn(btn, on) {
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? '开' : '关';
}

document.getElementById('btn-open-settings').addEventListener('click', () => {
  audio.tap();
  const s = getSettings();
  document.getElementById('input-red-name').value = s.redName;
  document.getElementById('input-blue-name').value = s.blueName;
  draftSound = s.sound;
  draftHaptics = s.haptics;
  syncToggleBtn(toggleSoundBtn, draftSound);
  syncToggleBtn(toggleHapticsBtn, draftHaptics);
  dialogSettings.showModal();
});

toggleSoundBtn.addEventListener('click', () => {
  draftSound = !draftSound;
  syncToggleBtn(toggleSoundBtn, draftSound);
});

toggleHapticsBtn.addEventListener('click', () => {
  draftHaptics = !draftHaptics;
  syncToggleBtn(toggleHapticsBtn, draftHaptics);
});

document.getElementById('btn-save-settings').addEventListener('click', () => {
  updateSettings({
    redName: document.getElementById('input-red-name').value.trim() || '红方',
    blueName: document.getElementById('input-blue-name').value.trim() || '蓝方',
    sound: draftSound,
    haptics: draftHaptics
  });
  audio.pop();
  refreshHomeBanner();
  dialogSettings.close();
});

document.getElementById('btn-reset-stats').addEventListener('click', () => {
  if (confirm('确定要清空所有历史战绩与锦标赛记录吗？')) {
    resetStats();
    refreshHomeBanner();
    audio.wrong();
    dialogSettings.close();
  }
});

// Init
refreshHomeBanner();
renderGameGrid();

// ============ ONLINE MULTIPLAYER ORCHESTRATION ============
const homeOnlineBtn = document.getElementById('btn-open-online');
const homeOnlineSub = document.getElementById('home-online-sub');
const homeOnlineBadge = document.getElementById('home-online-badge');
const onlineDisconnectedEl = document.getElementById('online-disconnected');
const onlineConnectedEl = document.getElementById('online-connected');
const onlineErrEl = document.getElementById('online-error-msg');
const onlineConnDot = document.getElementById('online-conn-dot');
const onlineConnText = document.getElementById('online-conn-text');
const onlinePingBadge = document.getElementById('online-ping-badge');
const opHostName = document.getElementById('op-host-name');
const opGuestName = document.getElementById('op-guest-name');
const onlineHostPanel = document.getElementById('online-host-panel');
const onlineGuestPanel = document.getElementById('online-guest-panel');
const onlineGameGrid = document.getElementById('online-game-grid');
const inputOnlineNick = document.getElementById('input-online-nick');
const inputRoomCode = document.getElementById('input-room-code');
const relayConfigEl = document.getElementById('relay-config');
const inputRelayUrl = document.getElementById('input-relay-url');

function showEmoteToast(emoji, senderName) {
  const el = document.createElement('div');
  el.className = 'emote-toast';
  el.innerHTML = `${emoji}<span>${senderName}</span>`;
  emoteToastLayer.appendChild(el);
  audio.pop();
  setTimeout(() => el.remove(), 1550);
}

function renderOnlineGamePicker() {
  onlineGameGrid.innerHTML = '';
  const canStart = onlineRoom.isJoined() && onlineRoom.peerConnected;
  for (const g of GAMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'online-pick-btn';
    btn.disabled = !canStart;
    btn.innerHTML = `${GAME_ICONS[g.id] || ''}<span>${g.name}</span>`;
    btn.addEventListener('click', () => {
      if (!onlineRoom.isJoined() || !onlineRoom.peerConnected) return;
      audio.go();
      tournament = null;
      dialogOnline.close();
      onlineRoom.send('start_game', { gameId: g.id });
      startGame(g, 'online', selectedDifficulty);
    });
    onlineGameGrid.appendChild(btn);
  }
}

function refreshOnlineUI() {
  const joined = onlineRoom.status === 'joined';
  const connecting = onlineRoom.status === 'connecting';

  homeOnlineBtn.classList.toggle('is-connected', joined && onlineRoom.peerConnected);
  if (joined && onlineRoom.peerConnected) {
    homeOnlineSub.textContent = `已与 ${onlineRoom.peerName || '朋友'} 连线 · 房间 #${onlineRoom.code}`;
    homeOnlineBadge.textContent = '开黑中';
  } else if (joined) {
    homeOnlineSub.textContent = `等待朋友加入 · 房间 #${onlineRoom.code}`;
    homeOnlineBadge.textContent = '等待中';
  } else {
    homeOnlineSub.textContent = '跨平台互通 · 安卓 ↔ iPhone 输房间号开黑';
    homeOnlineBadge.textContent = '联机 ›';
  }

  onlineDisconnectedEl.classList.toggle('hidden', joined || connecting);
  onlineConnectedEl.classList.toggle('hidden', !(joined || connecting));

  if (joined || connecting) {
    document.getElementById('online-room-code-val').textContent = onlineRoom.code || '------';
    onlineConnDot.className = 'conn-dot' + (onlineRoom.peerConnected ? ' is-ok' : '');
    onlineConnText.textContent = connecting
      ? '正在连接联机服务…'
      : onlineRoom.peerConnected
        ? (onlineRoom.isCustomRelay ? '双方已连线（自定义/高速中转）' : '双方已连线（国内直连云端）')
        : '等待朋友输入房间号加入…';

    if (onlineRoom.role === 'red') {
      opHostName.textContent = `${onlineRoom.name} (我)`;
      opGuestName.textContent = onlineRoom.peerConnected ? (onlineRoom.peerName || '蓝方') : '等待加入…';
      onlineHostPanel.classList.remove('hidden');
      onlineGuestPanel.classList.add('hidden');
      renderOnlineGamePicker();
    } else {
      opHostName.textContent = onlineRoom.peerConnected ? (onlineRoom.peerName || '红方') : '连接房主中…';
      opGuestName.textContent = `${onlineRoom.name} (我)`;
      onlineHostPanel.classList.add('hidden');
      onlineGuestPanel.classList.remove('hidden');
    }

    if (onlineRoom.rttMs !== null && onlineRoom.peerConnected) {
      onlinePingBadge.textContent = `${onlineRoom.rttMs} ms`;
      onlinePingBadge.classList.remove('hidden');
    } else {
      onlinePingBadge.classList.add('hidden');
    }
  }
}

onlineRoom.setUICallbacks({
  onStatus(status, msg) {
    if (status === 'error' || status === 'closed') {
      onlineErrEl.textContent = msg || '连接中断，请重试';
      onlineErrEl.classList.remove('hidden');
    } else {
      onlineErrEl.classList.add('hidden');
    }
    refreshOnlineUI();
  },
  onPeerChange({ connected, peerName }) {
    refreshOnlineUI();
    if (connected) {
      audio.pop();
      showEmoteToast('👋', `${peerName} 已加入`);
    }
  },
  onPing() {
    refreshOnlineUI();
  },
  onMessage(type, data) {
    if (type === 'start_game' && data && data.gameId && GAME_MAP[data.gameId]) {
      tournament = null;
      if (dialogOnline.open) dialogOnline.close();
      if (dialogResult.open) dialogResult.close();
      if (dialogPause.open) dialogPause.close();
      audio.go();
      startGame(GAME_MAP[data.gameId], 'online', selectedDifficulty);
    } else if (type === 'emote' && data && data.emoji) {
      showEmoteToast(data.emoji, onlineRoom.peerName || '朋友');
    } else if (type === 'back_room') {
      if (dialogResult.open) dialogResult.close();
      destroyActiveGame();
      showScreen(screenHome);
      openOnlineDialog();
    }
  }
});

function syncRelayPresetUI() {
  const raw = inputRelayUrl.value.trim();
  const normalized = normalizeRelayUrl(raw);
  const cfNorm = normalizeRelayUrl(CF_RELAY_URL);
  document.querySelectorAll('[data-relay-preset]').forEach((btn) => {
    const preset = btn.dataset.relayPreset;
    const active = preset === 'supabase' ? raw === '' : (preset === 'cf' && normalized === cfNorm);
    btn.classList.toggle('is-active', active);
  });
}

document.querySelectorAll('[data-relay-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.tap();
    const preset = btn.dataset.relayPreset;
    inputRelayUrl.value = preset === 'cf' ? CF_RELAY_URL : '';
    onlineErrEl.classList.add('hidden');
    syncRelayPresetUI();
  });
});

inputRelayUrl.addEventListener('input', syncRelayPresetUI);

function openOnlineDialog() {
  const s = getSettings();
  if (!inputOnlineNick.value.trim()) {
    inputOnlineNick.value = s.onlineNick || '';
  }
  if (!inputRelayUrl.value.trim()) {
    inputRelayUrl.value = s.relayUrl || '';
  }
  if (inputRelayUrl.value.trim()) {
    relayConfigEl.open = true;
  }
  syncRelayPresetUI();
  refreshOnlineUI();
  dialogOnline.showModal();
}

function readRelayUrlOrError() {
  const raw = inputRelayUrl.value.trim();
  const normalized = normalizeRelayUrl(raw);
  if (raw && !normalized) {
    onlineErrEl.textContent = '中转地址需以 https:// 或 wss:// 开头';
    onlineErrEl.classList.remove('hidden');
    audio.wrong();
    return null;
  }
  onlineErrEl.classList.add('hidden');
  return normalized;
}

homeOnlineBtn.addEventListener('click', () => {
  unlockAudio();
  audio.tap();
  openOnlineDialog();
});

document.getElementById('btn-create-room').addEventListener('click', () => {
  unlockAudio();
  const relayUrl = readRelayUrlOrError();
  if (relayUrl === null) return;
  audio.tap();
  const typed = inputOnlineNick.value.trim();
  updateSettings({ onlineNick: typed, relayUrl });
  const nick = typed || '红方';
  const code = generateRoomCode();
  onlineRoom.join({ code, role: 'red', name: nick, relayUrl });
  refreshOnlineUI();
});

document.getElementById('btn-join-room').addEventListener('click', () => {
  unlockAudio();
  const code = inputRoomCode.value.replace(/\D/g, '');
  if (code.length !== 6) {
    onlineErrEl.textContent = '请输入 6 位数字房间号';
    onlineErrEl.classList.remove('hidden');
    audio.wrong();
    return;
  }
  const relayUrl = readRelayUrlOrError();
  if (relayUrl === null) return;
  audio.tap();
  const typed = inputOnlineNick.value.trim();
  updateSettings({ onlineNick: typed, relayUrl });
  const nick = typed || '蓝方';
  onlineRoom.join({ code, role: 'blue', name: nick, relayUrl });
  refreshOnlineUI();
});

document.getElementById('btn-copy-invite').addEventListener('click', async () => {
  if (!onlineRoom.code) return;
  const base = location.protocol.startsWith('http') && !location.hostname.includes('localhost')
    ? `${location.origin}${location.pathname}`
    : SHARE_BASE_URL;
  const link = onlineRoom.isCustomRelay && onlineRoom.relayUrl
    ? `${base}?room=${onlineRoom.code}&relay=${encodeURIComponent(onlineRoom.relayUrl)}`
    : `${base}?room=${onlineRoom.code}`;
  try {
    await navigator.clipboard.writeText(link);
    showEmoteToast('📋', '已复制邀请链接');
  } catch {
    prompt('复制下方链接发给朋友：', link);
  }
});

document.getElementById('btn-leave-room').addEventListener('click', () => {
  audio.tap();
  onlineRoom.leave();
  refreshOnlineUI();
  dialogOnline.close();
});

document.querySelectorAll('.emote-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const emoji = btn.dataset.emote;
    if (!emoji || !onlineRoom.isJoined()) return;
    onlineRoom.send('emote', { emoji });
    showEmoteToast(emoji, '我');
  });
});

// Auto-open join dialog when opened from ?room=XXXXXX (optional &relay=...) link
const urlParams = new URLSearchParams(location.search);
const urlRelay = normalizeRelayUrl(urlParams.get('relay') || '');
if (urlRelay) {
  updateSettings({ relayUrl: urlRelay });
  inputRelayUrl.value = urlRelay;
  relayConfigEl.open = true;
  syncRelayPresetUI();
}
const urlRoom = urlParams.get('room');
if (urlRoom && /^\d{6}$/.test(urlRoom)) {
  inputRoomCode.value = urlRoom;
  setTimeout(() => openOnlineDialog(), 250);
}
