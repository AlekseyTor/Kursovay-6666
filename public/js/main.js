let currentUser = null;
let clubsCache = [];

const DAY_NAMES = ['', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

document.addEventListener('DOMContentLoaded', () => {
    checkAuth();
    setupEventListeners();
});

function setupEventListeners() {
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('loginUsername').value;
        const password = document.getElementById('loginPassword').value;
        try {
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await response.json();
            if (response.ok) {
                currentUser = data.user;
                showMainContent();
                loadData();
                showNotification('Вход выполнен', 'success');
            } else {
                showNotification(data.error, 'error');
            }
        } catch {
            showNotification('Ошибка соединения с сервером', 'error');
        }
    });

    document.getElementById('clientForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const clientData = {
            club_id: parseInt(document.getElementById('clientClub').value),
            full_name: document.getElementById('fullName').value,
            phone: document.getElementById('phone').value,
            email: document.getElementById('email').value,
            birth_date: document.getElementById('birthDate').value,
            address: document.getElementById('address').value,
            membership_type: document.getElementById('membershipType').value,
            start_date: document.getElementById('startDate').value,
            price: parseFloat(document.getElementById('price').value) || 0,
            notes: document.getElementById('notes').value
        };
        if (!clientData.club_id) {
            showNotification('Выберите клуб', 'error');
            return;
        }
        try {
            const response = await fetch('/api/clients', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(clientData)
            });
            const data = await response.json();
            if (response.ok) {
                showNotification('Клиент добавлен', 'success');
                e.target.reset();
                loadData();
            } else {
                showNotification(data.error, 'error');
            }
        } catch {
            showNotification('Ошибка соединения с сервером', 'error');
        }
    });

    document.getElementById('searchInput').addEventListener('input', debounce(searchClients, 300));
    document.getElementById('clubFilter').addEventListener('change', loadData);
}

function debounce(fn, ms) {
    let t;
    return (...args) => {
        clearTimeout(t);
        t = setTimeout(() => fn(...args), ms);
    };
}

function isFrozen(status) {
    return status === 'frozen' || status === 'inactive';
}

function statusLabel(status) {
    if (isFrozen(status)) return 'Заморожен';
    return 'Активен';
}

function statusClass(status) {
    return isFrozen(status) ? 'status-frozen' : 'status-active';
}

async function checkAuth() {
    try {
        const response = await fetch('/api/current-user');
        const data = await response.json();
        if (response.ok) {
            currentUser = data;
            showMainContent();
            loadData();
        } else {
            showAuthForms();
        }
    } catch {
        showAuthForms();
    }
}

function showAuthForms() {
    document.getElementById('authForms').style.display = 'flex';
    document.getElementById('mainContent').style.display = 'none';
    document.getElementById('authStatus').innerHTML = '';
}

function showMainContent() {
    document.getElementById('authForms').style.display = 'none';
    document.getElementById('mainContent').style.display = 'block';
    document.getElementById('authStatus').innerHTML = `
        <span>${escapeHtml(currentUser.username)} · ${escapeHtml(currentUser.role)}</span>
        <button class="btn btn-danger btn-sm" style="margin-left:12px" onclick="logout()">Выйти</button>
    `;
}

async function logout() {
    try {
        await fetch('/api/logout', { method: 'POST' });
        currentUser = null;
        showAuthForms();
        showNotification('Вы вышли из системы', 'info');
    } catch {
        showNotification('Ошибка при выходе', 'error');
    }
}

function getSelectedClubId() {
    const val = document.getElementById('clubFilter').value;
    return val || null;
}

function clubQuery() {
    const id = getSelectedClubId();
    return id ? `?club_id=${id}` : '';
}

async function loadData() {
    await loadClubs();
    await loadStatistics();
    await loadClients();
    await loadReminders();
}

async function loadClubs() {
    try {
        const response = await fetch('/api/clubs');
        clubsCache = await response.json();

        const filter = document.getElementById('clubFilter');
        const currentVal = filter.value;
        filter.innerHTML = '<option value="">Все клубы</option>' +
            clubsCache.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
        filter.value = currentVal;

        const clientClub = document.getElementById('clientClub');
        clientClub.innerHTML = '<option value="">Выберите клуб</option>' +
            clubsCache.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

        const list = document.getElementById('clubsList');
        if (!clubsCache.length) {
            list.innerHTML = '<p class="muted">Клубы не найдены</p>';
            return;
        }

        list.innerHTML = clubsCache.map(c => `
            <div class="club-card" onclick="openClub(${c.id})">
                <h3>${escapeHtml(c.name)}</h3>
                <div class="club-meta">${escapeHtml(c.address || 'Адрес не указан')}</div>
                <div class="club-meta">${escapeHtml(c.phone || '')}</div>
                <div class="club-hours">${escapeHtml(c.working_hours || 'Часы работы не указаны')}</div>
                <div class="club-stats">
                    <span class="badge">${c.clients_count || 0} клиентов</span>
                    <span class="badge badge-green">${c.active_clients || 0} активных</span>
                </div>
            </div>
        `).join('');
    } catch (e) {
        console.error(e);
    }
}

async function openClub(id) {
    try {
        const [clubRes, scheduleRes] = await Promise.all([
            fetch(`/api/clubs/${id}`),
            fetch(`/api/clubs/${id}/schedule`)
        ]);
        const club = await clubRes.json();
        const schedule = await scheduleRes.json();

        if (!clubRes.ok) {
            showNotification(club.error || 'Клуб не найден', 'error');
            return;
        }

        const byDay = {};
        for (let d = 1; d <= 7; d++) byDay[d] = [];
        (schedule || []).forEach(item => {
            if (byDay[item.day_of_week]) byDay[item.day_of_week].push(item);
        });

        const scheduleHtml = Object.keys(byDay).map(day => {
            const items = byDay[day];
            const body = items.length
                ? items.map(i => `
                    <div class="schedule-item">
                        <div class="time">${i.start_time}–${i.end_time}</div>
                        <div class="title">${escapeHtml(i.title)}</div>
                        <div class="trainer">${escapeHtml(i.trainer || '')}${i.room ? ' · ' + escapeHtml(i.room) : ''}</div>
                    </div>
                `).join('')
                : '<div class="schedule-empty">Нет занятий</div>';
            return `
                <div class="schedule-day">
                    <h4>${DAY_NAMES[day]}</h4>
                    ${body}
                </div>
            `;
        }).join('');

        document.getElementById('clubDetails').innerHTML = `
            <div class="club-detail-header">
                <h2>${escapeHtml(club.name)}</h2>
                <div class="club-detail-meta">${escapeHtml(club.address || '')}</div>
                <div class="club-detail-meta">${escapeHtml(club.phone || '')} ${club.email ? '· ' + escapeHtml(club.email) : ''}</div>
                <div class="club-detail-meta" style="margin-top:10px;color:var(--accent)">${escapeHtml(club.working_hours || '')}</div>
                <p style="margin-top:12px;color:var(--text-muted);font-size:0.9rem">${escapeHtml(club.description || '')}</p>
                <div class="club-stats" style="margin-top:12px">
                    <span class="badge">${club.clients_count || 0} клиентов</span>
                    <span class="badge badge-green">${club.active_clients || 0} активных</span>
                </div>
            </div>
            <div class="schedule-title">Расписание групповых тренировок на неделю</div>
            <div class="schedule-week">${scheduleHtml}</div>
        `;

        document.getElementById('clubModal').classList.add('open');
    } catch {
        showNotification('Ошибка загрузки данных клуба', 'error');
    }
}

function closeClubModal() {
    document.getElementById('clubModal').classList.remove('open');
}

async function loadStatistics() {
    try {
        const response = await fetch('/api/statistics' + clubQuery());
        const stats = await response.json();
        const frozen = stats.clients?.frozen_clients || stats.clients?.inactive_clients || 0;
        document.getElementById('statistics').innerHTML = `
            <div class="stat-card"><h3>Клубов</h3><div class="stat-number">${stats.total_clubs || 0}</div></div>
            <div class="stat-card"><h3>Клиентов</h3><div class="stat-number">${stats.clients?.total_clients || 0}</div></div>
            <div class="stat-card"><h3>Активных</h3><div class="stat-number">${stats.clients?.active_clients || 0}</div></div>
            <div class="stat-card"><h3>Замороженных</h3><div class="stat-number">${frozen}</div></div>
            <div class="stat-card"><h3>Посещений сегодня</h3><div class="stat-number">${stats.visits_today || 0}</div></div>
            <div class="stat-card"><h3>Доход за месяц</h3><div class="stat-number">${(stats.monthly_income || 0).toLocaleString()} ₽</div></div>
        `;
    } catch (e) {
        console.error(e);
    }
}

async function loadClients() {
    try {
        const response = await fetch('/api/clients' + clubQuery());
        const clients = await response.json();
        const tbody = document.getElementById('clientsTableBody');

        if (!clients.length) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted)">Нет клиентов</td></tr>';
            return;
        }

        const types = { monthly: 'Месячный', quarterly: 'Квартальный', yearly: 'Годовой' };

        tbody.innerHTML = clients.map(c => {
            const frozen = isFrozen(c.status);
            return `
            <tr>
                <td>${escapeHtml(c.full_name)}</td>
                <td><span class="club-tag">${escapeHtml(c.club_name || '—')}</span></td>
                <td>${escapeHtml(c.phone)}</td>
                <td>${types[c.membership_type] || c.membership_type}</td>
                <td><span class="${statusClass(c.status)}">${statusLabel(c.status)}</span></td>
                <td>${c.visits_count || 0}</td>
                <td>
                    <div class="actions">
                        <button class="btn btn-success btn-sm" onclick="viewClient(${c.id})">Открыть</button>
                        <button class="btn btn-primary btn-sm" onclick="registerVisit(${c.id})" ${frozen ? 'disabled title="Абонемент заморожен"' : ''}>Визит</button>
                        ${frozen
                            ? `<button class="btn btn-success btn-sm" onclick="unfreezeClient(${c.id})">Разморозить</button>`
                            : `<button class="btn btn-frozen btn-sm" onclick="freezeClient(${c.id})">Заморозить</button>`
                        }
                        <button class="btn btn-danger btn-sm" onclick="deleteClient(${c.id})">Удалить</button>
                    </div>
                </td>
            </tr>
        `}).join('');
    } catch {
        showNotification('Ошибка загрузки клиентов', 'error');
    }
}

async function loadReminders() {
    try {
        const response = await fetch('/api/reminders' + clubQuery());
        const reminders = await response.json();
        const card = document.getElementById('remindersCard');
        const list = document.getElementById('remindersList');

        if (!reminders.length) {
            card.style.display = 'none';
            return;
        }

        card.style.display = 'block';
        list.innerHTML = reminders.map(r => `
            <div class="reminder-item">
                <strong>${escapeHtml(r.full_name)}</strong> · ${escapeHtml(r.club_name || '—')} ·
                ${escapeHtml(r.phone)} · до <strong>${r.end_date}</strong>
            </div>
        `).join('');
    } catch (e) {
        console.error(e);
    }
}

async function searchClients() {
    const query = document.getElementById('searchInput').value.trim();
    if (!query) {
        loadClients();
        return;
    }
    try {
        const response = await fetch(`/api/search/${encodeURIComponent(query)}${clubQuery()}`);
        const clients = await response.json();
        const tbody = document.getElementById('clientsTableBody');
        const types = { monthly: 'Месячный', quarterly: 'Квартальный', yearly: 'Годовой' };

        if (!clients.length) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted)">Ничего не найдено</td></tr>';
            return;
        }

        tbody.innerHTML = clients.map(c => `
            <tr>
                <td>${escapeHtml(c.full_name)}</td>
                <td><span class="club-tag">${escapeHtml(c.club_name || '—')}</span></td>
                <td>${escapeHtml(c.phone)}</td>
                <td>${types[c.membership_type] || c.membership_type}</td>
                <td><span class="${statusClass(c.status)}">${statusLabel(c.status)}</span></td>
                <td>—</td>
                <td><button class="btn btn-success btn-sm" onclick="viewClient(${c.id})">Открыть</button></td>
            </tr>
        `).join('');
    } catch {
        showNotification('Ошибка поиска', 'error');
    }
}

async function viewClient(id) {
    try {
        const response = await fetch(`/api/clients/${id}`);
        const client = await response.json();
        if (!response.ok) {
            showNotification(client.error || 'Клиент не найден', 'error');
            return;
        }
        const types = { monthly: 'Месячный', quarterly: 'Квартальный', yearly: 'Годовой' };
        const frozen = isFrozen(client.status);
        document.getElementById('clientDetails').innerHTML = `
            <h2 style="margin-bottom:16px">${escapeHtml(client.full_name)}</h2>
            <p><strong>Клуб:</strong> ${escapeHtml(client.club_name || '—')}</p>
            <p><strong>Телефон:</strong> ${escapeHtml(client.phone)}</p>
            <p><strong>Email:</strong> ${escapeHtml(client.email || '—')}</p>
            <p><strong>Адрес:</strong> ${escapeHtml(client.address || '—')}</p>
            <p><strong>Дата рождения:</strong> ${client.birth_date || '—'}</p>
            <p><strong>Абонемент:</strong> ${types[client.membership_type] || client.membership_type}</p>
            <p><strong>Начало:</strong> ${client.start_date}</p>
            <p><strong>Стоимость:</strong> ${client.price} ₽</p>
            <p><strong>Статус:</strong> <span class="${statusClass(client.status)}">${statusLabel(client.status)}</span></p>
            <p><strong>Примечания:</strong> ${escapeHtml(client.notes || '—')}</p>
            <div style="margin-top:20px;display:flex;gap:10px;flex-wrap:wrap">
                ${frozen
                    ? `<button class="btn btn-success" onclick="unfreezeClient(${client.id})">Разморозить абонемент</button>`
                    : `<button class="btn btn-frozen" onclick="freezeClient(${client.id})">Заморозить абонемент</button>
                       <button class="btn btn-primary" onclick="registerVisit(${client.id})">Зарегистрировать посещение</button>`
                }
                <button class="btn btn-success" onclick="addPayment(${client.id})">Добавить платёж</button>
            </div>
        `;
        document.getElementById('clientModal').classList.add('open');
    } catch {
        showNotification('Ошибка загрузки клиента', 'error');
    }
}

function closeClientModal() {
    document.getElementById('clientModal').classList.remove('open');
}

async function freezeClient(id) {
    if (!confirm('Заморозить абонемент клиента?')) return;
    try {
        const response = await fetch(`/api/clients/${id}/freeze`, { method: 'POST' });
        const data = await response.json();
        if (response.ok) {
            showNotification('Абонемент заморожен', 'success');
            closeClientModal();
            loadData();
        } else {
            showNotification(data.error, 'error');
        }
    } catch {
        showNotification('Ошибка заморозки', 'error');
    }
}

async function unfreezeClient(id) {
    if (!confirm('Разморозить абонемент клиента?')) return;
    try {
        const response = await fetch(`/api/clients/${id}/unfreeze`, { method: 'POST' });
        const data = await response.json();
        if (response.ok) {
            showNotification('Абонемент разморожен', 'success');
            closeClientModal();
            loadData();
        } else {
            showNotification(data.error, 'error');
        }
    } catch {
        showNotification('Ошибка разморозки', 'error');
    }
}

async function deleteClient(id) {
    if (!confirm('Удалить клиента?')) return;
    try {
        const response = await fetch(`/api/clients/${id}`, { method: 'DELETE' });
        const data = await response.json();
        if (response.ok) {
            showNotification('Клиент удалён', 'success');
            loadData();
        } else {
            showNotification(data.error, 'error');
        }
    } catch {
        showNotification('Ошибка удаления', 'error');
    }
}

async function registerVisit(clientId) {
    try {
        const response = await fetch('/api/visits', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ client_id: clientId })
        });
        const data = await response.json();
        if (response.ok) {
            showNotification('Посещение зарегистрировано', 'success');
            loadData();
            closeClientModal();
        } else {
            showNotification(data.error, 'error');
        }
    } catch {
        showNotification('Ошибка регистрации посещения', 'error');
    }
}

async function addPayment(clientId) {
    const amount = prompt('Сумма платежа (₽):');
    if (!amount || isNaN(amount)) return;
    try {
        const response = await fetch('/api/payments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                client_id: clientId,
                amount: parseFloat(amount),
                payment_method: 'cash',
                description: 'Оплата абонемента'
            })
        });
        const data = await response.json();
        if (response.ok) {
            showNotification('Платёж добавлен', 'success');
            loadData();
        } else {
            showNotification(data.error, 'error');
        }
    } catch {
        showNotification('Ошибка добавления платежа', 'error');
    }
}

function showNotification(message, type = 'info') {
    const existing = document.querySelector('.notification');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.className = `notification notification-${type}`;
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3000);
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

window.onclick = function (e) {
    if (e.target === document.getElementById('clubModal')) closeClubModal();
    if (e.target === document.getElementById('clientModal')) closeClientModal();
};
