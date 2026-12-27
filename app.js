const STORAGE_KEY = 'caderneta_financeira_v1';

const defaultState = {
  income15: 0,
  income30: 0,
  expenses: [],
  salaryCurrent: 0,
  salaryMinCurrent: 1518,
  salaryMinNext: 1621,
  adjustmentPct: 6.5,
  installments: 12,
  monthlyRule: 250,
  strategyMode: 'equilibrada',
  goals: [],
  pinEnabled: false,
  pinHash: '',
  lastBackup: null
};

function cloneDefaults() {
  return JSON.parse(JSON.stringify(defaultState));
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneDefaults();
    return Object.assign(cloneDefaults(), JSON.parse(raw));
  } catch (e) {
    return cloneDefaults();
  }
}

let state = loadState();
let deferredPrompt = null;
let pinBuffer = '';
let confettiParticles = [];
let activeDepositGoalId = null;

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {}
}

function fmtBRL(val) {
  return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

// Splash Screen (independent & reliable)
function closeSplash() {
  const splash = document.getElementById('splash-screen');
  if (splash) {
    splash.classList.add('hidden');
    splash.style.display = 'none';
  }
}
window.closeSplash = closeSplash;

function runSplashCanvas() {
  const canvas = document.getElementById('splash-canvas');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const start = performance.now();
  const coins = Array.from({ length: 12 }, (_, i) => ({
    x: 30 + (i * 25) % 270,
    y: -20 - i * 18,
    r: 10 + (i % 3) * 4,
    speed: 1.6 + (i % 4) * 0.45
  }));

  function frame(now) {
    const splash = document.getElementById('splash-screen');
    if (!splash || splash.classList.contains('hidden')) return;
    const elapsed = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const heights = [45, 78, 115, 152];
    heights.forEach((h, idx) => {
      const progress = Math.min(1, elapsed / (650 + idx * 140));
      const curH = h * progress;
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(68 + idx * 52, 200 - curH, 34, curH);
    });

    coins.forEach((c) => {
      c.y += c.speed;
      if (c.y > 240) c.y = -20;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fef08a';
      ctx.stroke();
    });

    if (elapsed < 2000) {
      requestAnimationFrame(frame);
    } else {
      closeSplash();
    }
  }
  requestAnimationFrame(frame);
}

// PIN Lock
function hashPin(pin) {
  let h = 2166136261;
  for (let i = 0; i < pin.length; i++) {
    h ^= pin.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return String(h >>> 0);
}

function openPinLockIfNeeded() {
  if (state.pinEnabled && state.pinHash) {
    pinBuffer = '';
    updatePinDots();
    const msg = document.getElementById('pin-msg');
    if (msg) msg.textContent = '';
    const lock = document.getElementById('pin-lock');
    if (lock) lock.classList.remove('hidden');
  }
}

function lockNow() {
  if (!state.pinEnabled || !state.pinHash) {
    showToast('Ative o PIN em Configurações para bloquear.');
    return;
  }
  pinBuffer = '';
  updatePinDots();
  const msg = document.getElementById('pin-msg');
  if (msg) msg.textContent = '';
  const lock = document.getElementById('pin-lock');
  if (lock) lock.classList.remove('hidden');
}

function updatePinDots() {
  for (let i = 0; i < 4; i++) {
    const dot = document.getElementById('pin-dot-' + i);
    if (dot) dot.classList.toggle('filled', i < pinBuffer.length);
  }
}

function pressPinKey(k) {
  if (k === 'clear') {
    pinBuffer = '';
    updatePinDots();
    return;
  }
  if (k === 'back') {
    pinBuffer = pinBuffer.slice(0, -1);
    updatePinDots();
    return;
  }
  if (pinBuffer.length >= 4) return;
  pinBuffer += k;
  updatePinDots();

  if (pinBuffer.length === 4) {
    if (hashPin(pinBuffer) === state.pinHash) {
      const lock = document.getElementById('pin-lock');
      if (lock) lock.classList.add('hidden');
      pinBuffer = '';
      showToast('Acesso liberado!');
    } else {
      const msg = document.getElementById('pin-msg');
      if (msg) msg.textContent = 'PIN incorreto. Tente novamente.';
      setTimeout(() => {
        pinBuffer = '';
        updatePinDots();
      }, 300);
    }
  }
}

// Tabs
function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== 'panel-' + tabName));
  renderAll();
}

function getTotalIncome() {
  return (Number(state.income15) || 0) + (Number(state.income30) || 0);
}

function getTotalExpenses() {
  return state.expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
}

function getTotalDepositsReal() {
  return state.goals.reduce((sum, g) => {
    const histSum = (g.history || []).reduce((s, h) => s + (Number(h.amount) || 0), 0);
    return sum + histSum;
  }, 0);
}

function getMarginInfo() {
  const income = getTotalIncome();
  const expenses = getTotalExpenses();
  const surplus = income - expenses;
  const safeBase = Math.max(0, surplus);
  return {
    income,
    expenses,
    surplus,
    segura: safeBase * 0.3,
    equilibrada: safeBase * 0.5,
    agressiva: safeBase * 0.7
  };
}

// Tab 1: Expenses
function addExpense(ev) {
  ev.preventDefault();
  const desc = document.getElementById('exp-desc').value.trim();
  const amount = parseFloat(document.getElementById('exp-amount').value);
  const payday = document.getElementById('exp-payday').value;
  if (!desc || isNaN(amount) || amount <= 0) return;

  state.expenses.unshift({ id: Date.now(), desc, amount, payday });
  saveState();
  document.getElementById('exp-desc').value = '';
  document.getElementById('exp-amount').value = '';
  renderAll();
  showToast('Gasto adicionado!');
}

function deleteExpense(id) {
  state.expenses = state.expenses.filter((e) => e.id !== id);
  saveState();
  renderAll();
  showToast('Gasto removido.');
}

function shareWhatsApp() {
  const m = getMarginInfo();
  const rule = Number(state.monthlyRule) || 0;
  const lines = [
    '📒 *Caderneta Financeira - Resumo Mensal*',
    '• Dia 15: ' + fmtBRL(state.income15),
    '• Dia 30: ' + fmtBRL(state.income30),
    '• Total Entradas: ' + fmtBRL(m.income),
    '• Total Gastos: ' + fmtBRL(m.expenses),
    '• Sobra / Margem: ' + fmtBRL(m.surplus),
    '• Regra de Ouro (Depósito): ' + fmtBRL(rule),
    '• Total Real Guardado: ' + fmtBRL(getTotalDepositsReal())
  ];
  window.open('https://wa.me/?text=' + encodeURIComponent(lines.join('\n')), '_blank');
}

// Tab 2: Salary Adjustment
function calcSalary() {
  const cur = Number(state.salaryCurrent) || 0;
  const pct = Number(state.adjustmentPct) || 0;
  const minCur = Number(state.salaryMinCurrent) || 0;
  const minNext = Number(state.salaryMinNext) || 0;

  const projected = cur * (1 + pct / 100);
  const diff = projected - cur;
  const minGrowthPct = minCur > 0 ? ((minNext - minCur) / minCur) * 100 : 0;

  document.getElementById('sal-projected').textContent = fmtBRL(projected);
  document.getElementById('sal-diff').textContent = '+' + fmtBRL(diff);
  document.getElementById('sal-min-growth').textContent = minGrowthPct.toFixed(2) + '%';

  const note = document.getElementById('sal-note');
  if (cur > minCur && minCur > 0) {
    note.textContent = 'Como seu salário está acima do salário mínimo, ele não recebe o aumento automático do piso nacional: o reajuste vale após o acordo/dissídio ou reajuste governamental aplicado à sua faixa.';
  } else {
    note.textContent = 'Salário dentro ou próximo do piso: acompanhe o reajuste oficial vigente.';
  }
  drawSalaryCanvas(cur, projected, minNext);
}

function applySalaryToDay30() {
  const cur = Number(state.salaryCurrent) || 0;
  const pct = Number(state.adjustmentPct) || 0;
  state.income30 = Number((cur * (1 + pct / 100)).toFixed(2));
  saveState();
  renderAll();
  switchTab('gastos');
  showToast('Salário reajustado aplicado no Dia 30!');
}

// Tab 3: Deposits & Margin
function selectStrategy(mode) {
  state.strategyMode = mode;
  const m = getMarginInfo();
  const map = { segura: m.segura, equilibrada: m.equilibrada, agressiva: m.agressiva };
  const suggested = Number((map[mode] || 0).toFixed(2));
  if (suggested > 0) {
    state.monthlyRule = suggested;
    document.getElementById('monthly-rule').value = suggested;
  }
  saveState();
  renderDeposits();
}

function addGoal(ev) {
  ev.preventDefault();
  const name = document.getElementById('goal-name').value.trim();
  const baseAmount = parseFloat(document.getElementById('goal-base').value);
  const installments = parseInt(document.getElementById('goal-inst').value, 10) || 12;
  if (!name || isNaN(baseAmount) || baseAmount <= 0) return;

  state.goals.push({ id: Date.now(), name, baseAmount, installments, history: [] });
  saveState();
  document.getElementById('goal-name').value = '';
  document.getElementById('goal-base').value = '';
  renderDeposits();
  showToast('Meta de depósito criada!');
}

function openDepositModal(goalId) {
  const g = state.goals.find((x) => x.id === goalId);
  if (!g) return;
  activeDepositGoalId = goalId;
  document.getElementById('dep-modal-title').textContent = 'Registrar Depósito — ' + g.name;
  document.getElementById('dep-modal-amount').value = g.baseAmount;
  document.getElementById('dep-modal-note').value = '';
  document.getElementById('deposit-modal').classList.remove('hidden');
}

function confirmDeposit(ev) {
  ev.preventDefault();
  const g = state.goals.find((x) => x.id === activeDepositGoalId);
  if (!g) return;
  const amount = parseFloat(document.getElementById('dep-modal-amount').value);
  const note = document.getElementById('dep-modal-note').value.trim() || new Date().toLocaleDateString('pt-BR');
  if (isNaN(amount) || amount <= 0) return;

  g.history = g.history || [];
  g.history.unshift({ id: Date.now(), amount, note });
  saveState();
  document.getElementById('deposit-modal').classList.add('hidden');

  const total = g.history.reduce((s, h) => s + h.amount, 0);
  const target = g.baseAmount * g.installments;
  if (amount > g.baseAmount || total >= target) {
    triggerConfetti();
    showToast('Mandou bem! Depósito extra ou meta atingida!');
  } else {
    showToast('Depósito registrado!');
  }
  renderDeposits();
}

function deleteHistoryEntry(goalId, histId) {
  const g = state.goals.find((x) => x.id === goalId);
  if (!g) return;
  g.history = (g.history || []).filter((h) => h.id !== histId);
  saveState();
  renderDeposits();
}

function deleteGoal(goalId) {
  state.goals = state.goals.filter((g) => g.id !== goalId);
  saveState();
  renderDeposits();
  showToast('Meta removida.');
}

function drawRoundedBar(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawExpensesCanvas(income, expenses) {
  const canvas = document.getElementById('expenses-canvas');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width = canvas.clientWidth || 600;
  const h = canvas.height = 210;
  ctx.clearRect(0, 0, w, h);

  const maxVal = Math.max(income, expenses, 100);
  const barW = Math.min(110, w * 0.22);
  const baseY = h - 38;
  const maxH = h - 75;

  const drawBar = (x, val, label, color) => {
    const bh = Math.max(6, (val / maxVal) * maxH);
    ctx.fillStyle = color;
    drawRoundedBar(ctx, x, baseY - bh, barW, bh, 10);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(fmtBRL(val), x + barW / 2, baseY - bh - 8);
    ctx.fillStyle = '#475569';
    ctx.fillText(label, x + barW / 2, h - 14);
  };

  drawBar(w * 0.22 - barW / 2, income, 'Entradas', '#15803d');
  drawBar(w * 0.54 - barW / 2, expenses, 'Gastos', '#dc2626');
  drawBar(w * 0.82 - barW / 2, Math.max(0, income - expenses), 'Sobra', '#0284c7');
}

function drawSalaryCanvas(cur, projected, minNext) {
  const canvas = document.getElementById('salary-canvas');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width = canvas.clientWidth || 600;
  const h = canvas.height = 210;
  ctx.clearRect(0, 0, w, h);

  const maxVal = Math.max(cur, projected, minNext, 100);
  const barW = Math.min(100, w * 0.2);
  const baseY = h - 38;
  const maxH = h - 75;

  const bars = [
    { x: w * 0.2, v: cur, l: 'Atual', c: '#64748b' },
    { x: w * 0.5, v: projected, l: 'Reajustado', c: '#15803d' },
    { x: w * 0.8, v: minNext, l: 'Piso Ref.', c: '#eab308' }
  ];

  bars.forEach((b) => {
    const bh = Math.max(6, (b.v / maxVal) * maxH);
    ctx.fillStyle = b.c;
    drawRoundedBar(ctx, b.x - barW / 2, baseY - bh, barW, bh, 10);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(fmtBRL(b.v), b.x, baseY - bh - 8);
    ctx.fillStyle = '#475569';
    ctx.fillText(b.l, b.x, h - 14);
  });
}

function triggerConfetti() {
  confettiParticles = Array.from({ length: 45 }, () => ({
    x: Math.random() * 600,
    y: -10 - Math.random() * 80,
    vx: (Math.random() - 0.5) * 3,
    vy: 2 + Math.random() * 3.5,
    size: 6 + Math.random() * 6,
    color: ['#15803d', '#eab308', '#0284c7', '#ef4444'][Math.floor(Math.random() * 4)]
  }));
}

function drawDepositsCanvas() {
  const canvas = document.getElementById('deposits-canvas');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width = canvas.clientWidth || 600;
  const h = canvas.height = 210;
  ctx.clearRect(0, 0, w, h);

  const realTotal = getTotalDepositsReal();
  const inst = Math.max(1, Number(state.installments) || 12);
  const rule = Number(state.monthlyRule) || 0;
  const projTotal = rule * inst;

  const coinsCount = Math.min(14, Math.max(1, Math.round((realTotal / Math.max(projTotal, 1)) * 12)));
  for (let i = 0; i < coinsCount; i++) {
    const y = h - 35 - i * 10;
    ctx.beginPath();
    ctx.ellipse(w * 0.3, y, 42, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#eab308' : '#facc15';
    ctx.fill();
    ctx.strokeStyle = '#ca8a04';
    ctx.stroke();
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px system-ui';
  ctx.fillText('Real Guardado: ' + fmtBRL(realTotal), w * 0.52, 75);
  ctx.fillStyle = '#475569';
  ctx.fillText('Projeção (' + inst + 'x): ' + fmtBRL(projTotal), w * 0.52, 105);

  if (confettiParticles.length) {
    confettiParticles.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size * 0.6);
    });
    confettiParticles = confettiParticles.filter((p) => p.y < h + 20);
    if (confettiParticles.length) requestAnimationFrame(drawDepositsCanvas);
  }
}

function renderExpenses() {
  document.getElementById('income-15').value = state.income15 || '';
  document.getElementById('income-30').value = state.income30 || '';

  const m = getMarginInfo();
  document.getElementById('kpi-income').textContent = fmtBRL(m.income);
  document.getElementById('kpi-expenses').textContent = fmtBRL(m.expenses);
  const balEl = document.getElementById('kpi-balance');
  balEl.textContent = fmtBRL(m.surplus);
  balEl.className = 'kpi-value ' + (m.surplus >= 0 ? 'ok' : 'bad');

  const list = document.getElementById('expenses-list');
  if (!state.expenses.length) {
    list.innerHTML = '<p style="color:var(--muted)">Nenhum gasto lançado ainda.</p>';
  } else {
    list.innerHTML = state.expenses.map((e) => (
      '<div class="expense-item">' +
        '<div>' +
          '<strong>' + e.desc + '</strong>' +
          '<div><span class="badge ' + (e.payday === 'dia30' ? 'd30' : '') + '">' + (e.payday === 'dia30' ? 'Dia 30' : 'Dia 15') + '</span></div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:10px">' +
          '<strong>' + fmtBRL(e.amount) + '</strong>' +
          '<button class="btn btn-danger" onclick="deleteExpense(' + e.id + ')">✕</button>' +
        '</div>' +
      '</div>'
    )).join('');
  }
  drawExpensesCanvas(m.income, m.expenses);
}

function renderSalary() {
  document.getElementById('sal-current').value = state.salaryCurrent || '';
  document.getElementById('sal-pct').value = state.adjustmentPct || 6.5;
  document.getElementById('sal-min-cur').value = state.salaryMinCurrent || 1518;
  document.getElementById('sal-min-next').value = state.salaryMinNext || 1621;
  calcSalary();
}

function renderDeposits() {
  const m = getMarginInfo();
  document.getElementById('margin-surplus').textContent = fmtBRL(m.surplus);
  document.getElementById('strat-segura').textContent = fmtBRL(m.segura);
  document.getElementById('strat-equilibrada').textContent = fmtBRL(m.equilibrada);
  document.getElementById('strat-agressiva').textContent = fmtBRL(m.agressiva);

  document.querySelectorAll('.strategy-card').forEach((c) => {
    c.classList.toggle('selected', c.dataset.mode === state.strategyMode);
  });

  document.getElementById('monthly-rule').value = state.monthlyRule ?? 250;
  document.getElementById('inst-count').value = state.installments ?? 12;

  const rule = Number(state.monthlyRule) || 0;
  const inst = Math.max(1, Number(state.installments) || 12);
  document.getElementById('inst-total').textContent = fmtBRL(rule * inst);

  const disc = document.getElementById('discipline-feedback');
  if (m.surplus <= 0) {
    disc.textContent = 'Atenção: seus gastos estão iguais ou acima das entradas. Ajuste a margem antes de comprometer a Regra de Ouro.';
  } else if (rule <= m.surplus) {
    disc.textContent = 'Regra de Ouro dentro da margem! Sobram ' + fmtBRL(m.surplus - rule) + ' após o depósito fixo.';
  } else {
    disc.textContent = 'Atenção: sua Regra de Ouro (' + fmtBRL(rule) + ') passa da sobra atual (' + fmtBRL(m.surplus) + ').';
  }

  const goalsEl = document.getElementById('goals-list');
  if (!state.goals.length) {
    goalsEl.innerHTML = '<p style="color:var(--muted)">Nenhuma meta de depósito criada ainda.</p>';
  } else {
    goalsEl.innerHTML = state.goals.map((g) => {
      const real = (g.history || []).reduce((s, h) => s + h.amount, 0);
      const target = Math.max(1, g.baseAmount * g.installments);
      const pct = Math.min(100, (real / target) * 100);
      const histHtml = (g.history || []).map((h) => (
        '<div class="history-row">' +
          '<span>' + h.note + ' — <strong>' + fmtBRL(h.amount) + '</strong></span>' +
          '<button class="btn btn-danger" style="padding:4px 8px;font-size:0.8rem" onclick="deleteHistoryEntry(' + g.id + ', ' + h.id + ')">✕</button>' +
        '</div>'
      )).join('');
      return (
        '<div class="goal-card">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
            '<div>' +
              '<strong>' + g.name + '</strong>' +
              '<div style="font-size:0.85rem;color:var(--muted)">Base: ' + fmtBRL(g.baseAmount) + ' × ' + g.installments + 'x (Alvo: ' + fmtBRL(target) + ')</div>' +
            '</div>' +
            '<button class="btn btn-danger" onclick="deleteGoal(' + g.id + ')">Excluir</button>' +
          '</div>' +
          '<div class="progress-track"><div class="progress-fill" style="width:' + pct.toFixed(1) + '%"></div></div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
            '<span>Acumulado real: <strong>' + fmtBRL(real) + '</strong> (' + pct.toFixed(0) + '%)</span>' +
            '<button class="btn btn-primary" onclick="openDepositModal(' + g.id + ')">+ Registrar Depósito</button>' +
          '</div>' +
          (histHtml ? '<div class="history-box">' + histHtml + '</div>' : '') +
        '</div>'
      );
    }).join('');
  }
  drawDepositsCanvas();
}

function renderAll() {
  renderExpenses();
  renderSalary();
  renderDeposits();
}

function openSettings() {
  document.getElementById('cfg-pin-enabled').checked = !!state.pinEnabled;
  document.getElementById('cfg-pin-new').value = '';
  document.getElementById('cfg-last-backup').textContent = state.lastBackup || 'Nunca realizado';
  document.getElementById('settings-modal').classList.remove('hidden');
}

function savePinConfig() {
  const enabled = document.getElementById('cfg-pin-enabled').checked;
  const newPin = document.getElementById('cfg-pin-new').value.trim();

  if (enabled) {
    if (newPin && !/^\d{4}$/.test(newPin)) {
      showToast('Digite um PIN numérico de 4 dígitos.');
      return;
    }
    if (newPin) {
      state.pinHash = hashPin(newPin);
    } else if (!state.pinHash) {
      showToast('Informe um PIN de 4 dígitos para ativar.');
      return;
    }
    state.pinEnabled = true;
  } else {
    state.pinEnabled = false;
  }
  saveState();
  showToast('Configurações de PIN salvas!');
}

function exportBackup() {
  state.lastBackup = new Date().toLocaleString('pt-BR');
  saveState();
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'caderneta-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  document.getElementById('cfg-last-backup').textContent = state.lastBackup;
  showToast('Backup JSON exportado!');
}

function importBackup(ev) {
  const file = ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      state = Object.assign(cloneDefaults(), parsed);
      saveState();
      renderAll();
      document.getElementById('settings-modal').classList.add('hidden');
      showToast('Backup restaurado com sucesso!');
    } catch (e) {
      showToast('Arquivo de backup inválido.');
    }
  };
  reader.readAsText(file);
}

setTimeout(closeSplash, 2500);

document.addEventListener('DOMContentLoaded', () => {
  try {
    runSplashCanvas();
    openPinLockIfNeeded();

    document.getElementById('income-15').addEventListener('input', (e) => {
      state.income15 = parseFloat(e.target.value) || 0;
      saveState();
      renderExpenses();
      renderDeposits();
    });
    document.getElementById('income-30').addEventListener('input', (e) => {
      state.income30 = parseFloat(e.target.value) || 0;
      saveState();
      renderExpenses();
      renderDeposits();
    });

    ['sal-current', 'sal-pct', 'sal-min-cur', 'sal-min-next'].forEach((id) => {
      document.getElementById(id).addEventListener('input', () => {
        state.salaryCurrent = parseFloat(document.getElementById('sal-current').value) || 0;
        state.adjustmentPct = parseFloat(document.getElementById('sal-pct').value) || 0;
        state.salaryMinCurrent = parseFloat(document.getElementById('sal-min-cur').value) || 0;
        state.salaryMinNext = parseFloat(document.getElementById('sal-min-next').value) || 0;
        saveState();
        calcSalary();
      });
    });

    document.getElementById('monthly-rule').addEventListener('input', (e) => {
      state.monthlyRule = parseFloat(e.target.value) || 0;
      saveState();
      renderDeposits();
    });
    document.getElementById('inst-count').addEventListener('input', (e) => {
      state.installments = Math.max(1, parseInt(e.target.value, 10) || 1);
      saveState();
      renderDeposits();
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      document.getElementById('install-banner').classList.remove('hidden');
    });

    document.getElementById('install-btn').addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      document.getElementById('install-banner').classList.add('hidden');
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
    }

    renderAll();
  } catch (err) {
    closeSplash();
  }
});
