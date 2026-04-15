const { createClient } = require('@libsql/client');
const bcrypt = require('bcryptjs');

let client = null;

function getClient() {
  if (!client) {
    client = createClient({
      url: process.env.TURSO_DATABASE_URL || 'file:devamsizlik.db',
      authToken: process.env.TURSO_AUTH_TOKEN || undefined,
      intMode: 'number'
    });
  }
  return client;
}

async function initializeDatabase() {
  const db = getClient();

  await db.execute('PRAGMA foreign_keys = ON');

  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'teacher')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS teacher_classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
      UNIQUE(teacher_id, class_id)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL,
      full_name TEXT NOT NULL,
      student_no INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS absences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      teacher_id INTEGER NOT NULL,
      absence_date DATE NOT NULL,
      note TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
      FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(student_id, absence_date)
    )
  `);

  // Indexes
  try { await db.execute('CREATE INDEX IF NOT EXISTS idx_absences_date ON absences(absence_date)'); } catch(e) {}
  try { await db.execute('CREATE INDEX IF NOT EXISTS idx_absences_class ON absences(class_id)'); } catch(e) {}
  try { await db.execute('CREATE INDEX IF NOT EXISTS idx_absences_student ON absences(student_id)'); } catch(e) {}
  try { await db.execute('CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id)'); } catch(e) {}

  // Varsayılan admin kullanıcısı oluştur (yoksa)
  const adminCheck = await db.execute({
    sql: 'SELECT id FROM users WHERE username = ?',
    args: ['admin']
  });

  if (adminCheck.rows.length === 0) {
    const hash = bcrypt.hashSync('admin123', 10);
    await db.execute({
      sql: 'INSERT INTO users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?)',
      args: ['admin', hash, 'Müdür Yardımcısı', 'admin']
    });
    console.log('✅ Varsayılan admin kullanıcısı oluşturuldu (admin / admin123)');
  }

  console.log('✅ Veritabanı başarıyla başlatıldı');
}

// Yardımcı: Sorgu çalıştırır, tüm sonuçları döndürür
async function queryAll(sql, params = []) {
  const db = getClient();
  const result = await db.execute({ sql, args: params });
  return result.rows;
}

// Yardımcı: Sorgu çalıştırır, tek sonuç döndürür
async function queryOne(sql, params = []) {
  const results = await queryAll(sql, params);
  return results.length > 0 ? results[0] : null;
}

// Yardımcı: INSERT/UPDATE/DELETE çalıştırır
async function runSql(sql, params = []) {
  const db = getClient();
  const result = await db.execute({ sql, args: params });
  return { lastInsertRowid: result.lastInsertRowid ? Number(result.lastInsertRowid) : null };
}

module.exports = { initializeDatabase, queryAll, queryOne, runSql };
