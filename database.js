const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, 'fitnessclubs.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    // Клубы
    db.run(`
        CREATE TABLE IF NOT EXISTS clubs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            address TEXT,
            phone TEXT,
            email TEXT,
            description TEXT,
            working_hours TEXT DEFAULT 'Пн–Пт 07:00–23:00, Сб–Вс 09:00–21:00',
            status TEXT DEFAULT 'active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // На случай старой БД без поля working_hours
    db.run(`ALTER TABLE clubs ADD COLUMN working_hours TEXT DEFAULT 'Пн–Пт 07:00–23:00, Сб–Вс 09:00–21:00'`, () => {});

    // Групповые тренировки (расписание)
    db.run(`
        CREATE TABLE IF NOT EXISTS group_classes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            club_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            trainer TEXT,
            day_of_week INTEGER NOT NULL,
            start_time TEXT NOT NULL,
            end_time TEXT NOT NULL,
            room TEXT,
            capacity INTEGER DEFAULT 20,
            FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT DEFAULT 'user',
            club_id INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (club_id) REFERENCES clubs(id)
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS clients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            club_id INTEGER NOT NULL,
            full_name TEXT NOT NULL,
            phone TEXT NOT NULL,
            birth_date DATE,
            email TEXT,
            address TEXT,
            membership_type TEXT DEFAULT 'monthly',
            start_date DATE DEFAULT CURRENT_DATE,
            price REAL DEFAULT 0,
            status TEXT DEFAULT 'active',
            notes TEXT,
            created_by INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
            FOREIGN KEY (created_by) REFERENCES users(id)
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS payments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            client_id INTEGER NOT NULL,
            amount REAL NOT NULL,
            payment_date DATE DEFAULT CURRENT_DATE,
            payment_method TEXT DEFAULT 'cash',
            description TEXT,
            created_by INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
            FOREIGN KEY (created_by) REFERENCES users(id)
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS memberships (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            client_id INTEGER NOT NULL,
            type TEXT NOT NULL,
            start_date DATE NOT NULL,
            end_date DATE NOT NULL,
            price REAL NOT NULL,
            status TEXT DEFAULT 'active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS visits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            client_id INTEGER NOT NULL,
            visit_date DATE DEFAULT CURRENT_DATE,
            check_in_time TIME DEFAULT CURRENT_TIME,
            created_by INTEGER,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
            FOREIGN KEY (created_by) REFERENCES users(id)
        )
    `);

    db.run(`CREATE INDEX IF NOT EXISTS idx_clients_club ON clients(club_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_clients_phone ON clients(phone)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_clients_status ON clients(status)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_payments_client ON payments(client_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_memberships_client ON memberships(client_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_visits_client ON visits(client_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_visits_date ON visits(visit_date)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_classes_club ON group_classes(club_id)`);

    const salt = bcrypt.genSaltSync(10);
    const adminPassword = bcrypt.hashSync('admin123', salt);

    db.get(`SELECT * FROM users WHERE username = 'admin'`, (err, row) => {
        if (!row) {
            db.run(`INSERT INTO users (username, password, role) VALUES (?, ?, ?)`,
                ['admin', adminPassword, 'admin']);
            console.log('Администратор: admin / admin123');
        }
    });

    // Клубы + расписание
    db.get(`SELECT COUNT(*) as cnt FROM clubs`, (err, row) => {
        if (!err && row && row.cnt === 0) {
            const clubs = [
                ['FitLife Центр', 'ул. Ленина, 15', '+7 (495) 111-22-33', 'info@fitlife-center.ru',
                    'Современный фитнес-клуб в центре города. Тренажёрный зал, групповые программы, сауна.',
                    'Пн–Пт 07:00–23:00, Сб–Вс 09:00–22:00'],
                ['PowerGym Север', 'пр. Победы, 42', '+7 (495) 222-33-44', 'north@powergym.ru',
                    'Силовые тренировки, кроссфит-зона, персональные тренеры.',
                    'Пн–Пт 06:30–23:00, Сб–Вс 08:00–21:00'],
                ['YogaSpace Юг', 'ул. Солнечная, 8', '+7 (495) 333-44-55', 'hello@yogaspace.ru',
                    'Йога, пилатес, растяжка, медитация. Спокойная атмосфера.',
                    'Пн–Вс 08:00–22:00'],
                ['CrossFit Arena', 'ул. Спортивная, 3', '+7 (495) 444-55-66', 'arena@crossfit.ru',
                    'Функциональный тренинг, соревнования, открытые площадки.',
                    'Пн–Пт 07:00–22:00, Сб–Вс 09:00–20:00']
            ];

            let inserted = 0;
            clubs.forEach((c, idx) => {
                db.run(
                    `INSERT INTO clubs (name, address, phone, email, description, working_hours) VALUES (?, ?, ?, ?, ?, ?)`,
                    c,
                    function () {
                        const clubId = this.lastID;
                        seedSchedule(clubId, idx);
                        inserted++;
                        if (inserted === clubs.length) {
                            console.log('Созданы 4 клуба с расписанием групповых тренировок');
                        }
                    }
                );
            });
        } else if (!err && row && row.cnt > 0) {
            // Если клубы уже есть, но расписания нет — заполним
            db.get(`SELECT COUNT(*) as cnt FROM group_classes`, (e2, r2) => {
                if (!e2 && r2 && r2.cnt === 0) {
                    db.all(`SELECT id FROM clubs ORDER BY id`, [], (e3, rows) => {
                        if (rows) {
                            rows.forEach((cl, idx) => seedSchedule(cl.id, idx % 4));
                            console.log('Добавлено расписание для существующих клубов');
                        }
                    });
                }
            });
        }
    });
});

function seedSchedule(clubId, variant) {
    // day_of_week: 1=Пн … 7=Вс
    const schedules = [
        // FitLife
        [
            ['Силовая', 'Алексей К.', 1, '09:00', '10:00', 'Зал 1'],
            ['Йога', 'Мария С.', 1, '18:00', '19:00', 'Студия A'],
            ['HIIT', 'Дмитрий Р.', 2, '08:00', '08:45', 'Зал 2'],
            ['Пилатес', 'Анна В.', 2, '19:00', '20:00', 'Студия A'],
            ['Кроссфит', 'Игорь М.', 3, '10:00', '11:00', 'Зал 2'],
            ['Зумба', 'Елена Т.', 3, '18:30', '19:30', 'Зал 1'],
            ['Силовая', 'Алексей К.', 4, '09:00', '10:00', 'Зал 1'],
            ['Стретчинг', 'Мария С.', 4, '19:00', '20:00', 'Студия A'],
            ['HIIT', 'Дмитрий Р.', 5, '08:00', '08:45', 'Зал 2'],
            ['Йога', 'Мария С.', 5, '18:00', '19:00', 'Студия A'],
            ['Функциональный тренинг', 'Игорь М.', 6, '11:00', '12:00', 'Зал 2'],
            ['Пилатес', 'Анна В.', 6, '16:00', '17:00', 'Студия A'],
            ['Йога для начинающих', 'Мария С.', 7, '10:00', '11:00', 'Студия A']
        ],
        // PowerGym
        [
            ['Силовой цикл', 'Сергей П.', 1, '07:00', '08:00', 'Тренажёрный'],
            ['Кроссфит', 'Олег Н.', 1, '19:00', '20:00', 'Бокс'],
            ['Грудь и трицепс', 'Сергей П.', 2, '10:00', '11:00', 'Тренажёрный'],
            ['HIIT', 'Олег Н.', 2, '18:00', '18:45', 'Бокс'],
            ['Спина и бицепс', 'Сергей П.', 3, '07:00', '08:00', 'Тренажёрный'],
            ['Кроссфит', 'Олег Н.', 3, '19:00', '20:00', 'Бокс'],
            ['Ноги', 'Сергей П.', 4, '10:00', '11:00', 'Тренажёрный'],
            ['Функциональный', 'Олег Н.', 4, '18:00', '19:00', 'Бокс'],
            ['Full body', 'Сергей П.', 5, '07:00', '08:00', 'Тренажёрный'],
            ['Кроссфит', 'Олег Н.', 5, '19:00', '20:00', 'Бокс'],
            ['Силовой', 'Сергей П.', 6, '11:00', '12:00', 'Тренажёрный'],
            ['Open gym', 'Олег Н.', 7, '10:00', '12:00', 'Бокс']
        ],
        // YogaSpace
        [
            ['Хатха-йога', 'Ольга К.', 1, '09:00', '10:15', 'Зал света'],
            ['Виньяса', 'Ирина Л.', 1, '18:00', '19:15', 'Зал света'],
            ['Пилатес', 'Ольга К.', 2, '10:00', '11:00', 'Зал тишины'],
            ['Инь-йога', 'Ирина Л.', 2, '19:00', '20:15', 'Зал света'],
            ['Хатха-йога', 'Ольга К.', 3, '09:00', '10:15', 'Зал света'],
            ['Стретчинг', 'Ирина Л.', 3, '18:00', '19:00', 'Зал тишины'],
            ['Виньяса', 'Ольга К.', 4, '10:00', '11:15', 'Зал света'],
            ['Медитация', 'Ирина Л.', 4, '19:30', '20:15', 'Зал тишины'],
            ['Пилатес', 'Ольга К.', 5, '09:00', '10:00', 'Зал тишины'],
            ['Хатха-йога', 'Ирина Л.', 5, '18:00', '19:15', 'Зал света'],
            ['Виньяса flow', 'Ольга К.', 6, '11:00', '12:15', 'Зал света'],
            ['Инь-йога', 'Ирина Л.', 6, '16:00', '17:15', 'Зал тишины'],
            ['Мягкая практика', 'Ольга К.', 7, '10:00', '11:15', 'Зал света']
        ],
        // CrossFit Arena
        [
            ['WOD', 'Максим Б.', 1, '07:30', '08:30', 'Арена'],
            ['Gymnastics', 'Катя С.', 1, '18:00', '19:00', 'Арена'],
            ['Strength', 'Максим Б.', 2, '08:00', '09:00', 'Арена'],
            ['WOD', 'Катя С.', 2, '19:00', '20:00', 'Арена'],
            ['Endurance', 'Максим Б.', 3, '07:30', '08:30', 'Арена'],
            ['WOD', 'Катя С.', 3, '18:00', '19:00', 'Арена'],
            ['Strength', 'Максим Б.', 4, '08:00', '09:00', 'Арена'],
            ['WOD', 'Катя С.', 4, '19:00', '20:00', 'Арена'],
            ['WOD', 'Максим Б.', 5, '07:30', '08:30', 'Арена'],
            ['Open gym', 'Катя С.', 5, '18:00', '20:00', 'Арена'],
            ['Team WOD', 'Максим Б.', 6, '11:00', '12:00', 'Арена'],
            ['Mobility', 'Катя С.', 6, '16:00', '17:00', 'Арена'],
            ['Open gym', 'Максим Б.', 7, '10:00', '13:00', 'Арена']
        ]
    ];

    const list = schedules[variant] || schedules[0];
    list.forEach(item => {
        db.run(
            `INSERT INTO group_classes (club_id, title, trainer, day_of_week, start_time, end_time, room)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [clubId, item[0], item[1], item[2], item[3], item[4], item[5]]
        );
    });
}

const database = {
    getAllClubs: () => {
        return new Promise((resolve, reject) => {
            db.all(`
                SELECT c.*,
                       (SELECT COUNT(*) FROM clients WHERE club_id = c.id) as clients_count,
                       (SELECT COUNT(*) FROM clients WHERE club_id = c.id AND status = 'active') as active_clients
                FROM clubs c
                WHERE c.status = 'active'
                ORDER BY c.name
            `, [], (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    },

    getClubById: (id) => {
        return new Promise((resolve, reject) => {
            db.get(`
                SELECT c.*,
                       (SELECT COUNT(*) FROM clients WHERE club_id = c.id) as clients_count,
                       (SELECT COUNT(*) FROM clients WHERE club_id = c.id AND status = 'active') as active_clients
                FROM clubs c WHERE c.id = ?
            `, [id], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
    },

    getClubSchedule: (clubId) => {
        return new Promise((resolve, reject) => {
            db.all(`
                SELECT * FROM group_classes
                WHERE club_id = ?
                ORDER BY day_of_week, start_time
            `, [clubId], (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    },

    createUser: (username, password, role, clubId = null) => {
        return new Promise((resolve, reject) => {
            const salt = bcrypt.genSaltSync(10);
            const hash = bcrypt.hashSync(password, salt);
            db.run(
                'INSERT INTO users (username, password, role, club_id) VALUES (?, ?, ?, ?)',
                [username, hash, role, clubId],
                function (err) {
                    if (err) reject(err);
                    else resolve(this);
                }
            );
        });
    },

    authenticateUser: (username, password) => {
        return new Promise((resolve, reject) => {
            db.get('SELECT * FROM users WHERE username = ?', [username], (err, user) => {
                if (err) reject(err);
                else if (user && bcrypt.compareSync(password, user.password)) resolve(user);
                else resolve(null);
            });
        });
    },

    getAllClients: (clubId = null) => {
        return new Promise((resolve, reject) => {
            let sql = `
                SELECT c.*, cl.name as club_name, u.username as created_by_name,
                       (SELECT COUNT(*) FROM payments WHERE client_id = c.id) as payments_count,
                       (SELECT COUNT(*) FROM visits WHERE client_id = c.id) as visits_count
                FROM clients c
                LEFT JOIN clubs cl ON c.club_id = cl.id
                LEFT JOIN users u ON c.created_by = u.id
            `;
            const params = [];
            if (clubId) {
                sql += ` WHERE c.club_id = ?`;
                params.push(clubId);
            }
            sql += ` ORDER BY c.created_at DESC`;
            db.all(sql, params, (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    },

    getClientById: (id) => {
        return new Promise((resolve, reject) => {
            db.get(`
                SELECT c.*, cl.name as club_name, u.username as created_by_name
                FROM clients c
                LEFT JOIN clubs cl ON c.club_id = cl.id
                LEFT JOIN users u ON c.created_by = u.id
                WHERE c.id = ?
            `, [id], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
    },

    createClient: (clientData) => {
        return new Promise((resolve, reject) => {
            const {
                club_id, full_name, phone, birth_date, email, address,
                membership_type, start_date, price, notes, created_by
            } = clientData;

            if (!club_id) return reject(new Error('Не указан клуб'));

            db.run(`
                INSERT INTO clients (
                    club_id, full_name, phone, birth_date, email, address,
                    membership_type, start_date, price, notes, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                club_id, full_name, phone, birth_date, email, address,
                membership_type || 'monthly',
                start_date || new Date().toISOString().split('T')[0],
                price || 0, notes, created_by
            ], function (err) {
                if (err) reject(err);
                else {
                    const startDate = new Date(start_date || new Date());
                    const endDate = new Date(startDate);
                    switch (membership_type) {
                        case 'monthly': endDate.setMonth(endDate.getMonth() + 1); break;
                        case 'quarterly': endDate.setMonth(endDate.getMonth() + 3); break;
                        case 'yearly': endDate.setFullYear(endDate.getFullYear() + 1); break;
                        default: endDate.setMonth(endDate.getMonth() + 1);
                    }
                    db.run(`
                        INSERT INTO memberships (client_id, type, start_date, end_date, price)
                        VALUES (?, ?, ?, ?, ?)
                    `, [this.lastID, membership_type || 'monthly',
                        start_date || new Date().toISOString().split('T')[0],
                        endDate.toISOString().split('T')[0], price || 0]);
                    resolve(this);
                }
            });
        });
    },

    updateClient: (id, clientData) => {
        return new Promise((resolve, reject) => {
            const {
                club_id, full_name, phone, birth_date, email, address,
                membership_type, status, notes
            } = clientData;
            db.run(`
                UPDATE clients SET
                    club_id = COALESCE(?, club_id),
                    full_name = COALESCE(?, full_name),
                    phone = COALESCE(?, phone),
                    birth_date = COALESCE(?, birth_date),
                    email = COALESCE(?, email),
                    address = COALESCE(?, address),
                    membership_type = COALESCE(?, membership_type),
                    status = COALESCE(?, status),
                    notes = COALESCE(?, notes),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [club_id, full_name, phone, birth_date, email, address,
                membership_type, status, notes, id], function (err) {
                    if (err) reject(err);
                    else resolve(this);
                });
        });
    },

    deleteClient: (id) => {
        return new Promise((resolve, reject) => {
            db.run('DELETE FROM clients WHERE id = ?', [id], function (err) {
                if (err) reject(err);
                else resolve(this);
            });
        });
    },

    addPayment: (paymentData) => {
        return new Promise((resolve, reject) => {
            const { client_id, amount, payment_method, description, created_by } = paymentData;
            db.run(`
                INSERT INTO payments (client_id, amount, payment_method, description, created_by)
                VALUES (?, ?, ?, ?, ?)
            `, [client_id, amount, payment_method || 'cash', description, created_by],
                function (err) {
                    if (err) reject(err);
                    else resolve(this);
                });
        });
    },

    getClientPayments: (clientId) => {
        return new Promise((resolve, reject) => {
            db.all(`
                SELECT p.*, u.username as created_by_name
                FROM payments p
                LEFT JOIN users u ON p.created_by = u.id
                WHERE p.client_id = ?
                ORDER BY p.payment_date DESC
            `, [clientId], (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    },

    addVisit: (visitData) => {
        return new Promise((resolve, reject) => {
            const { client_id, created_by } = visitData;
            db.run(`INSERT INTO visits (client_id, created_by) VALUES (?, ?)`,
                [client_id, created_by], function (err) {
                    if (err) reject(err);
                    else resolve(this);
                });
        });
    },

    getClientVisits: (clientId) => {
        return new Promise((resolve, reject) => {
            db.all(`
                SELECT v.*, u.username as created_by_name
                FROM visits v
                LEFT JOIN users u ON v.created_by = u.id
                WHERE v.client_id = ?
                ORDER BY v.visit_date DESC, v.check_in_time DESC
            `, [clientId], (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    },

    searchClients: (query, clubId = null) => {
        return new Promise((resolve, reject) => {
            const searchTerm = `%${query}%`;
            let sql = `
                SELECT c.*, cl.name as club_name
                FROM clients c
                LEFT JOIN clubs cl ON c.club_id = cl.id
                WHERE (c.full_name LIKE ? OR c.phone LIKE ? OR c.email LIKE ?)
            `;
            const params = [searchTerm, searchTerm, searchTerm];
            if (clubId) {
                sql += ` AND c.club_id = ?`;
                params.push(clubId);
            }
            sql += ` ORDER BY c.full_name LIMIT 50`;
            db.all(sql, params, (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    },

    getStatistics: (clubId = null) => {
        return new Promise((resolve, reject) => {
            const stats = {};
            const clubFilter = clubId ? 'WHERE club_id = ?' : '';
            const clubParams = clubId ? [clubId] : [];

            db.get(`
                SELECT
                    COUNT(*) as total_clients,
                    SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active_clients,
                    SUM(CASE WHEN status = 'frozen' OR status = 'inactive' THEN 1 ELSE 0 END) as frozen_clients
                FROM clients ${clubFilter}
            `, clubParams, (err, row) => {
                if (err) reject(err);
                else {
                    stats.clients = row;

                    let visitsSql = `
                        SELECT COUNT(*) as total_visits_today
                        FROM visits v
                        JOIN clients c ON v.client_id = c.id
                        WHERE v.visit_date = CURRENT_DATE
                    `;
                    const visitsParams = [];
                    if (clubId) {
                        visitsSql += ` AND c.club_id = ?`;
                        visitsParams.push(clubId);
                    }

                    db.get(visitsSql, visitsParams, (err, row) => {
                        stats.visits_today = row ? row.total_visits_today : 0;

                        let paymentsSql = `
                            SELECT SUM(p.amount) as total_payments_month
                            FROM payments p
                            JOIN clients c ON p.client_id = c.id
                            WHERE strftime('%Y-%m', p.payment_date) = strftime('%Y-%m', 'now')
                        `;
                        const paymentsParams = [];
                        if (clubId) {
                            paymentsSql += ` AND c.club_id = ?`;
                            paymentsParams.push(clubId);
                        }

                        db.get(paymentsSql, paymentsParams, (err, row) => {
                            stats.monthly_income = row ? row.total_payments_month || 0 : 0;

                            let expiringSql = `
                                SELECT m.*, c.full_name, c.phone, cl.name as club_name
                                FROM memberships m
                                JOIN clients c ON m.client_id = c.id
                                LEFT JOIN clubs cl ON c.club_id = cl.id
                                WHERE m.end_date BETWEEN DATE('now') AND DATE('now', '+7 days')
                                AND m.status = 'active'
                            `;
                            const expiringParams = [];
                            if (clubId) {
                                expiringSql += ` AND c.club_id = ?`;
                                expiringParams.push(clubId);
                            }
                            expiringSql += ` ORDER BY m.end_date`;

                            db.all(expiringSql, expiringParams, (err, rows) => {
                                stats.expiring_soon = rows || [];
                                db.get(`SELECT COUNT(*) as total_clubs FROM clubs WHERE status = 'active'`, [], (err, row) => {
                                    stats.total_clubs = row ? row.total_clubs : 0;
                                    resolve(stats);
                                });
                            });
                        });
                    });
                }
            });
        });
    },

    getExpiringMemberships: (clubId = null) => {
        return new Promise((resolve, reject) => {
            let sql = `
                SELECT m.*, c.full_name, c.phone, c.email, cl.name as club_name
                FROM memberships m
                JOIN clients c ON m.client_id = c.id
                LEFT JOIN clubs cl ON c.club_id = cl.id
                WHERE m.end_date BETWEEN DATE('now') AND DATE('now', '+7 days')
                AND m.status = 'active'
            `;
            const params = [];
            if (clubId) {
                sql += ` AND c.club_id = ?`;
                params.push(clubId);
            }
            sql += ` ORDER BY m.end_date`;
            db.all(sql, params, (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    }
};

module.exports = database;
