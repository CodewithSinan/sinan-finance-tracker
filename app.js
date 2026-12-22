import { firebaseConfig, ALLOWED_EMAIL, isFirebaseConfigured } from './firebase-config.js';

const STORAGE_KEY = 'nila-finance-data-v1';
const DEFAULT_DATA = { transactions: [], budgets: {}, goals: [] };
const FIREBASE_VERSION = '13.5.1';
const colors = ['#16766a', '#d99835', '#7b6cc8', '#d45a48', '#568ac4', '#719e5b', '#aa718c', '#6f7f77'];
const expenseCategories = ['Food', 'Home & Bills', 'Travel', 'Health', 'Education', 'Personal', 'Entertainment', 'Financial', 'Other'];
const incomeCategories = ['Salary / Stipend', 'Freelance / Part-time', 'Business', 'Interest / Dividend', 'Refund', 'Gift', 'Other Income'];
const transferCategories = ['Savings', 'Investment', 'Cash ↔ Bank', 'Credit card payment', 'Other transfer'];

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const localToday = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now - offset).toISOString().slice(0, 10);
};
const currentMonth = () => localToday().slice(0, 7);
const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));
const escapeHtml = (value) => String(value).replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
const typeLabel = (type) => ({ income: 'Income', expense: 'Expense', transfer: 'Transfer' }[type]);
const icon = (type) => ({ income: '↓', expense: '↑', transfer: '⇄' }[type]);
const categoryName = (category) => category;
const monthName = (monthValue) => new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(new Date(`${monthValue}-01T12:00:00`));
const dateName = (dateValue) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${dateValue}T12:00:00`));
let toastTimer;

// Cloud sync state (Firebase Auth + Cloud Firestore)
let cloudMode = false;
let fbAuth = null;
let fbDb = null;
let fbAuthMod = null;
let fbStoreMod = null;
let currentUser = null;
let unsubscribers = [];
const syncFlags = { txPending: false, goalsPending: false, budgetsPending: false, fromCache: false };

function readLocalData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.transactions) && Array.isArray(saved.goals)) {
      return { ...DEFAULT_DATA, ...saved, budgets: saved.budgets && typeof saved.budgets === 'object' ? saved.budgets : {} };
    }
  } catch (_) { /* Start fresh if a saved value cannot be read. */ }
  return structuredClone(DEFAULT_DATA);
}
let data = isFirebaseConfigured() ? structuredClone(DEFAULT_DATA) : readLocalData();
function saveLocal() { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
function save() {
  if (!cloudMode) saveLocal();
}
function updateSyncBadge(forcedState) {
  const badge = $('#syncBadge');
  const label = $('#syncText');
  if (!badge || !label) return;
  if (!cloudMode || !currentUser) {
    badge.classList.add('hidden');
    return;
  }
  badge.classList.remove('hidden', 'syncing', 'offline');
  if (forcedState === 'offline' || !navigator.onLine) {
    badge.classList.add('offline');
    label.textContent = 'Offline';
  } else if (forcedState === 'syncing' || syncFlags.txPending || syncFlags.goalsPending || syncFlags.budgetsPending) {
    badge.classList.add('syncing');
    label.textContent = 'Syncing…';
  } else if (syncFlags.fromCache && !navigator.onLine) {
    badge.classList.add('offline');
    label.textContent = 'Offline';
  } else {
    label.textContent = 'Synced';
  }
}
function updateCloudSyncBox() {
  const text = $('#cloudSyncStatusText');
  if (!text) return;
  if (!isFirebaseConfigured()) {
    text.innerHTML = 'Running in <strong>local-only mode</strong>. Add your Firebase config in <code>firebase-config.js</code> to enable Email/Password login and phone ↔ laptop sync.';
  } else if (currentUser) {
    text.innerHTML = `Connected as <strong>${escapeHtml(currentUser.email || 'your account')}</strong>. Entries, budgets, and goals sync automatically across your phone and laptop (and queue offline).`;
  } else {
    text.textContent = 'Sign in to sync your data across devices.';
  }
}
function setAuthUI(state) {
  const loading = $('#authLoading');
  const screen = $('#authScreen');
  const signOutBtn = $('#signOutButton');
  if (state === 'loading') {
    document.body.classList.add('auth-locked');
    loading?.classList.remove('hidden');
    screen?.classList.add('hidden');
    signOutBtn?.classList.add('hidden');
  } else if (state === 'signed-out') {
    document.body.classList.add('auth-locked');
    loading?.classList.add('hidden');
    screen?.classList.remove('hidden');
    signOutBtn?.classList.add('hidden');
  } else {
    document.body.classList.remove('auth-locked');
    loading?.classList.add('hidden');
    screen?.classList.add('hidden');
    if (cloudMode && currentUser) signOutBtn?.classList.remove('hidden');
    else signOutBtn?.classList.add('hidden');
  }
  updateSyncBadge();
  updateCloudSyncBox();
}
function userCollection(name) { return fbStoreMod.collection(fbDb, 'users', currentUser.uid, name); }
function userDoc(collectionName, id) { return fbStoreMod.doc(fbDb, 'users', currentUser.uid, collectionName, id); }
function budgetsDocRef() { return fbStoreMod.doc(fbDb, 'users', currentUser.uid, 'meta', 'budgets'); }
function authErrorMessage(error) {
  const code = error?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') return 'Invalid email or password.';
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a moment and try again.';
  if (code === 'auth/network-request-failed') return 'Network error. Check your internet connection.';
  return error?.message || 'Sign in failed. Please try again.';
}
function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}
  function uuid() { return `${Date.now()}-${Math.random().toString(16).slice(2)}`; }
  function getCategories(type) { return type === 'income' ? incomeCategories : type === 'transfer' ? transferCategories : expenseCategories; }
  function updateCategoryOptions() {
    const select = $('#entryCategory');
    const oldValue = select.value;
    const categories = getCategories($('#entryType').value);
    select.innerHTML = categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(categoryName(category))}</option>`).join('');
    if (categories.includes(oldValue)) select.value = oldValue;
  }
  function getMonthTransactions(month) { return data.transactions.filter((transaction) => transaction.date.startsWith(month)); }
  function calculateMonth(month) {
    return getMonthTransactions(month).reduce((totals, transaction) => {
      totals[transaction.type] += Number(transaction.amount);
      return totals;
    }, { income: 0, expense: 0, transfer: 0 });
  }
  function setDashboardMonth(month) {
    $('#dashboardMonth').value = month;
    $('#transactionMonth').value = month;
    $('#budgetMonth').value = month;
    $('#reportMonth').value = month;
  }
  function getBudgetAlerts(month) {
    const budgets = data.budgets?.[month] || {};
    const spentByCategory = getMonthTransactions(month)
      .filter((item) => item.type === 'expense')
      .reduce((totals, item) => {
        totals[item.category] = (totals[item.category] || 0) + Number(item.amount);
        return totals;
      }, {});
    return Object.entries(budgets)
      .map(([category, budget]) => ({ category, budget: Number(budget), spent: spentByCategory[category] || 0 }))
      .filter((item) => item.budget > 0 && item.spent >= item.budget)
      .sort((a, b) => (b.spent - b.budget) - (a.spent - a.budget));
  }
  function budgetAlertText(alert) {
    return alert.spent > alert.budget
      ? `${categoryName(alert.category)} is ${money(alert.spent - alert.budget)} over its ${money(alert.budget)} budget.`
      : `${categoryName(alert.category)} has reached its ${money(alert.budget)} budget.`;
  }
  function renderBudgetAlerts(month) {
    const container = $('#budgetAlerts');
    const alerts = getBudgetAlerts(month);
    if (!alerts.length) {
      container.classList.add('hidden');
      container.innerHTML = '';
      return;
    }
    container.classList.remove('hidden');
    container.innerHTML = `<div class="budget-alert-title"><span>!</span><div><h2>Budget alert${alerts.length > 1 ? 's' : ''}</h2><p>Review the categories that have reached their monthly limit.</p></div></div><ul>${alerts.map((alert) => `<li class="${alert.spent > alert.budget ? 'over' : ''}"><strong>${escapeHtml(categoryName(alert.category))}</strong><span>${escapeHtml(budgetAlertText(alert))}</span></li>`).join('')}</ul>`;
  }
  function renderDashboard() {
    const month = $('#dashboardMonth').value || currentMonth();
    const totals = calculateMonth(month);
    const entries = getMonthTransactions(month);
    $('#dashboardSubtitle').textContent = `${monthName(month)} · Your income and expenses at a glance.`;
    $('#incomeTotal').textContent = money(totals.income);
    $('#expenseTotal').textContent = money(totals.expense);
    $('#balanceTotal').textContent = money(totals.income - totals.expense);
    $('#incomeCount').textContent = `${entries.filter((item) => item.type === 'income').length} entries`;
    $('#expenseCount').textContent = `${entries.filter((item) => item.type === 'expense').length} entries`;
    const savingsRate = totals.income ? Math.round(((totals.income - totals.expense) / totals.income) * 100) : 0;
    $('#savingsRate').textContent = `${savingsRate}% of income`;
    renderBudgetAlerts(month);
    renderMonthlyChart(month);
    renderDonut(entries.filter((item) => item.type === 'expense'));
    renderRecent(entries);
  }
  function renderMonthlyChart(selectedMonth) {
    const [year, month] = selectedMonth.split('-').map(Number);
    const months = Array.from({ length: 6 }, (_, index) => {
      const d = new Date(year, month - 1 - (5 - index), 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
    const dataPoints = months.map((month) => ({ month, ...calculateMonth(month) }));
    const max = Math.max(1, ...dataPoints.flatMap((point) => [point.income, point.expense]));
    $('#monthlyChart').innerHTML = dataPoints.map((point) => {
      const label = new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(new Date(`${point.month}-01T12:00:00`));
      return `<div class="bar-group"><span class="bar bar-income bar-tooltip" data-tooltip="Income: ${money(point.income)}" style="height:${Math.max(2, point.income / max * 100)}%"></span><span class="bar bar-expense bar-tooltip" data-tooltip="Expenses: ${money(point.expense)}" style="height:${Math.max(2, point.expense / max * 100)}%"></span><span class="bar-label">${label}</span></div>`;
    }).join('');
  }
  function renderDonut(expenses) {
    const categoryAmounts = expenses.reduce((result, item) => {
      result[item.category] = (result[item.category] || 0) + Number(item.amount);
      return result;
    }, {});
    const items = Object.entries(categoryAmounts).sort((a, b) => b[1] - a[1]);
    const total = items.reduce((sum, [, amount]) => sum + amount, 0);
    const donut = $('#expenseDonut');
    $('#donutCenter').innerHTML = `${money(total)}<small>expenses</small>`;
    if (!total) {
      donut.style.background = '#e8eeea';
      $('#categoryLegend').innerHTML = '<li class="legend-empty">Add expenses to see the category split here.</li>';
      return;
    }
    let cursor = 0;
    const slices = items.map(([category, amount], index) => {
      const start = cursor;
      cursor += (amount / total) * 100;
      return `${colors[index % colors.length]} ${start}% ${cursor}%`;
    });
    donut.style.background = `conic-gradient(${slices.join(', ')})`;
    $('#categoryLegend').innerHTML = items.slice(0, 5).map(([category, amount], index) => `<li><span class="legend-label"><i class="legend-dot" style="background:${colors[index % colors.length]}"></i>${escapeHtml(categoryName(category))}</span><strong>${Math.round((amount / total) * 100)}%</strong></li>`).join('');
  }
  function renderRecent(entries) {
    const list = $('#recentTransactions');
    const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 5);
    if (!sorted.length) {
      list.innerHTML = '<p class="empty-state">No entries this month yet. Use the form above to add your first one.</p>';
      return;
    }
    list.innerHTML = sorted.map((item) => transactionRow(item)).join('');
  }
  function transactionRow(item) {
    const sign = item.type === 'income' ? '+' : item.type === 'expense' ? '−' : '↔';
    return `<article class="transaction-row"><span class="transaction-icon ${item.type}">${icon(item.type)}</span><div><span class="transaction-name">${escapeHtml(item.description)}</span><span class="transaction-meta">${dateName(item.date)} · ${escapeHtml(categoryName(item.category))}</span></div><span class="transaction-meta transaction-meta-account">${escapeHtml(item.account)}</span><strong class="transaction-amount ${item.type}">${sign}${money(item.amount)}</strong></article>`;
  }
  function renderTransactions() {
    const month = $('#transactionMonth').value;
    const type = $('#transactionTypeFilter').value;
    const query = $('#transactionSearch').value.trim().toLocaleLowerCase();
    const entries = data.transactions.filter((item) => (!month || item.date.startsWith(month)) && (type === 'all' || item.type === type) && (!query || `${item.description} ${item.category}`.toLocaleLowerCase().includes(query))).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    $('#transactionsTable').innerHTML = entries.map((item) => `<tr><td>${dateName(item.date)}</td><td><strong>${escapeHtml(item.description)}</strong><small class="transaction-meta">${escapeHtml(item.account)}</small></td><td>${escapeHtml(categoryName(item.category))}</td><td><span class="type-pill ${item.type}">${typeLabel(item.type)}</span></td><td class="amount-cell ${item.type}">${item.type === 'income' ? '+' : item.type === 'expense' ? '−' : '↔'}${money(item.amount)}</td><td><button class="delete-button" data-delete-id="${item.id}">Delete</button></td></tr>`).join('');
    $('#transactionsEmpty').classList.toggle('hidden', entries.length > 0);
  }
  function getBudgetKey() { return $('#budgetMonth').value || currentMonth(); }
  function renderBudgets() {
    const month = getBudgetKey();
    const totals = calculateMonth(month);
    const spendByCategory = getMonthTransactions(month).filter((item) => item.type === 'expense').reduce((output, item) => ({ ...output, [item.category]: (output[item.category] || 0) + Number(item.amount) }), {});
    $('#budgetGrid').innerHTML = expenseCategories.map((category) => {
      const budget = Number(data.budgets?.[month]?.[category] || 0);
      const spent = spendByCategory[category] || 0;
      const percent = budget ? Math.min(100, spent / budget * 100) : 0;
      const over = budget > 0 && spent > budget;
      const limitReached = budget > 0 && spent === budget;
      return `<article class="card budget-card"><h2>${escapeHtml(categoryName(category))}</h2><label class="budget-input"><span>₹</span><input type="number" min="0" step="100" value="${budget || ''}" placeholder="Monthly budget" data-budget-category="${escapeHtml(category)}" /></label><div class="budget-progress ${over ? 'over' : limitReached ? 'limit' : ''}"><span style="width:${percent}%"></span></div><div class="budget-meta"><span>Spent: ${money(spent)}</span><span>${budget ? `Limit: ${money(budget)}` : 'No limit set'}</span></div></article>`;
    }).join('');
  }
  function renderGoals() {
    const grid = $('#goalsGrid');
    grid.innerHTML = data.goals.map((goal) => {
      const percent = Math.min(100, Number(goal.current) / Number(goal.target) * 100 || 0);
      return `<article class="goal-card"><h3>${escapeHtml(goal.name)}</h3><div class="budget-progress"><span style="width:${percent}%"></span></div><div class="goal-total"><span>${money(goal.current)} saved</span><strong>${Math.round(percent)}%</strong></div><div class="goal-total"><span>Target</span><strong>${money(goal.target)}</strong></div><div class="goal-actions"><button data-edit-goal="${goal.id}">Edit</button><button data-delete-goal="${goal.id}">Delete</button></div></article>`;
    }).join('');
    $('#goalsEmpty').classList.toggle('hidden', data.goals.length > 0);
  }
  function renderReports() {
    const month = $('#reportMonth').value || currentMonth();
    $('#reportMonthHeading').textContent = `${monthName(month)} financial report`;
  }
  function renderAll() { renderDashboard(); renderTransactions(); renderBudgets(); renderGoals(); renderReports(); }
  function showPage(hash) {
    const pageId = ['dashboard', 'transactions', 'plan', 'reports'].includes(hash.replace('#', '')) ? hash.replace('#', '') : 'dashboard';
    $$('.page').forEach((page) => page.classList.toggle('active', page.id === pageId));
    $$('.nav-link').forEach((link) => link.classList.toggle('active', link.getAttribute('href') === `#${pageId}`));
    $('.nav').classList.remove('open');
    renderAll();
  }
  function buildMonthlyReport(month) {
    const entries = getMonthTransactions(month).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
    const totals = calculateMonth(month);
    const expenseTotals = entries.filter((item) => item.type === 'expense').reduce((result, item) => {
      result[item.category] = (result[item.category] || 0) + Number(item.amount);
      return result;
    }, {});
    const budgets = data.budgets?.[month] || {};
    const budgetCategories = [...new Set([...Object.keys(expenseTotals), ...Object.keys(budgets)])].sort();
    const categoryRows = budgetCategories.length ? budgetCategories.map((category) => {
      const spent = expenseTotals[category] || 0;
      const budget = Number(budgets[category] || 0);
      const status = budget ? (spent > budget ? 'Over budget' : spent === budget ? 'Limit reached' : 'Within budget') : 'No budget set';
      return `<tr><td>${escapeHtml(categoryName(category))}</td><td>${money(spent)}</td><td>${budget ? money(budget) : '—'}</td><td>${status}</td></tr>`;
    }).join('') : '<tr><td colspan="4" class="empty-row">No expense categories for this month.</td></tr>';
    const transactionRows = entries.length ? entries.map((entry) => `<tr><td>${dateName(entry.date)}</td><td>${escapeHtml(entry.description)}</td><td>${escapeHtml(categoryName(entry.category))}</td><td>${typeLabel(entry.type)}</td><td>${escapeHtml(entry.account)}</td><td class="amount ${entry.type}">${entry.type === 'income' ? '+' : entry.type === 'expense' ? '−' : '↔'}${money(entry.amount)}</td></tr>`).join('') : '<tr><td colspan="6" class="empty-row">No entries recorded for this month.</td></tr>';
    const photoUrl = new URL('assets/icon-192.png', window.location.href).href;
    return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Sinan Financial Report - ${month}</title><style>
      @page { size: A4; margin: 13mm; } * { box-sizing: border-box; } body { margin: 0; color: #18332e; font-family: Arial, Helvetica, sans-serif; font-size: 10pt; } .report-header { display:flex; justify-content:space-between; align-items:center; gap:18px; padding-bottom:13px; border-bottom:3px solid #16766a; } .identity { display:flex; align-items:center; gap:11px; } .photo { width:43px; height:43px; object-fit:cover; border-radius:50%; } h1 { margin:0; font-family:Georgia,serif; font-size:22pt; } .identity p, .report-header > div > p { margin:3px 0 0; color:#5d716b; font-size:9pt; } .month { color:#16766a; font-weight:bold; text-align:right; } .stats { display:grid; grid-template-columns:repeat(3,1fr); gap:9px; margin:17px 0; } .stat { padding:11px; background:#f3f8f5; border:1px solid #dce9e1; border-radius:5px; } .stat span { display:block; color:#64756f; font-size:8pt; text-transform:uppercase; letter-spacing:.04em; } .stat strong { display:block; margin-top:4px; font-size:16pt; } h2 { margin:18px 0 7px; font-size:12pt; } table { width:100%; border-collapse:collapse; margin-bottom:15px; } th { padding:7px 6px; color:#fff; background:#173d36; font-size:8pt; text-align:left; } td { padding:7px 6px; border-bottom:1px solid #dce5df; vertical-align:top; } tr:nth-child(even) td { background:#fafcfb; } .amount { text-align:right; font-weight:bold; } .income { color:#217b4d; } .expense { color:#bf4e3e; } .transfer { color:#4d6fa8; } .empty-row { color:#62716c; font-style:italic; text-align:center; } footer { margin-top:20px; padding-top:7px; color:#687872; border-top:1px solid #dce5df; font-size:8pt; text-align:center; } @media print { body { -webkit-print-color-adjust:exact; print-color-adjust:exact; } }
    </style></head><body><header class="report-header"><div class="identity"><img class="photo" src="${photoUrl}" alt="Sinan"><div><h1>Sinan Financial Tracker</h1><p>Monthly financial report</p></div></div><div class="month">${monthName(month)}<p>Generated ${new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date())}</p></div></header><section class="stats"><div class="stat"><span>Total income</span><strong class="income">${money(totals.income)}</strong></div><div class="stat"><span>Total expenses</span><strong class="expense">${money(totals.expense)}</strong></div><div class="stat"><span>Balance / savings</span><strong>${money(totals.income - totals.expense)}</strong></div></section><h2>Expense categories and budget status</h2><table><thead><tr><th>Category</th><th>Spent</th><th>Budget</th><th>Status</th></tr></thead><tbody>${categoryRows}</tbody></table><h2>All entries</h2><table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Type</th><th>Payment method</th><th style="text-align:right">Amount</th></tr></thead><tbody>${transactionRows}</tbody></table><footer>Created with Sinan Financial Tracker · ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} in this report</footer></body></html>`;
  }
  function downloadMonthlyReport() {
    const month = $('#reportMonth').value || currentMonth();
    const reportWindow = window.open('', '_blank');
    if (!reportWindow) {
      showToast('Your browser blocked the report window. Allow pop-ups and try again.');
      return;
    }
    reportWindow.document.open();
    reportWindow.document.write(buildMonthlyReport(month));
    reportWindow.document.close();
    let printed = false;
    const triggerPrint = () => {
      if (printed || reportWindow.closed) return;
      printed = true;
      reportWindow.focus();
      reportWindow.print();
    };
    reportWindow.addEventListener('load', triggerPrint, { once: true });
    if (reportWindow.document.readyState === 'complete') {
      setTimeout(triggerPrint, 250);
    } else {
      setTimeout(triggerPrint, 1200);
    }
  }
  function exportBackup() {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      transactions: data.transactions,
      budgets: data.budgets,
      goals: data.goals,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sinan-finance-backup-${localToday()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Backup exported successfully.');
  }
  function isValidBackup(parsed) {
    return Boolean(
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray(parsed.transactions) &&
      Array.isArray(parsed.goals) &&
      (!parsed.budgets || (typeof parsed.budgets === 'object' && !Array.isArray(parsed.budgets)))
    );
  }
  function normalizeTransaction(item) {
    const allowedTypes = ['income', 'expense', 'transfer'];
    const amount = Number(item?.amount);
    if (!item || typeof item !== 'object' || !allowedTypes.includes(item.type) || !Number.isFinite(amount) || amount <= 0) return null;
    if (typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) return null;
    const description = String(item.description || '').trim();
    const category = String(item.category || '').trim();
    if (!description || !category) return null;
    return {
      id: typeof item.id === 'string' && item.id ? item.id : uuid(),
      date: item.date,
      type: item.type,
      category,
      description,
      amount,
      account: String(item.account || 'Other').trim() || 'Other',
      createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now(),
    };
  }
  function normalizeGoal(item) {
    const target = Number(item?.target);
    const current = Number(item?.current ?? 0);
    const name = String(item?.name || '').trim();
    if (!item || typeof item !== 'object' || !name || !Number.isFinite(target) || target <= 0 || !Number.isFinite(current) || current < 0) return null;
    return {
      id: typeof item.id === 'string' && item.id ? item.id : uuid(),
      name,
      target,
      current,
    };
  }
  function normalizeBudgets(budgets) {
    if (!budgets || typeof budgets !== 'object' || Array.isArray(budgets)) return {};
    const cleaned = {};
    for (const [month, categories] of Object.entries(budgets)) {
      if (!/^\d{4}-\d{2}$/.test(month) || !categories || typeof categories !== 'object' || Array.isArray(categories)) continue;
      cleaned[month] = {};
      for (const [category, limit] of Object.entries(categories)) {
        const value = Number(limit);
        if (Number.isFinite(value) && value >= 0) cleaned[month][category] = value;
      }
    }
    return cleaned;
  }
  function importBackup(event) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!isValidBackup(parsed)) {
          showToast('Invalid backup file format.');
          return;
        }
        const transactions = parsed.transactions.map(normalizeTransaction).filter(Boolean);
        const goals = parsed.goals.map(normalizeGoal).filter(Boolean);
        const budgets = normalizeBudgets(parsed.budgets);
        const hasExisting = data.transactions.length || data.goals.length || Object.keys(data.budgets || {}).length;
        if (hasExisting && !confirm(`Replace current data with ${transactions.length} entries and ${goals.length} goals from this backup?`)) {
          return;
        }
        if (cloudMode && currentUser) {
          updateSyncBadge('syncing');
          const ops = [];
          data.transactions.forEach((item) => ops.push((batch) => batch.delete(userDoc('transactions', item.id))));
          data.goals.forEach((item) => ops.push((batch) => batch.delete(userDoc('goals', item.id))));
          transactions.forEach((item) => ops.push((batch) => batch.set(userDoc('transactions', item.id), item)));
          goals.forEach((item) => ops.push((batch) => batch.set(userDoc('goals', item.id), item)));
          ops.push((batch) => batch.set(budgetsDocRef(), { months: budgets }));
          await commitBatched(ops);
          showToast(`Backup synced to cloud: ${transactions.length} entries, ${goals.length} goals.`);
        } else {
          data = { transactions, budgets, goals };
          save();
          renderAll();
          showToast(`Backup restored: ${transactions.length} entries, ${goals.length} goals.`);
        }
      } catch (_) {
        showToast('Could not read backup file. Make sure it is valid JSON.');
      } finally {
        input.value = '';
      }
    };
    reader.onerror = () => {
      showToast('Could not read the selected file.');
      input.value = '';
    };
    reader.readAsText(file);
  }
  function openGoal(id) {
    const goal = data.goals.find((item) => item.id === id);
    $('#goalDialogTitle').textContent = goal ? 'Edit goal' : 'New goal';
    $('#goalId').value = goal?.id || '';
    $('#goalName').value = goal?.name || '';
    $('#goalTarget').value = goal?.target || '';
    $('#goalCurrent').value = goal?.current || 0;
    $('#goalDialog').showModal();
  }
  function addTransaction(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const amount = Number(form.amount.value);
    const description = form.description.value.trim();
    const formMessage = $('#formMessage');
    if (!Number.isFinite(amount) || amount <= 0) {
      formMessage.classList.add('error');
      formMessage.textContent = 'Please enter a valid amount greater than 0.';
      return;
    }
    if (!description) {
      formMessage.classList.add('error');
      formMessage.textContent = 'Please enter a description.';
      return;
    }
    formMessage.classList.remove('error');
    const transaction = { id: uuid(), date: form.date.value, type: form.type.value, category: form.category.value, description, amount, account: form.account.value, createdAt: Date.now() };
    if (cloudMode && currentUser) {
      updateSyncBadge('syncing');
      fbStoreMod.setDoc(userDoc('transactions', transaction.id), transaction).catch(() => showToast('Could not sync entry. Will retry when online.'));
    } else {
      data.transactions.push(transaction);
      save();
      renderAll();
    }
    form.reset();
    $('#entryDate').value = localToday();
    $('#entryType').value = 'expense';
    updateCategoryOptions();
    formMessage.textContent = 'Entry added successfully.';
    setTimeout(() => { formMessage.textContent = ''; }, 2500);
    if (transaction.type === 'expense') {
      const budgetAlert = getBudgetAlerts(transaction.date.slice(0, 7)).find((item) => item.category === transaction.category);
      if (budgetAlert) showToast(`Budget alert: ${budgetAlertText(budgetAlert)}`);
    }
  }
  function setupEvents() {
    window.addEventListener('hashchange', () => showPage(location.hash));
    $('#menuButton').addEventListener('click', () => $('.nav').classList.toggle('open'));
    $('#entryType').addEventListener('change', updateCategoryOptions);
    $('#transactionForm').addEventListener('submit', addTransaction);
    ['dashboardMonth', 'transactionMonth', 'budgetMonth', 'reportMonth'].forEach((id) => $(`#${id}`).addEventListener('change', (event) => {
      setDashboardMonth(event.target.value);
      renderAll();
    }));
    ['transactionTypeFilter', 'transactionSearch'].forEach((id) => $(`#${id}`).addEventListener('input', renderTransactions));
    $('#transactionsTable').addEventListener('click', (event) => {
      const button = event.target.closest('[data-delete-id]');
      if (!button || !confirm('Delete this entry?')) return;
      const id = button.dataset.deleteId;
      if (cloudMode && currentUser) {
        updateSyncBadge('syncing');
        fbStoreMod.deleteDoc(userDoc('transactions', id)).catch(() => showToast('Could not delete entry from cloud.'));
      } else {
        data.transactions = data.transactions.filter((item) => item.id !== id);
        save(); renderAll();
      }
      showToast('Entry deleted.');
    });
    $('#budgetGrid').addEventListener('change', (event) => {
      const input = event.target.closest('[data-budget-category]');
      if (!input) return;
      const month = getBudgetKey();
      const category = input.dataset.budgetCategory;
      const value = Math.max(0, Number(input.value) || 0);
      if (cloudMode && currentUser) {
        updateSyncBadge('syncing');
        data.budgets[month] ||= {};
        data.budgets[month][category] = value;
        fbStoreMod.setDoc(budgetsDocRef(), { months: { [month]: { [category]: value } } }, { merge: true })
          .catch(() => showToast('Could not sync budget. Will retry when online.'));
      } else {
        data.budgets[month] ||= {};
        data.budgets[month][category] = value;
        save(); renderAll();
      }
      const updatedAlert = getBudgetAlerts(month).find((item) => item.category === category);
      showToast(updatedAlert ? `Budget alert: ${budgetAlertText(updatedAlert)}` : 'Budget saved.');
    });
    $('#addGoalButton').addEventListener('click', () => openGoal());
    $('#goalsGrid').addEventListener('click', (event) => {
      const edit = event.target.closest('[data-edit-goal]');
      const remove = event.target.closest('[data-delete-goal]');
      if (edit) openGoal(edit.dataset.editGoal);
      if (remove && confirm('Delete this goal?')) {
        const id = remove.dataset.deleteGoal;
        if (cloudMode && currentUser) {
          updateSyncBadge('syncing');
          fbStoreMod.deleteDoc(userDoc('goals', id)).catch(() => showToast('Could not delete goal from cloud.'));
        } else {
          data.goals = data.goals.filter((item) => item.id !== id);
          save(); renderGoals();
        }
      }
    });
    $('#goalForm').addEventListener('submit', (event) => {
      event.preventDefault();
      const id = $('#goalId').value;
      const goal = { id: id || uuid(), name: $('#goalName').value.trim(), target: Number($('#goalTarget').value), current: Number($('#goalCurrent').value) };
      if (!goal.name || goal.target <= 0 || goal.current < 0) return;
      if (cloudMode && currentUser) {
        updateSyncBadge('syncing');
        fbStoreMod.setDoc(userDoc('goals', goal.id), goal).catch(() => showToast('Could not sync goal. Will retry when online.'));
      } else {
        data.goals = id ? data.goals.map((item) => item.id === id ? goal : item) : [...data.goals, goal];
        save(); renderGoals();
      }
      $('#goalDialog').close();
      showToast('Goal saved.');
    });
    $('#goalCancel').addEventListener('click', () => $('#goalDialog').close());
    $('#openTransactionPage').addEventListener('click', () => location.hash = '#transactions');
    $('#viewAllTransactions').addEventListener('click', () => location.hash = '#transactions');
    $('#openEntryForm').addEventListener('click', () => $('#entryDialog').showModal());
    $('#goToQuickEntry').addEventListener('click', () => { $('#entryDialog').close(); location.hash = '#dashboard'; setTimeout(() => $('#entryDescription').focus(), 150); });
    $('#downloadReport').addEventListener('click', downloadMonthlyReport);
    $('#exportBackup').addEventListener('click', exportBackup);
    $('#importBackup').addEventListener('change', importBackup);
    window.addEventListener('online', () => updateSyncBadge());
    window.addEventListener('offline', () => updateSyncBadge('offline'));
    $('#loginForm')?.addEventListener('submit', handleLogin);
    $('#forgotPasswordButton')?.addEventListener('click', handlePasswordReset);
    $('#signOutButton')?.addEventListener('click', handleSignOut);
    $('#importLocalDataButton')?.addEventListener('click', migrateLocalDataToCloud);
    $('#dismissLocalDataButton')?.addEventListener('click', dismissLocalMigration);
  }
  async function commitBatched(ops) {
    const CHUNK = 450;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = fbStoreMod.writeBatch(fbDb);
      ops.slice(i, i + CHUNK).forEach((fn) => fn(batch));
      await batch.commit();
    }
  }
  function stopCloudListeners() {
    unsubscribers.forEach((unsub) => unsub());
    unsubscribers = [];
  }
  function startCloudListeners() {
    stopCloudListeners();
    const txUnsub = fbStoreMod.onSnapshot(userCollection('transactions'), { includeMetadataChanges: true }, (snapshot) => {
      data.transactions = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      syncFlags.txPending = snapshot.metadata.hasPendingWrites;
      syncFlags.fromCache = snapshot.metadata.fromCache;
      updateSyncBadge();
      renderAll();
    }, () => {
      showToast('Cloud sync error while loading entries.');
    });
    const goalsUnsub = fbStoreMod.onSnapshot(userCollection('goals'), { includeMetadataChanges: true }, (snapshot) => {
      data.goals = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      syncFlags.goalsPending = snapshot.metadata.hasPendingWrites;
      updateSyncBadge();
      renderGoals();
    });
    const budgetsUnsub = fbStoreMod.onSnapshot(budgetsDocRef(), { includeMetadataChanges: true }, (snapshot) => {
      data.budgets = snapshot.exists() && snapshot.data()?.months ? snapshot.data().months : {};
      syncFlags.budgetsPending = snapshot.metadata.hasPendingWrites;
      updateSyncBadge();
      renderBudgets();
      renderDashboard();
    });
    unsubscribers = [txUnsub, goalsUnsub, budgetsUnsub];
  }
  function localMigrationFlagKey() {
    return currentUser ? `nila-finance-migrated-${currentUser.uid}` : '';
  }
  function checkLocalMigrationBanner() {
    const banner = $('#localMigrationBanner');
    if (!banner || !cloudMode || !currentUser) return;
    if (localStorage.getItem(localMigrationFlagKey()) === '1') {
      banner.classList.add('hidden');
      return;
    }
    const local = readLocalData();
    const txCount = local.transactions.length;
    const goalCount = local.goals.length;
    const budgetMonths = Object.keys(local.budgets || {}).length;
    if (!txCount && !goalCount && !budgetMonths) {
      banner.classList.add('hidden');
      return;
    }
    $('#localMigrationText').textContent = `Found ${txCount} entries, ${goalCount} goals, and ${budgetMonths} budget month(s) saved in this browser. Sync them to your cloud account?`;
    banner.classList.remove('hidden');
  }
  async function migrateLocalDataToCloud() {
    if (!cloudMode || !currentUser) return;
    const local = readLocalData();
    const transactions = local.transactions.map(normalizeTransaction).filter(Boolean);
    const goals = local.goals.map(normalizeGoal).filter(Boolean);
    const budgets = normalizeBudgets(local.budgets);
    const ops = [];
    transactions.forEach((item) => ops.push((batch) => batch.set(userDoc('transactions', item.id), item, { merge: true })));
    goals.forEach((item) => ops.push((batch) => batch.set(userDoc('goals', item.id), item, { merge: true })));
    if (Object.keys(budgets).length) ops.push((batch) => batch.set(budgetsDocRef(), { months: budgets }, { merge: true }));
    if (!ops.length) return;
    try {
      updateSyncBadge('syncing');
      await commitBatched(ops);
      localStorage.setItem(localMigrationFlagKey(), '1');
      $('#localMigrationBanner')?.classList.add('hidden');
      showToast(`Synced ${transactions.length} entries and ${goals.length} goals to cloud.`);
    } catch (_) {
      showToast('Could not sync local data right now. Try again when online.');
    }
  }
  function dismissLocalMigration() {
    if (currentUser) localStorage.setItem(localMigrationFlagKey(), '1');
    $('#localMigrationBanner')?.classList.add('hidden');
  }
  async function handleLogin(event) {
    event.preventDefault();
    if (!fbAuth || !fbAuthMod) return;
    const email = $('#loginEmail').value.trim();
    const password = $('#loginPassword').value;
    const errorEl = $('#loginError');
    const submitBtn = $('#loginSubmit');
    errorEl.textContent = '';
    if (ALLOWED_EMAIL && email.toLowerCase() !== ALLOWED_EMAIL.trim().toLowerCase()) {
      errorEl.textContent = 'This account is not authorized to access this tracker.';
      return;
    }
    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in…';
    try {
      await fbAuthMod.signInWithEmailAndPassword(fbAuth, email, password);
      $('#loginPassword').value = '';
    } catch (error) {
      errorEl.textContent = authErrorMessage(error);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign in';
    }
  }
  async function handlePasswordReset() {
    if (!fbAuth || !fbAuthMod) return;
    const email = $('#loginEmail').value.trim();
    const errorEl = $('#loginError');
    if (!email) {
      errorEl.textContent = 'Enter your email address first, then click Forgot password.';
      $('#loginEmail').focus();
      return;
    }
    try {
      await fbAuthMod.sendPasswordResetEmail(fbAuth, email);
      errorEl.textContent = '';
      showToast('Password reset email sent. Check your inbox.');
    } catch (error) {
      errorEl.textContent = authErrorMessage(error);
    }
  }
  async function handleSignOut() {
    if (!fbAuth || !fbAuthMod) return;
    stopCloudListeners();
    await fbAuthMod.signOut(fbAuth);
    showToast('Signed out.');
  }
  async function initCloud() {
    if (!isFirebaseConfigured()) {
      cloudMode = false;
      setAuthUI('local');
      return;
    }
    cloudMode = true;
    setAuthUI('loading');
    try {
      const [appMod, authMod, storeMod] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`),
      ]);
      fbAuthMod = authMod;
      fbStoreMod = storeMod;
      const app = appMod.initializeApp(firebaseConfig);
      fbAuth = authMod.getAuth(app);
      try {
        fbDb = storeMod.initializeFirestore(app, {
          localCache: storeMod.persistentLocalCache({ tabManager: storeMod.persistentMultipleTabManager() }),
        });
      } catch (_) {
        fbDb = storeMod.getFirestore(app);
      }
      authMod.onAuthStateChanged(fbAuth, async (user) => {
        if (user && ALLOWED_EMAIL && (user.email || '').toLowerCase() !== ALLOWED_EMAIL.trim().toLowerCase()) {
          await authMod.signOut(fbAuth);
          $('#loginError').textContent = 'This account is not authorized to access this tracker.';
          return;
        }
        currentUser = user;
        if (user) {
          setAuthUI('signed-in');
          startCloudListeners();
          checkLocalMigrationBanner();
        } else {
          stopCloudListeners();
          data = structuredClone(DEFAULT_DATA);
          renderAll();
          $('#localMigrationBanner')?.classList.add('hidden');
          setAuthUI('signed-out');
        }
      });
    } catch (_) {
      cloudMode = false;
      data = readLocalData();
      setAuthUI('local');
      showToast('Could not connect to cloud sync. Using local data.');
    }
  }
  let deferredInstallPrompt = null;
  function setupPWA() {
    const installButton = $('#installAppButton');
    if (installButton) {
      window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredInstallPrompt = event;
        installButton.classList.remove('hidden');
      });
      installButton.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          showToast('Installing Sinan Financial Tracker...');
        }
        deferredInstallPrompt = null;
        installButton.classList.add('hidden');
      });
      window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        installButton.classList.add('hidden');
        showToast('App installed successfully!');
      });
    }
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => { /* Ignore registration errors in restricted contexts. */ });
      });
    }
  }
  function init() {
    $('#entryDate').value = localToday();
    setDashboardMonth(currentMonth());
    updateCategoryOptions();
    setupEvents();
    setupPWA();
    showPage(location.hash || '#dashboard');
    initCloud();
  }
  init();
