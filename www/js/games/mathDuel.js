import { audio } from '../audio.js';

export function createMathDuel(container, opts) {
  const { mode, difficulty, onScoreChange, onFinish, redName, blueName, net, localRole = 'red' } = opts;
  const isOnline = mode === 'online' && !!net;
  const myRole = isOnline ? localRole : 'red';
  const oppRole = myRole === 'red' ? 'blue' : 'red';
  const TARGET = 7;

  let redScore = 0, blueScore = 0;
  let finished = false;
  let paused = false;
  let roundLocked = false;
  let currentQ = null;
  let redLockUntil = 0, blueLockUntil = 0;
  let timers = [];
  let pendingCallbacks = [];
  let aiTimer = null;
  let roundIdx = 0;

  const aiCfg = {
    easy: { minMs: 2600, maxMs: 4200, acc: 0.72 },
    normal: { minMs: 1700, maxMs: 2900, acc: 0.85 },
    hard: { minMs: 1050, maxMs: 1900, acc: 0.94 }
  }[difficulty] || { minMs: 1700, maxMs: 2900, acc: 0.85 };

  const root = document.createElement('div');
  if (isOnline) {
    // Comfortable upright single-player view for remote online play
    const isBlueMe = myRole === 'blue';
    root.className = 'dom-game';
    root.innerHTML = `
      <div class="turn-banner ${isBlueMe ? 'is-blue' : 'is-red'}" id="math-online-banner">第 1 题 · 先到 ${TARGET} 分获胜</div>
      <div class="math-panel ${isBlueMe ? 'is-blue' : 'is-red'}" id="math-me-panel" style="width:min(94vw,390px);border-radius:24px;border:2.5px solid #1E2436;gap:16px;">
        <div class="math-status" id="math-me-status">同步等待题目…</div>
        <div class="math-eq" id="math-me-eq">准备中…</div>
        <div class="math-choices" id="math-me-choices"></div>
      </div>
      <div class="sub-rounds" id="math-online-sub">🌐 远程同步抢答 · 电脑可用 1/2/3 键</div>
    `;
  } else {
    root.className = 'math-arena';
    root.innerHTML = `
      <div class="math-panel is-blue ${mode === '2p' ? 'is-2p-top' : ''}" id="math-blue-panel">
        <div class="math-status" id="math-blue-status">${mode === '2p' ? `${blueName} · 抢答先到 ${TARGET} 分` : 'AI 正在思考…'}</div>
        <div class="math-eq" id="math-blue-eq">准备中…</div>
        <div class="math-choices" id="math-blue-choices"></div>
      </div>
      <div class="math-divider">
        <span>⚡ 速算大比拼</span>
        <span id="math-round-lbl">先到 ${TARGET} 分获胜</span>
      </div>
      <div class="math-panel is-red" id="math-red-panel">
        <div class="math-status" id="math-red-status">${redName} · 抢答先到 ${TARGET} 分</div>
        <div class="math-eq" id="math-red-eq">准备中…</div>
        <div class="math-choices" id="math-red-choices"></div>
      </div>
    `;
  }
  container.innerHTML = '';
  container.appendChild(root);

  const mePanel = root.querySelector('#math-me-panel');
  const meEq = root.querySelector('#math-me-eq');
  const meChoices = root.querySelector('#math-me-choices');
  const meStatus = root.querySelector('#math-me-status');
  const onlineBanner = root.querySelector('#math-online-banner');

  const bluePanel = root.querySelector('#math-blue-panel');
  const redPanel = root.querySelector('#math-red-panel');
  const blueEq = root.querySelector('#math-blue-eq');
  const redEq = root.querySelector('#math-red-eq');
  const blueChoices = root.querySelector('#math-blue-choices');
  const redChoices = root.querySelector('#math-red-choices');
  const blueStatus = root.querySelector('#math-blue-status');
  const redStatus = root.querySelector('#math-red-status');
  const roundLbl = root.querySelector('#math-round-lbl');

  function randInt(a, b) {
    return a + Math.floor(Math.random() * (b - a + 1));
  }

  function makeQuestion() {
    roundIdx += 1;
    const level = Math.min(3, Math.floor((roundIdx - 1) / 3));
    const ops = level === 0 ? ['+', '-'] : ['+', '-', '×'];
    const op = ops[randInt(0, ops.length - 1)];
    let a, b, ans;
    if (op === '+') {
      a = randInt(4, 15 + level * 12);
      b = randInt(3, 15 + level * 10);
      ans = a + b;
    } else if (op === '-') {
      a = randInt(10, 28 + level * 12);
      b = randInt(3, a - 1);
      ans = a - b;
    } else {
      a = randInt(2, 7 + level * 2);
      b = randInt(2, 9);
      ans = a * b;
    }
    const set = new Set([ans]);
    while (set.size < 3) {
      const off = randInt(1, 5) * (Math.random() < 0.5 ? -1 : 1);
      const fake = ans + off;
      if (fake >= 0) set.add(fake);
    }
    const choices = [...set].sort(() => Math.random() - 0.5);
    return { idx: roundIdx, text: `${a} ${op} ${b} = ?`, ans, choices };
  }

  function clearAiTimer() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
  }

  function later(fn, ms) {
    const id = setTimeout(() => {
      if (finished) return;
      if (paused) { pendingCallbacks.push(fn); return; }
      fn();
    }, ms);
    timers.push(id);
  }

  function scheduleAiAnswer() {
    clearAiTimer();
    if (mode !== 'ai' || finished || paused || roundLocked || !currentQ) return;
    const delay = randInt(aiCfg.minMs, aiCfg.maxMs);
    aiTimer = setTimeout(() => {
      if (finished || paused || roundLocked || !currentQ) return;
      const pick = Math.random() < aiCfg.acc
        ? currentQ.ans
        : currentQ.choices.find((c) => c !== currentQ.ans);
      handleAnswer('blue', pick, null);
    }, delay);
  }

  function applyQuestion(q) {
    currentQ = q;
    roundIdx = q.idx || roundIdx;
    roundLocked = false;
    if (isOnline) {
      onlineBanner.textContent = `第 ${roundIdx} 题 · 先到 ${TARGET} 分获胜`;
      meEq.textContent = q.text;
      meStatus.textContent = '快抢答！答错冷却 1.2 秒';
      meChoices.innerHTML = '';
      q.choices.forEach((val) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'math-btn';
        btn.textContent = String(val);
        btn.addEventListener('click', () => handleOnlineAnswer(myRole, val, btn));
        meChoices.appendChild(btn);
      });
      return;
    }

    blueEq.textContent = q.text;
    redEq.textContent = q.text;
    roundLbl.textContent = `第 ${roundIdx} 题 · 先到 ${TARGET} 分`;

    const buildButtons = (wrap, side) => {
      wrap.innerHTML = '';
      q.choices.forEach((val) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'math-btn';
        btn.textContent = String(val);
        btn.disabled = mode === 'ai' && side === 'blue';
        btn.addEventListener('click', () => handleAnswer(side, val, btn));
        wrap.appendChild(btn);
      });
    };
    buildButtons(redChoices, 'red');
    buildButtons(blueChoices, 'blue');
    scheduleAiAnswer();
  }

  function renderNextQuestion() {
    clearAiTimer();
    const q = makeQuestion();
    applyQuestion(q);
    if (isOnline && myRole === 'red') {
      net.send('g_q', q);
    }
  }

  function lockPanel(side, ms) {
    if (isOnline) {
      if (side !== myRole) return;
      redLockUntil = Date.now() + ms;
      mePanel.classList.add('is-locked');
      meStatus.textContent = '答错了！冷却 1.2 秒';
      later(() => {
        mePanel.classList.remove('is-locked');
        if (Date.now() >= redLockUntil && !roundLocked) meStatus.textContent = '继续抢答！';
      }, ms);
      return;
    }
    const panel = side === 'red' ? redPanel : bluePanel;
    const status = side === 'red' ? redStatus : blueStatus;
    const until = Date.now() + ms;
    if (side === 'red') redLockUntil = until;
    else blueLockUntil = until;
    panel.classList.add('is-locked');
    status.textContent = '答错了！冷却 1.2 秒';
    later(() => {
      panel.classList.remove('is-locked');
      if (Date.now() >= (side === 'red' ? redLockUntil : blueLockUntil)) {
        status.textContent = `${side === 'red' ? redName : blueName} · 抢答先到 ${TARGET} 分`;
      }
    }, ms);
  }

  function applyRoundWin(side, rScore, bScore) {
    roundLocked = true;
    redScore = rScore;
    blueScore = bScore;
    onScoreChange(redScore, blueScore);
    audio.score();
    if (isOnline) {
      meStatus.textContent = side === myRole ? '🎉 你先答对了！+1' : `${side === 'red' ? redName : blueName} 抢先答对！`;
    }
    if (redScore >= TARGET || blueScore >= TARGET) {
      finished = true;
      later(() => onFinish({ winner: redScore > blueScore ? 'red' : 'blue', redScore, blueScore }), 600);
    } else if (!isOnline || myRole === 'red') {
      later(renderNextQuestion, 680);
    }
  }

  function handleOnlineAnswer(side, val, btnEl) {
    if (finished || paused || roundLocked || !currentQ) return;
    if (Date.now() < redLockUntil) return;

    if (myRole === 'blue') {
      if (val === currentQ.ans) {
        if (btnEl) btnEl.classList.add('is-right');
        net.send('g_ans', { side: 'blue', val, idx: currentQ.idx });
      } else {
        audio.wrong();
        if (btnEl) btnEl.classList.add('is-wrong');
        lockPanel('blue', 1200);
      }
      return;
    }

    // Host validates authoritatively
    if (val === currentQ.ans) {
      if (btnEl) btnEl.classList.add('is-right');
      const r = side === 'red' ? redScore + 1 : redScore;
      const b = side === 'blue' ? blueScore + 1 : blueScore;
      net.send('g_win', { side, redScore: r, blueScore: b });
      applyRoundWin(side, r, b);
    } else {
      audio.wrong();
      if (btnEl) btnEl.classList.add('is-wrong');
      lockPanel(side, 1200);
    }
  }

  function handleAnswer(side, val, btnEl) {
    if (finished || paused || roundLocked) return;
    if (side === 'red' && Date.now() < redLockUntil) return;
    if (side === 'blue' && Date.now() < blueLockUntil) return;

    if (val === currentQ.ans) {
      roundLocked = true;
      clearAiTimer();
      if (btnEl) btnEl.classList.add('is-right');
      if (side === 'red') {
        redScore += 1;
        redStatus.textContent = '回答正确！+1';
      } else {
        blueScore += 1;
        blueStatus.textContent = '回答正确！+1';
      }
      onScoreChange(redScore, blueScore);
      audio.score();

      if (redScore >= TARGET || blueScore >= TARGET) {
        finished = true;
        later(() => onFinish({ winner: redScore > blueScore ? 'red' : 'blue', redScore, blueScore }), 600);
      } else {
        later(renderNextQuestion, 680);
      }
    } else {
      audio.wrong();
      if (btnEl) btnEl.classList.add('is-wrong');
      lockPanel(side, 1200);
    }
  }

  const unsubNet = isOnline ? net.onMessage((type, data) => {
    if (type === 'g_q' && data && myRole === 'blue') {
      applyQuestion(data);
    } else if (type === 'g_req_q' && myRole === 'red' && currentQ) {
      net.send('g_q', currentQ);
    } else if (type === 'g_ans' && myRole === 'red' && data && !roundLocked && currentQ && data.idx === currentQ.idx) {
      if (data.val === currentQ.ans) {
        const r = redScore;
        const b = blueScore + 1;
        net.send('g_win', { side: 'blue', redScore: r, blueScore: b });
        applyRoundWin('blue', r, b);
      }
    } else if (type === 'g_win' && myRole === 'blue' && data) {
      applyRoundWin(data.side, data.redScore, data.blueScore);
    }
  }) : null;

  function onKey(e) {
    if (finished || paused || roundLocked) return;
    const rMap = { Digit1: 0, Digit2: 1, Digit3: 2 };
    const bMap = { Digit7: 0, Digit8: 1, Digit9: 2 };
    if (isOnline) {
      if (e.code in rMap && meChoices.children[rMap[e.code]]) {
        meChoices.children[rMap[e.code]].click();
      }
      return;
    }
    if (e.code in rMap) {
      const btn = redChoices.children[rMap[e.code]];
      if (btn) btn.click();
    } else if (mode === '2p' && e.code in bMap) {
      const btn = blueChoices.children[bMap[e.code]];
      if (btn) btn.click();
    }
  }

  window.addEventListener('keydown', onKey);
  if (isOnline) {
    if (myRole === 'red') {
      setTimeout(() => { if (!finished) renderNextQuestion(); }, 250);
    } else {
      setTimeout(() => { if (!finished && !currentQ) net.send('g_req_q', {}); }, 220);
    }
  } else {
    renderNextQuestion();
  }

  return {
    setPaused(p) {
      paused = !!p;
      if (paused) {
        clearAiTimer();
      } else {
        if (pendingCallbacks.length) {
          const queue = pendingCallbacks.splice(0);
          queue.forEach((fn) => { if (!finished) fn(); });
        }
        if (!finished && !roundLocked && mode === 'ai') scheduleAiAnswer();
      }
    },
    destroy() {
      finished = true;
      if (unsubNet) unsubNet();
      pendingCallbacks = [];
      clearAiTimer();
      timers.forEach(clearTimeout);
      window.removeEventListener('keydown', onKey);
    }
  };
}
