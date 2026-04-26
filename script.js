// Configuration
let cashChartInstance = null;
let pieChartInstance = null;
let qrcodeInstance = null;
let globalCurrency = 'USD';
const SYMBOLS = { 'USD': '$', 'EUR': '€', 'GBP': '£', 'INR': '₹' };

function getSym() { return SYMBOLS[globalCurrency] || '$'; }

document.addEventListener('DOMContentLoaded', () => {
    checkAuthStatus();
    setupEventListeners();
    setupAudioFeedback();
});

function setupAudioFeedback() {
    document.body.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('.nav-item') || e.target.classList.contains('btn') || e.target.tagName === 'A') {
            playActionSound();
        }
    });
}

function playActionSound() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1000, ctx.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.1, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
        osc.start();
        osc.stop(ctx.currentTime + 0.1);
    } catch(e) {}
}

function setupEventListeners() {
    // Auth Toggles
    const prevent = (e) => e.preventDefault();
    document.getElementById('show-register').onclick = (e) => { prevent(e); switchAuthView('register-form'); };
    document.getElementById('show-login-from-reg').onclick = (e) => { prevent(e); switchAuthView('login-form'); };
    document.getElementById('show-forgot-pw').onclick = (e) => { prevent(e); switchAuthView('forgot-password-form'); };
    document.getElementById('show-login-from-forgot').onclick = (e) => { prevent(e); switchAuthView('login-form'); };
    document.getElementById('show-reset-pw').onclick = (e) => { prevent(e); switchAuthView('reset-password-form'); };
    document.getElementById('show-login-from-reset').onclick = (e) => { prevent(e); switchAuthView('login-form'); };

    // Auth Actions
    document.getElementById('do-login-btn').onclick = login;
    document.getElementById('do-reg-btn').onclick = register;
    document.getElementById('do-forgot-btn').onclick = forgotPassword;
    document.getElementById('do-reset-btn').onclick = resetPassword;
    document.getElementById('do-mfa-btn').onclick = verifyMFA;
    document.getElementById('logout-btn').onclick = logout;

    // Tabs
    const tabs = [
        {id: 'tab-dashboard', section: 'dashboard-section', title: ''},
        {id: 'tab-stress', section: 'stress-section', title: 'Stress Monitor'},
        {id: 'tab-alerts', section: 'alerts-section', title: 'Anomaly Alerts'},
        {id: 'tab-ai', section: 'ai-section', title: ''},
        {id: 'tab-models', section: 'models-section', title: 'ML Models'},
        {id: 'tab-goals', section: 'goals-section', title: 'Goals Tracker'},
        {id: 'tab-subscriptions', section: 'subscriptions-section', title: 'Subscriptions'},
        {id: 'tab-credit', section: 'credit-section', title: 'Credit Score'},
        {id: 'tab-export', section: 'export-section', title: 'Generate PDF Statement'},
        {id: 'tab-settings', section: 'settings-section', title: ''}
    ];

    tabs.forEach(t => {
        const el = document.getElementById(t.id);
        if(el) {
            el.onclick = () => {
                switchTab(t.section, t.id);
                if(t.title) document.getElementById('placeholder-title').textContent = t.title;
                if(t.id === 'tab-dashboard') loadDashboard();
            };
        }
    });

    // Data Actions
    document.getElementById('add-row-btn').onclick = () => { addRow('', '', ''); handleLiveInput(); };
    document.getElementById('table-body').addEventListener('input', handleLiveInput);

    // MFA & Integrations
    document.getElementById('start-mfa-btn').onclick = setupMFA;
    document.getElementById('confirm-mfa-btn').onclick = enableMFA;
    document.querySelectorAll('.link-acc-btn').forEach(btn => {
        btn.onclick = () => linkAccount(btn.dataset.provider, document.getElementById(btn.dataset.input).value);
    });

    // Chatbot
    document.getElementById('chat-send-btn').onclick = sendChat;
    document.getElementById('chat-input').onkeypress = (e) => { if (e.key === 'Enter') sendChat(); }

    // Interactivity
    if(document.getElementById('do-add-goal')) document.getElementById('do-add-goal').onclick = addGoal;
    if(document.getElementById('do-add-sub')) document.getElementById('do-add-sub').onclick = addSubscription;
    if(document.getElementById('do-export-btn')) {
        document.getElementById('do-export-btn').onclick = () => {
            const val = document.getElementById('export-month-select').value;
            window.location.href = `/api/export_pdf?period=${val}`;
        };
    }
}

function switchAuthView(id) {
    ['login-form', 'register-form', 'forgot-password-form', 'reset-password-form', 'mfa-verify-form'].forEach(v => {
        document.getElementById(v).style.display = 'none';
        document.querySelectorAll('.error-text, .success-text').forEach(el => el.textContent = '');
    });
    document.getElementById(id).style.display = 'block';
}

async function checkAuthStatus() {
    try {
        const res = await fetch('/api/status');
        const data = await res.json();
        if (data.status === 'authenticated') {
            globalCurrency = data.currency || 'USD';
            showApp(data.username, data.mfa_enabled);
        } else if (data.status === 'mfa_required') {
            switchAuthView('mfa-verify-form');
            document.getElementById('auth-main').style.display = 'flex';
            document.getElementById('app-main').style.display = 'none';
        } else {
            switchAuthView('login-form');
            document.getElementById('auth-main').style.display = 'flex';
            document.getElementById('app-main').style.display = 'none';
        }
    } catch (e) { }
}

function showApp(username, mfa_enabled) {
    document.getElementById('auth-main').style.display = 'none';
    document.getElementById('app-main').style.display = 'flex';
    document.getElementById('welcome-text').textContent = username;
    document.getElementById('avatar-initials').textContent = username.substring(0, 2).toUpperCase();

    if (mfa_enabled) {
        document.getElementById('mfa-setup-area').style.display = 'none';
        document.getElementById('mfa-enabled-msg').style.display = 'block';
    }

    fetch('/api/raw_data').then(r => r.json()).then(data => {
        const tbody = document.getElementById('table-body');
        tbody.innerHTML = '';
        if (data && data.length > 0) {
            const select = document.getElementById('export-month-select');
            if (select) {
                select.innerHTML = '<option value="all">All Available History</option>';
                const dates = [...new Set(data.map(d => d.Date))].filter(Boolean);
                dates.forEach(d => {
                    select.innerHTML += `<option value="${d}">${d}</option>`;
                });
            }
            data.forEach(row => addRow(row.Date, row.Income, row.Expenses));
            loadDashboard();
        } else {
            // No data implies initial state, add empty row
            addRow('', '', '');
            switchTab('dashboard-section', 'tab-dashboard');
        }
    });
    
    loadGoals();
    loadSubscriptions();
}

function switchTab(sectionId, tabId) {
    const allTabs = ['tab-dashboard', 'tab-settings', 'tab-ai', 'tab-stress', 'tab-alerts', 'tab-models', 'tab-goals', 'tab-subscriptions', 'tab-credit', 'tab-export'];
    allTabs.forEach(id => {
        const el = document.getElementById(id);
        if(el) el.classList.remove('active');
    });
    const tb = document.getElementById(tabId);
    if(tb) tb.classList.add('active');
    
    ['dashboard-section', 'settings-section', 'ai-section', 'stress-section', 'alerts-section', 'models-section', 'goals-section', 'subscriptions-section', 'credit-section', 'export-section'].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.style.display = 'none';
    });
    const sec = document.getElementById(sectionId);
    if(sec) sec.style.display = 'block';
}

// --- AUTH LOGIC ---
async function apiCall(endpoint, payload, errId, sucId = null) {
    const err = document.getElementById(errId); if (err) err.textContent = '';
    const suc = sucId ? document.getElementById(sucId) : null; if (suc) suc.textContent = '';
    const res = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok) {
        if (suc) suc.textContent = data.message || data.token || "Success";
        return { ok: true, data };
    } else {
        if (err) err.textContent = data.error || "Operation failed";
        return { ok: false, data };
    }
}

async function login() {
    const user = document.getElementById('login-user').value;
    const pass = document.getElementById('login-pass').value;
    if (!user || !pass) return document.getElementById('login-error').textContent = "Empty credentials";
    const result = await apiCall('/api/login', { username: user, password: pass }, 'login-error');
    if (result.ok) checkAuthStatus();
}

async function register() {
    const payload = {
        username: document.getElementById('reg-user').value,
        email: document.getElementById('reg-email').value,
        password: document.getElementById('reg-pass').value,
        currency: document.getElementById('reg-currency').value
    };
    if (!payload.username || !payload.password) return document.getElementById('reg-error').textContent = "Fill required fields";
    const result = await apiCall('/api/register', payload, 'reg-error', 'reg-success');
    if (result.ok) setTimeout(() => switchAuthView('login-form'), 1500);
}

async function forgotPassword() {
    const ident = document.getElementById('forgot-ident').value;
    if (!ident) return;
    const result = await apiCall('/api/forgot_password', { identifier: ident }, 'forgot-error', 'forgot-success');
    if (result.ok) document.getElementById('forgot-success').textContent = result.data.token;
}

async function resetPassword() {
    const t = document.getElementById('reset-token').value;
    const p = document.getElementById('reset-pass').value;
    const res = await apiCall('/api/reset_password', { token: t, new_password: p }, 'reset-error', 'reset-success');
    if (res.ok) setTimeout(() => switchAuthView('login-form'), 2000);
}

async function verifyMFA() {
    const code = document.getElementById('mfa-code-input').value;
    if (!code) return;
    const res = await apiCall('/api/mfa/verify', { code }, 'mfa-error');
    if (res.ok) checkAuthStatus();
}

async function logout() { await fetch('/api/logout', { method: 'POST' }); window.location.reload(); }

// --- SETTINGS (MFA & LINKS) ---
async function setupMFA() {
    const res = await fetch('/api/mfa/setup');
    const data = await res.json();
    if (res.ok) {
        document.getElementById('mfa-setup-area').style.display = 'none';
        document.getElementById('mfa-qr-area').style.display = 'flex';
        document.getElementById('mfa-secret-text').textContent = data.secret;
        if (qrcodeInstance) qrcodeInstance.clear();
        document.getElementById('qrcode').innerHTML = '';
        qrcodeInstance = new QRCode(document.getElementById("qrcode"), { text: data.uri, width: 128, height: 128, colorDark : "#0a0e1a", colorLight : "#ffffff" });
    }
}
async function enableMFA() {
    const c = document.getElementById('mfa-setup-code').value;
    if (!c) return;
    const res = await fetch('/api/mfa/enable', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c }) });
    if (res.ok) { document.getElementById('mfa-qr-area').style.display = 'none'; document.getElementById('mfa-enabled-msg').style.display = 'block'; }
    else alert("Invalid Code");
}
async function linkAccount(provider, name) {
    if (!name) return alert("Enter account details");
    await fetch('/api/link_account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, account_name: name }) });
    document.getElementById('integration-msg').textContent = `✅ ${provider} linked successfully!`;
}

// --- DATA ---
function addRow(d = '', i = '', e = '') {
    const div = document.createElement('div');
    div.className = 'ledger-row';
    div.innerHTML = `
        <input type="text" class="inp-date" value="${d}" placeholder="Period (e.g. Jan)">
        <input type="number" class="inp-inc" value="${i}" placeholder="Income">
        <input type="number" class="inp-exp" value="${e}" placeholder="Expenses">
        <button class="btn btn-danger" onclick="this.parentElement.remove(); handleLiveInput();">X</button>`;
    document.getElementById('table-body').appendChild(div);
}

let liveSyncTimer = null;
function handleLiveInput() {
    clearTimeout(liveSyncTimer);
    const stat = document.getElementById('sync-status');
    if(stat) stat.textContent = 'Syncing...';
    liveSyncTimer = setTimeout(() => {
        submitDataSilent();
    }, 800);
}

async function submitDataSilent() {
    let data = [];
    document.querySelectorAll('.ledger-row').forEach(row => {
        const d = row.querySelector('.inp-date').value;
        const inc = row.querySelector('.inp-inc').value;
        const exp = row.querySelector('.inp-exp').value;
        if (d || inc || exp) {
            data.push({ Date: d, Income: Number(inc), Expenses: Number(exp) });
        }
    });

    try {
        await fetch('/api/submit_data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        const stat = document.getElementById('sync-status');
        if(stat) {
            stat.textContent = 'Live Synced ✓';
            setTimeout(() => { if(stat.textContent === 'Live Synced ✓') stat.textContent = ''; }, 2000);
        }
        // Silently reload dashboard charts to reflect changes
        loadDashboardSilent();
    } catch {
        const stat = document.getElementById('sync-status');
        if(stat) stat.textContent = 'Sync Failed';
    }
}

async function loadDashboardSilent() {
    const response = await fetch('/api/data');
    if (response.status === 404) return;
    const data = await response.json();
    updateKPIs(data);
    updateAlerts(data);
    renderCharts(data); // Re-renders the latest data into the chart
}

// --- DASHBOARD ---
async function loadDashboard() {
    const response = await fetch('/api/data');
    if (response.status === 404) return;
    const data = await response.json();
    updateKPIs(data);
    renderCharts(data);
    updateAlerts(data);
}

function updateKPIs(data) {
    if (!data || data.length === 0) return;
    const latest = data[data.length - 1];
    
    const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: globalCurrency });
    const sym = getSym();

    document.getElementById('val-income').textContent = formatter.format(latest.Income);
    document.getElementById('val-expenses').textContent = formatter.format(latest.Expenses);
    document.getElementById('val-savings').textContent = formatter.format(latest.Net_Cash_Flow);
    
    if (latest.Net_Cash_Flow < 0) {
        document.getElementById('val-savings').style.color = 'var(--accent-red)';
    } else {
        document.getElementById('val-savings').style.color = 'var(--text-primary)';
    }

    document.getElementById('val-volatility').textContent = latest.Volatility_Index.toFixed(2);
    
    // Topbar Alert
    const topAlert = document.getElementById('topbar-alert');
    topAlert.textContent = latest.Alert_Indicator;
    topAlert.className = 'badge ' + (latest.Stress_Probability > 70 ? 'badge-red' : (latest.Stress_Probability > 30 ? 'badge-amber' : 'badge-green'));

    // Stress Gauge
    const prob = Math.round(latest.Stress_Probability);
    document.getElementById('gauge-text').textContent = prob + '%';
    
    const gaugePath = document.getElementById('gauge-path');
    let dashoffset = 204 - (204 * (prob / 100));
    gaugePath.setAttribute('stroke-dashoffset', dashoffset);
    
    const isHigh = prob > 70;
    const isMed = prob > 30;
    const color = isHigh ? '#f87171' : (isMed ? '#f59e0b' : '#4ade80');
    gaugePath.setAttribute('stroke', color);
    document.getElementById('gauge-text').setAttribute('fill', color);
    
    const stressBadge = document.getElementById('stress-badge');
    stressBadge.textContent = isHigh ? 'Critical Risk' : (isMed ? 'Medium Risk' : 'Low Risk');
    stressBadge.className = 'badge ' + (isHigh ? 'badge-red' : (isMed ? 'badge-amber' : 'badge-green'));
    
    const stressBar = document.getElementById('stress-bar');
    stressBar.style.width = prob + '%';
    stressBar.style.background = color;

    // Vitals
    document.getElementById('vit-inc').textContent = 100 - prob > 0 ? (100-prob) : 5;
    document.getElementById('vit-exp').textContent = isHigh ? 'High' : 'Stable';
    document.getElementById('vit-vol').textContent = latest.Volatility_Index.toFixed(1);
    document.getElementById('vit-risk').textContent = isHigh ? 'Critical' : 'Nominal';
}

function updateAlerts(data) {
    const alertsBox = document.getElementById('alerts-container');
    const extBox = document.getElementById('extended-alerts-container');
    if(alertsBox) alertsBox.innerHTML = '';
    if(extBox) extBox.innerHTML = '';
    
    const anomalies = data.filter(d => d.Is_Anomaly);
    const recentAnomalies = anomalies.slice(-3); // Get last 3 anomalies
    
    // Quick Dashboard alerts
    if(recentAnomalies.length === 0) {
        if(alertsBox) alertsBox.innerHTML = `
            <div class="alert-item green">
                <div class="alert-dot green"></div>
                <div><div class="alert-text">No anomalous volatility detected recently. System nominal.</div></div>
            </div>`;
    } else {
        recentAnomalies.forEach(a => {
            if(alertsBox) alertsBox.innerHTML += `
            <div class="alert-item red">
                <div class="alert-dot red"></div>
                <div>
                    <div class="alert-text">Anomaly Detected: High expenditure relative to baseline identified.</div>
                    <div class="alert-time">Period: ${a.Date} · Isolation Forest</div>
                </div>
            </div>`;
        });
    }

    // Extended Alerts Tab
    if (anomalies.length === 0) {
       if(extBox) extBox.innerHTML = `
          <div class="alert-item green" style="padding: 20px;">
              <div class="alert-dot green"></div>
              <div>
                  <div class="alert-text" style="font-size: 14px;">All clear. 0 Anomalies found.</div>
                  <div class="alert-time">No critical deviations from expected cash flow models.</div>
              </div>
          </div>`;
    } else {
       anomalies.reverse().forEach(a => {
           if(extBox) extBox.innerHTML += `
            <div class="alert-item red" style="padding: 15px; margin-bottom: 10px;">
                <div class="alert-dot red" style="transform: scale(1.5); margin-right: 15px;"></div>
                <div style="flex:1;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                       <span class="alert-text" style="font-size:14px; font-weight:600;">System Anomaly Flagged</span>
                       <span class="badge badge-red">High Priority</span>
                    </div>
                    <div class="alert-time" style="margin-top:5px; font-size:12px;">Period: ${a.Date}</div>
                    <div style="margin-top: 8px; font-size: 11px; color: var(--text-muted); background: rgba(0,0,0,0.2); padding: 8px; border-radius: 4px;">
                        Income: ${getSym()}${a.Income} | Expenses: ${getSym()}${a.Expenses} <br>
                        Volatility Impact Limit Exceeded. Triggered by Isolation Forest node boundary violation in localized period.
                    </div>
                </div>
            </div>`;
       });
    }
}

let stressChartInstance = null;
let featureChartInstance = null;

function renderCharts(data) {
    if (cashChartInstance) cashChartInstance.destroy();
    if (pieChartInstance) pieChartInstance.destroy();
    if (stressChartInstance) stressChartInstance.destroy();
    if (featureChartInstance) featureChartInstance.destroy();
    
    Chart.defaults.font.family = "Inter";
    Chart.defaults.color = "#94a3b8";
    
    const dates = data.map(d => d.Date);

    // Main Cashflow Chart
    cashChartInstance = new Chart(document.getElementById('cashflowChart').getContext('2d'), {
        type: 'line',
        data: {
            labels: dates,
            datasets: [
                {
                    label: 'Income', data: data.map(d => d.Income),
                    borderColor: '#4ade80', backgroundColor: 'rgba(74,222,128,0.07)',
                    borderWidth: 2, pointRadius: 3, pointBackgroundColor: '#4ade80', fill: true, tension: 0.4
                },
                {
                    label: 'Expenses', data: data.map(d => d.Expenses),
                    borderColor: '#f87171', backgroundColor: 'rgba(248,113,113,0.07)',
                    borderWidth: 2, pointRadius: 3, pointBackgroundColor: '#f87171', fill: true, tension: 0.4, borderDash: [4,2]
                }
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: {
                    ticks: { color: '#64748b', font: { size: 11 } },
                    grid: { color: 'rgba(255,255,255,0.04)' }, border: { color: 'rgba(255,255,255,0.06)' }
                },
                y: {
                    ticks: {
                        color: '#64748b', font: { size: 11 },
                        callback: v => getSym() + (v/1000).toFixed(0) + 'k'
                    },
                    grid: { color: 'rgba(255,255,255,0.04)' }, border: { color: 'rgba(255,255,255,0.06)' }
                }
            }
        }
    });

    // Mock category chart
    const latestExp = data[data.length-1].Expenses || 1000;
    
    pieChartInstance = new Chart(document.getElementById('pieChart').getContext('2d'), {
        type: 'doughnut',
        data: {
            labels: ['Rent', 'Food', 'Travel', 'Other'],
            datasets: [{
                data: [latestExp * 0.35, latestExp * 0.22, latestExp * 0.18, latestExp * 0.25],
                backgroundColor: ['#7c3aed','#0ea5e9','#f59e0b','#10b981'],
                borderColor: '#0d1225',
                borderWidth: 3,
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false, cutout: '65%',
            plugins: { legend: { display: false } }
        }
    });

    // Stress History Chart
    const stressCanvas = document.getElementById('stressHistoryChart');
    if (stressCanvas) {
       stressChartInstance = new Chart(stressCanvas.getContext('2d'), {
           type: 'line',
           data: {
               labels: dates,
               datasets: [
                   {
                       label: 'Stress Probability', data: data.map(d => d.Stress_Probability),
                       borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.08)',
                       borderWidth: 3, pointRadius: 4, pointBackgroundColor: '#f59e0b', fill: true, tension: 0.3
                   }
               ]
           },
           options: {
               responsive: true, maintainAspectRatio: false,
               plugins: { legend: { display: false } },
               scales: {
                   y: { max: 100, min: 0 }
               }
           }
       });
    }

    // Feature Importance Chart (Mock derived for ML Models tab)
    const featureCanvas = document.getElementById('featureImportanceChart');
    if (featureCanvas) {
       featureChartInstance = new Chart(featureCanvas.getContext('2d'), {
           type: 'bar',
           data: {
               labels: ['Volatility', 'Net Flow', 'Expenses', 'Income', 'Anomalies'],
               datasets: [{
                   data: [0.45, 0.25, 0.15, 0.10, 0.05],
                   backgroundColor: ['#7c3aed', '#0ea5e9', '#f87171', '#4ade80', '#f59e0b'],
                   borderRadius: 4
               }]
           },
           options: {
               responsive: true, maintainAspectRatio: false,
               indexAxis: 'y',
               plugins: { legend: { display: false } }
           }
       });
    }
}

// --- CHATBOT ---
async function sendChat() {
    const input = document.getElementById('chat-input');
    const msg = input.value.trim();
    if (!msg) return;
    const history = document.getElementById('chat-history');

    const uDiv = document.createElement('div'); uDiv.className = 'msg user'; uDiv.textContent = msg;
    history.appendChild(uDiv); input.value = '';
    history.scrollTop = history.scrollHeight;

    const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: msg }) });
    const data = await res.json();

    const bDiv = document.createElement('div'); bDiv.className = 'msg bot'; bDiv.innerHTML = `<strong>AI:</strong> ${data.response}`;
    history.appendChild(bDiv);
    history.scrollTop = history.scrollHeight;
}

// --- GOALS & SUBSCRIPTIONS ---

async function loadGoals() {
    const res = await fetch('/api/goals');
    if (!res.ok) return;
    const goals = await res.json();
    const list = document.getElementById('goals-list');
    list.innerHTML = '';
    if (goals.length === 0) {
        list.innerHTML = '<p style="font-size:12px; color:var(--text-muted); text-align:center;">No active goals found. Create one above.</p>';
        return;
    }
    
    goals.forEach(g => {
        const pct = Math.min(100, Math.round((g.current_amount / g.target_amount) * 100)) || 0;
        list.innerHTML += `
            <div style="margin-top:20px; margin-bottom: 25px;">
               <div style="display:flex; justify-content:space-between; font-size:12px; color:var(--text-secondary); margin-bottom:6px;">
                  <span>${g.name}</span>
                  <span style="color:var(--accent-green);">${getSym()}${g.current_amount.toLocaleString()} / ${getSym()}${g.target_amount.toLocaleString()}</span>
               </div>
               <div class="score-bar" style="height:8px; border-radius:4px;"><div class="score-fill" style="width:${pct}%;background:var(--accent-green);border-radius:4px;"></div></div>
               <p style="font-size: 10px; color: var(--text-muted); margin-top:5px;">Target Completion Progress: ${pct}%</p>
            </div>`;
    });
}

async function addGoal() {
    const name = document.getElementById('goal-name').value;
    const target = Number(document.getElementById('goal-target').value);
    const curr = Number(document.getElementById('goal-current').value);
    if (!name || target <= 0) { alert("Please enter valid goal details"); return; }
    
    await fetch('/api/goals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name, target_amount: target, current_amount: curr }) });
    document.getElementById('goal-name').value = '';
    document.getElementById('goal-target').value = '';
    document.getElementById('goal-current').value = '';
    loadGoals();
}

async function loadSubscriptions() {
    const res = await fetch('/api/subscriptions');
    if (!res.ok) return;
    const subs = await res.json();
    const map = { 'Monthly': 1, 'Yearly': 12 };
    
    const tbody = document.getElementById('subs-body');
    tbody.innerHTML = '';
    let totalMonthly = 0;
    
    if (subs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:15px;">No active subscriptions.</td></tr>';
    } else {
        subs.forEach(s => {
            let mCost = s.cost / (map[s.frequency] || 1);
            totalMonthly += mCost;
            tbody.innerHTML += `
               <tr>
                  <td style="padding:10px; border-bottom:0.5px solid var(--border-light);"><span class="alert-dot info" style="display:inline-block; margin-right:8px;"></span>${s.service_name}</td>
                  <td style="padding:10px; border-bottom:0.5px solid var(--border-light);">${getSym()}${s.cost.toLocaleString()}</td>
                  <td style="padding:10px; border-bottom:0.5px solid var(--border-light);">${s.frequency}</td>
                  <td style="padding:10px; border-bottom:0.5px solid var(--border-light); text-align:right;"><span style="color:var(--accent-red); cursor:pointer;" onclick="deleteSubscription(${s.id})">Cancel</span></td>
                </tr>`;
        });
    }
    document.getElementById('subs-total').textContent = `${getSym()}${totalMonthly.toLocaleString()}`;
}

async function addSubscription() {
    const name = document.getElementById('sub-name').value;
    const cost = Number(document.getElementById('sub-cost').value);
    const freq = document.getElementById('sub-freq').value;
    if (!name || cost <= 0) { alert("Please enter valid subscription details"); return; }
    
    await fetch('/api/subscriptions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ service_name: name, cost: cost, frequency: freq }) });
    document.getElementById('sub-name').value = '';
    document.getElementById('sub-cost').value = '';
    loadSubscriptions();
}

async function deleteSubscription(id) {
    playActionSound();
    await fetch('/api/subscriptions', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id }) });
    loadSubscriptions();
}
