const STORAGE_KEY = 'twop_duel_memorial_v1';

function createDefaultState() {
  return {
    settings: {
      sound: true,
      haptics: true,
      redName: '红方',
      blueName: '蓝方',
      onlineNick: '',
      relayUrl: '',
      defaultDifficulty: 'normal'
    },
    favorites: [],
    stats: {
      totalMatches: 0,
      redWins: 0,
      blueWins: 0,
      draws: 0,
      currentStreak: { side: null, count: 0 },
      bestStreak: { side: null, count: 0 },
      tournamentsWon: { red: 0, blue: 0 },
      byGame: {},
      recentHistory: []
    }
  };
}

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    const def = createDefaultState();
    const mergedSettings = { ...def.settings, ...(parsed.settings || {}) };
    if (mergedSettings.blueName === '红方') {
      mergedSettings.blueName = '蓝方';
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, settings: mergedSettings }));
      } catch { /* ignore */ }
    }
    return {
      settings: mergedSettings,
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      stats: {
        ...def.stats,
        ...(parsed.stats || {}),
        currentStreak: { ...def.stats.currentStreak, ...((parsed.stats && parsed.stats.currentStreak) || {}) },
        bestStreak: { ...def.stats.bestStreak, ...((parsed.stats && parsed.stats.bestStreak) || {}) },
        tournamentsWon: { ...def.stats.tournamentsWon, ...((parsed.stats && parsed.stats.tournamentsWon) || {}) },
        byGame: (parsed.stats && parsed.stats.byGame) || {},
        recentHistory: Array.isArray(parsed.stats && parsed.stats.recentHistory) ? parsed.stats.recentHistory : []
      }
    };
  } catch {
    return createDefaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function getSettings() {
  return { ...state.settings };
}

export function updateSettings(patch) {
  state.settings = {
    ...state.settings,
    ...patch
  };
  if (!String(state.settings.redName || '').trim()) state.settings.redName = '红方';
  if (!String(state.settings.blueName || '').trim()) state.settings.blueName = '蓝方';
  saveState();
  return getSettings();
}

export function getFavorites() {
  return [...state.favorites];
}

export function isFavorite(gameId) {
  return state.favorites.includes(gameId);
}

export function toggleFavorite(gameId) {
  const idx = state.favorites.indexOf(gameId);
  if (idx >= 0) {
    state.favorites.splice(idx, 1);
  } else {
    state.favorites.push(gameId);
  }
  saveState();
  return idx < 0;
}

export function getStats() {
  return state.stats;
}

export function recordMatch({ gameId, gameName, mode, difficulty, winner, redScore, blueScore }) {
  const s = state.stats;
  s.totalMatches += 1;
  if (winner === 'red') s.redWins += 1;
  else if (winner === 'blue') s.blueWins += 1;
  else s.draws += 1;

  if (winner === 'red' || winner === 'blue') {
    if (s.currentStreak.side === winner) {
      s.currentStreak.count += 1;
    } else {
      s.currentStreak = { side: winner, count: 1 };
    }
    if (s.currentStreak.count > s.bestStreak.count) {
      s.bestStreak = { side: winner, count: s.currentStreak.count };
    }
  } else {
    s.currentStreak = { side: null, count: 0 };
  }

  if (!s.byGame[gameId]) {
    s.byGame[gameId] = { plays: 0, redWins: 0, blueWins: 0, draws: 0 };
  }
  const g = s.byGame[gameId];
  g.plays += 1;
  if (winner === 'red') g.redWins += 1;
  else if (winner === 'blue') g.blueWins += 1;
  else g.draws += 1;

  s.recentHistory.unshift({
    gameId,
    gameName,
    mode,
    difficulty: mode === 'ai' ? difficulty : null,
    winner,
    redScore,
    blueScore,
    ts: Date.now()
  });
  if (s.recentHistory.length > 30) s.recentHistory.length = 30;

  saveState();
}

export function recordTournamentWin(winner) {
  if (winner === 'red' || winner === 'blue') {
    state.stats.tournamentsWon[winner] = (state.stats.tournamentsWon[winner] || 0) + 1;
    saveState();
  }
}

export function resetStats() {
  const def = createDefaultState();
  state.stats = def.stats;
  saveState();
}
