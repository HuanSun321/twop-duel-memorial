import { audio } from '../audio.js';

const SYMBOLS = [
  { color: '#FF3B4E', svg: '<circle cx="30" cy="30" r="18" fill="#FF3B4E"/><circle cx="24" cy="24" r="5" fill="#FFAEB7"/>' },
  { color: '#2575FF', svg: '<polygon points="30,10 36,24 51,24 39,34 44,49 30,40 16,49 21,34 9,24 24,24" fill="#2575FF"/>' },
  { color: '#FFB800', svg: '<rect x="14" y="14" width="32" height="32" rx="8" fill="#FFB800"/>' },
  { color: '#18C97E', svg: '<polygon points="30,10 50,48 10,48" fill="#18C97E"/>' },
  { color: '#A855F7', svg: '<path d="M30 48 C14 38 10 26 16 17 C21 10 28 13 30 19 C32 13 39 10 44 17 C50 26 46 38 30 48Z" fill="#A855F7"/>' },
  { color: '#06B6D4', svg: '<polygon points="30,9 49,30 30,51 11,30" fill="#06B6D4"/>' },
  { color: '#F97316', svg: '<circle cx="30" cy="30" r="17" fill="none" stroke="#F97316" stroke-width="9"/>' },
  { color: '#EC4899', svg: '<path d="M16 16 L44 44 M44 16 L16 44" stroke="#EC4899" stroke-width="10" stroke-linecap="round"/>' },
  { color: '#84CC16', svg: '<path d="M12 30 H48 M30 12 V48" stroke="#84CC16" stroke-width="11" stroke-linecap="round"/>' },
  { color: '#14182B', svg: '<path d="M34 10 A19 19 0 1 0 46 42 A14 14 0 1 1 34 10Z" fill="#334155"/>' }
];

export function createMemoryMatch(container, opts) {
  const { mode, difficulty, onScoreChange, onFinish, redName, blueName, net, localRole = 'red' } = opts;
  const isOnline = mode === 'online' && !!net;
  const myRole = isOnline ? localRole : 'red';
  let deckReady = !isOnline || myRole === 'red';
  const deck = [];
  SYMBOLS.forEach((s, i) => {
    deck.push({ pairId: i, svg: s.svg, matched: false, owner: null });
    deck.push({ pairId: i, svg: s.svg, matched: false, owner: null });
  });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  let redScore = 0, blueScore = 0;
  let turn = 'red';
  let flipped = [];
  let locked = false;
  let finished = false;
  let paused = false;
  let timers = [];
  let pendingCallbacks = [];
  const memory = new Map(); // index -> pairId
  const aiRemember = { easy: 0.3, normal: 0.7, hard: 0.98 }[difficulty] || 0.7;

  const root = document.createElement('div');
  root.className = 'dom-game';
  root.innerHTML = `
    <div class="turn-banner is-red" id="mem-banner"></div>
    <div class="mem-grid" id="mem-grid"></div>
    <div class="sub-rounds">配对成功可继续翻牌 · 共 10 对</div>
  `;
  container.innerHTML = '';
  container.appendChild(root);

  const banner = root.querySelector('#mem-banner');
  const gridEl = root.querySelector('#mem-grid');
  const cardEls = [];

  deck.forEach((card, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mem-card';
    btn.innerHTML = `
      <div class="mem-inner">
        <div class="mem-face mem-back">?</div>
        <div class="mem-face mem-front">
          <svg viewBox="0 0 60 60" width="100%" height="100%">${card.svg}</svg>
        </div>
      </div>
    `;
    btn.addEventListener('click', () => handleTap(idx));
    gridEl.appendChild(btn);
    cardEls.push(btn);
  });

  function later(fn, ms) {
    const id = setTimeout(() => {
      if (finished) return;
      if (paused) {
        pendingCallbacks.push(fn);
        return;
      }
      fn();
    }, ms);
    timers.push(id);
  }

  function updateBanner() {
    banner.textContent = turn === 'red' ? `${redName} 翻牌回合` : `${blueName} 翻牌回合`;
    banner.className = `turn-banner ${turn === 'red' ? 'is-red' : 'is-blue'}`;
  }

  function rememberCard(idx) {
    if (Math.random() < aiRemember) {
      memory.set(idx, deck[idx].pairId);
    }
  }

  function aiTurn() {
    if (finished || turn !== 'blue') return;
    locked = true;

    const unseen = [];
    const seenByPair = new Map();
    for (let i = 0; i < deck.length; i++) {
      if (deck[i].matched) continue;
      if (memory.has(i)) {
        const pid = memory.get(i);
        if (!seenByPair.has(pid)) seenByPair.set(pid, []);
        seenByPair.get(pid).push(i);
      } else {
        unseen.push(i);
      }
    }

    let first = -1, second = -1;
    for (const list of seenByPair.values()) {
      if (list.length >= 2) { first = list[0]; second = list[1]; break; }
    }

    if (first < 0) {
      const avail = unseen.length ? unseen : deck.map((_, i) => i).filter((i) => !deck[i].matched);
      first = avail[Math.floor(Math.random() * avail.length)];
    }

    later(() => {
      flipCard(first);
      rememberCard(first);
      later(() => {
        if (second < 0) {
          const targetPid = deck[first].pairId;
          const matchCandidate = [...memory.entries()].find(([idx, pid]) => idx !== first && !deck[idx].matched && pid === targetPid);
          if (matchCandidate) second = matchCandidate[0];
          else {
            const avail = deck.map((_, i) => i).filter((i) => i !== first && !deck[i].matched);
            second = avail[Math.floor(Math.random() * avail.length)];
          }
        }
        flipCard(second);
        rememberCard(second);
        resolvePair(first, second);
      }, 480);
    }, 450);
  }

  function flipCard(idx) {
    cardEls[idx].classList.add('is-flipped');
    audio.tap();
  }

  function resolvePair(a, b) {
    locked = true;
    const match = deck[a].pairId === deck[b].pairId;
    if (match) {
      deck[a].matched = true;
      deck[b].matched = true;
      deck[a].owner = turn;
      deck[b].owner = turn;
      memory.delete(a);
      memory.delete(b);
      cardEls[a].classList.add('is-matched', `owner-${turn}`);
      cardEls[b].classList.add('is-matched', `owner-${turn}`);
      if (turn === 'red') redScore += 1;
      else blueScore += 1;
      onScoreChange(redScore, blueScore);
      audio.score();
      flipped = [];

      if (redScore + blueScore >= SYMBOLS.length) {
        later(() => {
          finished = true;
          const winner = redScore > blueScore ? 'red' : blueScore > redScore ? 'blue' : 'draw';
          onFinish({ winner, redScore, blueScore });
        }, 650);
        return;
      }

      if (mode === 'ai' && turn === 'blue') {
        later(aiTurn, 520);
      } else {
        locked = false;
      }
    } else {
      audio.wrong();
      later(() => {
        cardEls[a].classList.remove('is-flipped');
        cardEls[b].classList.remove('is-flipped');
        flipped = [];
        turn = turn === 'red' ? 'blue' : 'red';
        updateBanner();
        if (mode === 'ai' && turn === 'blue') aiTurn();
        else locked = false;
      }, 720);
    }
  }

  function handleTap(idx, fromRemote = false) {
    if (finished || paused || !deckReady || locked || deck[idx].matched || flipped.includes(idx)) return;
    if (mode === 'ai' && turn === 'blue') return;
    if (isOnline && !fromRemote) {
      if (turn !== myRole) return;
      net.send('g_act', { idx });
    }
    flipCard(idx);
    rememberCard(idx);
    flipped.push(idx);
    if (flipped.length === 2) {
      resolvePair(flipped[0], flipped[1]);
    }
  }

  function applyDeckOrder(pairs) {
    if (!Array.isArray(pairs) || pairs.length !== deck.length) return;
    pairs.forEach((pid, i) => {
      deck[i].pairId = pid;
      deck[i].svg = SYMBOLS[pid].svg;
      const frontSvg = cardEls[i].querySelector('.mem-front svg');
      if (frontSvg) frontSvg.innerHTML = deck[i].svg;
    });
    deckReady = true;
    updateBanner();
  }

  const unsubNet = isOnline ? net.onMessage((type, data) => {
    if (type === 'g_init' && data && myRole === 'blue') {
      applyDeckOrder(data.pairs);
    } else if (type === 'g_act' && data && typeof data.idx === 'number') {
      handleTap(data.idx, true);
    } else if (type === 'g_req_init' && myRole === 'red') {
      net.send('g_init', { pairs: deck.map((d) => d.pairId) });
    }
  }) : null;

  if (isOnline) {
    if (myRole === 'red') {
      setTimeout(() => { if (!finished) net.send('g_init', { pairs: deck.map((d) => d.pairId) }); }, 260);
    } else {
      setTimeout(() => { if (!finished && !deckReady) net.send('g_req_init', {}); }, 220);
    }
  }

  updateBanner();

  return {
    setPaused(p) {
      paused = !!p;
      if (!paused && pendingCallbacks.length) {
        const queue = pendingCallbacks.splice(0);
        queue.forEach((fn) => { if (!finished) fn(); });
      }
    },
    destroy() {
      finished = true;
      if (unsubNet) unsubNet();
      pendingCallbacks = [];
      timers.forEach(clearTimeout);
    }
  };
}
