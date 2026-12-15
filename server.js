const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');
const session = require('express-session');
const dotenv = require('dotenv');
const db = require('./database');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
    secret: process.env.SESSION_SECRET || 'fitness-clubs-secret-key-2024',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 }
}));

const requireAuth = (req, res, next) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Требуется авторизация' });
    }
    next();
};

// ========== АВТОРИЗАЦИЯ ==========

// Регистрация отключена: вход только для существующих пользователей (admin)

app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const user = await db.authenticateUser(username, password);
        if (user) {
            req.session.userId = user.id;
            req.session.username = user.username;
            req.session.role = user.role;
            req.session.clubId = user.club_id;

            res.json({
                message: 'Вход выполнен успешно',
                user: {
                    id: user.id,
                    username: user.username,
                    role: user.role,
                    club_id: user.club_id
                }
            });
        } else {
            res.status(401).json({ error: 'Неверное имя пользователя или пароль' });
        }
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ message: 'Выход выполнен успешно' });
});

app.get('/api/current-user', (req, res) => {
    if (req.session.userId) {
        res.json({
            id: req.session.userId,
            username: req.session.username,
            role: req.session.role,
            club_id: req.session.clubId
        });
    } else {
        res.status(401).json({ error: 'Не авторизован' });
    }
});

// ========== КЛУБЫ ==========

app.get('/api/clubs', requireAuth, async (req, res) => {
    try {
        const clubs = await db.getAllClubs();
        res.json(clubs);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/clubs/:id', requireAuth, async (req, res) => {
    try {
        const club = await db.getClubById(req.params.id);
        if (club) res.json(club);
        else res.status(404).json({ error: 'Клуб не найден' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/clubs/:id/schedule', requireAuth, async (req, res) => {
    try {
        const schedule = await db.getClubSchedule(req.params.id);
        res.json(schedule);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ========== КЛИЕНТЫ ==========

app.get('/api/clients', requireAuth, async (req, res) => {
    try {
        const clubId = req.query.club_id || null;
        const clients = await db.getAllClients(clubId);
        res.json(clients);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/clients/:id', requireAuth, async (req, res) => {
    try {
        const client = await db.getClientById(req.params.id);
        if (client) res.json(client);
        else res.status(404).json({ error: 'Клиент не найден' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/clients', requireAuth, async (req, res) => {
    try {
        const clientData = {
            ...req.body,
            created_by: req.session.userId
        };
        const result = await db.createClient(clientData);
        res.status(201).json({
            message: 'Клиент создан',
            clientId: result.lastID
        });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

app.put('/api/clients/:id', requireAuth, async (req, res) => {
    try {
        await db.updateClient(req.params.id, req.body);
        res.json({ message: 'Клиент обновлён' });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

// Заморозка / разморозка абонемента
app.post('/api/clients/:id/freeze', requireAuth, async (req, res) => {
    try {
        await db.updateClient(req.params.id, { status: 'frozen' });
        res.json({ message: 'Абонемент заморожен', status: 'frozen' });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

app.post('/api/clients/:id/unfreeze', requireAuth, async (req, res) => {
    try {
        await db.updateClient(req.params.id, { status: 'active' });
        res.json({ message: 'Абонемент разморожен', status: 'active' });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

app.delete('/api/clients/:id', requireAuth, async (req, res) => {
    try {
        await db.deleteClient(req.params.id);
        res.json({ message: 'Клиент удалён' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ========== СТАТИСТИКА И ПОИСК ==========

app.get('/api/statistics', requireAuth, async (req, res) => {
    try {
        const clubId = req.query.club_id || null;
        const stats = await db.getStatistics(clubId);
        res.json(stats);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/search/:query', requireAuth, async (req, res) => {
    try {
        const clubId = req.query.club_id || null;
        const clients = await db.searchClients(req.params.query, clubId);
        res.json(clients);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/reminders', requireAuth, async (req, res) => {
    try {
        const clubId = req.query.club_id || null;
        const reminders = await db.getExpiringMemberships(clubId);
        res.json(reminders);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ========== ПЛАТЕЖИ И ПОСЕЩЕНИЯ ==========

app.get('/api/clients/:id/payments', requireAuth, async (req, res) => {
    try {
        const payments = await db.getClientPayments(req.params.id);
        res.json(payments);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/payments', requireAuth, async (req, res) => {
    try {
        const paymentData = {
            ...req.body,
            created_by: req.session.userId
        };
        const result = await db.addPayment(paymentData);
        res.status(201).json({
            message: 'Платёж добавлен',
            paymentId: result.lastID
        });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

app.post('/api/visits', requireAuth, async (req, res) => {
    try {
        const visitData = {
            ...req.body,
            created_by: req.session.userId
        };
        const result = await db.addVisit(visitData);
        res.status(201).json({
            message: 'Посещение зарегистрировано',
            visitId: result.lastID
        });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

app.get('/api/clients/:id/visits', requireAuth, async (req, res) => {
    try {
        const visits = await db.getClientVisits(req.params.id);
        res.json(visits);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Главная страница
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
    console.log(`Откройте http://localhost:${PORT} в браузере`);
    console.log(`Логин: admin / admin123`);
});
