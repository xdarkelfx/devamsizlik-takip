require('dotenv').config();

const express = require('express');
const path = require('path');
const multer = require('multer');
const XLSX = require('xlsx');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const { initializeDatabase, queryAll, queryOne, runSql } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'devamsizlik-takip-gizli-anahtar-2024';

// Middleware
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Dosya yükleme ayarı
const upload = multer({
  dest: path.join(__dirname, 'uploads/'),
  limits: { fileSize: 5 * 1024 * 1024 }
});

const fs = require('fs');
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// ==================== AUTH MIDDLEWARE ====================

function authenticateToken(req, res, next) {
  const token = req.cookies.token || req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Giriş yapmanız gerekiyor' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(403).json({ error: 'Oturum süresi dolmuş, tekrar giriş yapın' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Bu işlem için yetkiniz yok' });
  next();
}

// ==================== AUTH ROUTES ====================

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  const user = await queryOne('SELECT * FROM users WHERE username = ?', [username]);
  if (!user) return res.status(401).json({ error: 'Kullanıcı bulunamadı' });
  if (!bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: 'Şifre hatalı' });

  const token = jwt.sign(
    { id: user.id, username: user.username, full_name: user.full_name, role: user.role },
    JWT_SECRET, { expiresIn: '12h' }
  );
  res.cookie('token', token, { httpOnly: true, maxAge: 12 * 60 * 60 * 1000 });
  res.json({ message: 'Giriş başarılı', user: { id: user.id, username: user.username, full_name: user.full_name, role: user.role }, token });
});

app.post('/api/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ message: 'Çıkış yapıldı' });
});

app.get('/api/me', authenticateToken, (req, res) => {
  res.json({ user: req.user });
});

// ==================== CLASS ROUTES ====================

app.get('/api/classes', authenticateToken, async (req, res) => {
  if (req.user.role === 'admin') {
    const classes = await queryAll(`
      SELECT c.*, COUNT(s.id) as student_count
      FROM classes c LEFT JOIN students s ON s.class_id = c.id
      GROUP BY c.id ORDER BY c.name
    `);
    return res.json(classes);
  }
  const classes = await queryAll(`
    SELECT c.*, COUNT(s.id) as student_count
    FROM classes c JOIN teacher_classes tc ON tc.class_id = c.id
    LEFT JOIN students s ON s.class_id = c.id
    WHERE tc.teacher_id = ? GROUP BY c.id ORDER BY c.name
  `, [req.user.id]);
  res.json(classes);
});

app.post('/api/classes', authenticateToken, requireAdmin, async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Sınıf adı gerekli' });
  try {
    const result = await runSql('INSERT INTO classes (name) VALUES (?)', [name.trim()]);
    res.json({ id: result.lastInsertRowid, name: name.trim(), message: 'Sınıf oluşturuldu' });
  } catch (err) {
    if (err.message.includes('UNIQUE')) return res.status(400).json({ error: 'Bu isimde bir sınıf zaten var' });
    res.status(500).json({ error: 'Bir hata oluştu' });
  }
});

app.delete('/api/classes/:id', authenticateToken, requireAdmin, async (req, res) => {
  await runSql('DELETE FROM classes WHERE id = ?', [req.params.id]);
  res.json({ message: 'Sınıf silindi' });
});

// ==================== STUDENT ROUTES ====================

app.get('/api/classes/:id/students', authenticateToken, async (req, res) => {
  const classId = req.params.id;
  if (req.user.role === 'teacher') {
    const hasAccess = await queryOne('SELECT 1 as ok FROM teacher_classes WHERE teacher_id = ? AND class_id = ?', [req.user.id, classId]);
    if (!hasAccess) return res.status(403).json({ error: 'Bu sınıfa erişim yetkiniz yok' });
  }
  const students = await queryAll('SELECT * FROM students WHERE class_id = ? ORDER BY student_no, full_name', [classId]);
  res.json(students);
});

app.post('/api/classes/:id/students', authenticateToken, requireAdmin, async (req, res) => {
  const { full_name, student_no } = req.body;
  const result = await runSql('INSERT INTO students (class_id, full_name, student_no) VALUES (?, ?, ?)',
    [req.params.id, full_name, student_no || null]);
  res.json({ id: result.lastInsertRowid, message: 'Öğrenci eklendi' });
});

app.delete('/api/students/:id', authenticateToken, requireAdmin, async (req, res) => {
  await runSql('DELETE FROM students WHERE id = ?', [req.params.id]);
  res.json({ message: 'Öğrenci silindi' });
});

// ==================== FILE UPLOAD ====================

app.post('/api/classes/:id/upload', authenticateToken, requireAdmin, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Dosya seçilmedi' });
  try {
    const workbook = XLSX.readFile(req.file.path);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const data = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    const classId = req.params.id;
    let count = 0;

    for (const row of data) {
      if (!row || row.length < 2) continue;
      const studentNo = parseInt(row[0]) || null;
      const fullName = String(row[1]).trim();
      if (!fullName || fullName === 'Ad Soyad' || fullName === 'Öğrenci Adı' || fullName === 'İsim') continue;
      await runSql('INSERT INTO students (class_id, student_no, full_name) VALUES (?, ?, ?)', [classId, studentNo, fullName]);
      count++;
    }
    fs.unlinkSync(req.file.path);
    res.json({ message: `${count} öğrenci başarıyla yüklendi`, count });
  } catch (err) {
    console.error('Dosya yükleme hatası:', err);
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: 'Dosya işlenirken hata oluştu: ' + err.message });
  }
});

// ==================== ABSENCE ROUTES ====================

app.post('/api/absences', authenticateToken, async (req, res) => {
  const { class_id, absence_date, absent_student_ids, note } = req.body;

  if (req.user.role === 'teacher') {
    const hasAccess = await queryOne('SELECT 1 as ok FROM teacher_classes WHERE teacher_id = ? AND class_id = ?', [req.user.id, class_id]);
    if (!hasAccess) return res.status(403).json({ error: 'Bu sınıfa erişim yetkiniz yok' });
  }

  try {
    // Önce bu öğretmenin bu tarih ve sınıf için eski kayıtlarını sil
    await runSql('DELETE FROM absences WHERE class_id = ? AND absence_date = ? AND teacher_id = ?',
      [class_id, absence_date, req.user.id]);

    for (const studentId of absent_student_ids) {
      await runSql('INSERT OR REPLACE INTO absences (student_id, class_id, teacher_id, absence_date, note) VALUES (?, ?, ?, ?, ?)',
        [studentId, class_id, req.user.id, absence_date, note || '']);
    }
    res.json({ message: `${absent_student_ids.length} öğrenci devamsız olarak kaydedildi` });
  } catch (err) {
    console.error('Devamsızlık kayıt hatası:', err);
    res.status(500).json({ error: 'Kayıt sırasında hata oluştu' });
  }
});

app.get('/api/absences', authenticateToken, async (req, res) => {
  const { class_id, date, start_date, end_date } = req.query;

  let query = `
    SELECT a.*, s.full_name as student_name, s.student_no, c.name as class_name, u.full_name as teacher_name
    FROM absences a
    JOIN students s ON s.id = a.student_id
    JOIN classes c ON c.id = a.class_id
    JOIN users u ON u.id = a.teacher_id WHERE 1=1
  `;
  const params = [];
  if (class_id) { query += ' AND a.class_id = ?'; params.push(class_id); }
  if (date) { query += ' AND a.absence_date = ?'; params.push(date); }
  if (start_date) { query += ' AND a.absence_date >= ?'; params.push(start_date); }
  if (end_date) { query += ' AND a.absence_date <= ?'; params.push(end_date); }
  if (req.user.role === 'teacher') {
    query += ' AND a.class_id IN (SELECT class_id FROM teacher_classes WHERE teacher_id = ?)';
    params.push(req.user.id);
  }
  query += ' ORDER BY a.absence_date DESC, c.name, s.student_no, s.full_name';

  res.json(await queryAll(query, params));
});

app.get('/api/absences/ids', authenticateToken, async (req, res) => {
  const { class_id, date } = req.query;
  if (!class_id || !date) return res.status(400).json({ error: 'class_id ve date gerekli' });
  const ids = await queryAll('SELECT student_id FROM absences WHERE class_id = ? AND absence_date = ?', [class_id, date]);
  res.json(ids.map(r => r.student_id));
});

// ==================== REPORT ROUTES ====================

app.get('/api/reports/today', authenticateToken, async (req, res) => {
  const today = new Date().toISOString().split('T')[0];

  const summary = await queryAll(`
    SELECT c.id as class_id, c.name as class_name,
           (SELECT COUNT(DISTINCT a2.student_id) FROM absences a2 WHERE a2.class_id = c.id AND a2.absence_date = ?) as absent_count,
           (SELECT COUNT(*) FROM students WHERE class_id = c.id) as total_students
    FROM classes c ORDER BY c.name
  `, [today]);

  const recentAbsences = await queryAll(`
    SELECT a.*, s.full_name as student_name, s.student_no, c.name as class_name, u.full_name as teacher_name
    FROM absences a
    JOIN students s ON s.id = a.student_id
    JOIN classes c ON c.id = a.class_id
    JOIN users u ON u.id = a.teacher_id
    WHERE a.absence_date = ?
    ORDER BY a.created_at DESC
  `, [today]);

  res.json({ date: today, summary, recentAbsences });
});

app.get('/api/reports/class/:id', authenticateToken, async (req, res) => {
  const { start_date, end_date } = req.query;
  const classId = req.params.id;

  let dateCondition = '';
  const params = [classId];
  if (start_date) { dateCondition += ' AND a.absence_date >= ?'; params.push(start_date); }
  if (end_date) { dateCondition += ' AND a.absence_date <= ?'; params.push(end_date); }

  const report = await queryAll(`
    SELECT s.id as student_id, s.full_name, s.student_no,
           (SELECT COUNT(*) FROM absences a WHERE a.student_id = s.id ${dateCondition}) as absence_count
    FROM students s WHERE s.class_id = ? ORDER BY s.student_no, s.full_name
  `, params);

  const className = await queryOne('SELECT name FROM classes WHERE id = ?', [classId]);
  res.json({ class_name: className?.name, students: report });
});

app.get('/api/reports/student/:id', authenticateToken, async (req, res) => {
  const studentId = req.params.id;
  const student = await queryOne(`
    SELECT s.*, c.name as class_name FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = ?
  `, [studentId]);
  if (!student) return res.status(404).json({ error: 'Öğrenci bulunamadı' });

  const absences = await queryAll(`
    SELECT a.absence_date, a.note, u.full_name as teacher_name
    FROM absences a JOIN users u ON u.id = a.teacher_id
    WHERE a.student_id = ? ORDER BY a.absence_date DESC
  `, [studentId]);

  res.json({ student, absences, total: absences.length });
});

app.get('/api/reports/summary', authenticateToken, async (req, res) => {
  const { start_date, end_date } = req.query;

  let dateFilter = '';
  const params = [];
  if (start_date) { dateFilter += ' AND a.absence_date >= ?'; params.push(start_date); }
  if (end_date) { dateFilter += ' AND a.absence_date <= ?'; params.push(end_date); }

  const totalAbsences = await queryOne(`SELECT COUNT(*) as count FROM absences a WHERE 1=1 ${dateFilter}`, params);
  const totalStudents = await queryOne('SELECT COUNT(*) as count FROM students');
  const totalClasses = await queryOne('SELECT COUNT(*) as count FROM classes');

  const topAbsentees = await queryAll(`
    SELECT s.full_name, s.student_no, c.name as class_name, COUNT(a.id) as absence_count
    FROM absences a JOIN students s ON s.id = a.student_id JOIN classes c ON c.id = a.class_id
    WHERE 1=1 ${dateFilter}
    GROUP BY a.student_id ORDER BY absence_count DESC LIMIT 10
  `, params);

  res.json({ totalAbsences: totalAbsences?.count || 0, totalStudents: totalStudents?.count || 0, totalClasses: totalClasses?.count || 0, topAbsentees });
});

// ==================== EXCEL EXPORT ====================

app.get('/api/export/absences', authenticateToken, async (req, res) => {
  const { class_id, start_date, end_date } = req.query;

  let query = `
    SELECT c.name as 'Sınıf', s.student_no as 'No', s.full_name as 'Ad Soyad',
           a.absence_date as 'Tarih', u.full_name as 'Kaydeden', a.note as 'Not'
    FROM absences a
    JOIN students s ON s.id = a.student_id
    JOIN classes c ON c.id = a.class_id
    JOIN users u ON u.id = a.teacher_id WHERE 1=1
  `;
  const params = [];
  if (class_id) { query += ' AND a.class_id = ?'; params.push(class_id); }
  if (start_date) { query += ' AND a.absence_date >= ?'; params.push(start_date); }
  if (end_date) { query += ' AND a.absence_date <= ?'; params.push(end_date); }
  query += ' ORDER BY c.name, a.absence_date, s.student_no';

  const data = await queryAll(query, params);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data);
  ws['!cols'] = [{ wch: 10 }, { wch: 8 }, { wch: 25 }, { wch: 12 }, { wch: 20 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Devamsızlık Raporu');

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename=devamsizlik-raporu.xlsx');
  res.send(Buffer.from(buffer));
});

// ==================== USER MANAGEMENT ====================

app.get('/api/users', authenticateToken, requireAdmin, async (req, res) => {
  const users = await queryAll(`
    SELECT u.id, u.username, u.full_name, u.role, u.created_at,
           GROUP_CONCAT(c.name) as assigned_classes
    FROM users u
    LEFT JOIN teacher_classes tc ON tc.teacher_id = u.id
    LEFT JOIN classes c ON c.id = tc.class_id
    GROUP BY u.id ORDER BY u.role, u.full_name
  `);
  res.json(users);
});

app.post('/api/users', authenticateToken, requireAdmin, async (req, res) => {
  const { username, password, full_name, role, class_ids } = req.body;
  try {
    const hash = bcrypt.hashSync(password, 10);
    const result = await runSql('INSERT INTO users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?)',
      [username, hash, full_name, role || 'teacher']);

    if (class_ids && class_ids.length > 0) {
      for (const cid of class_ids) {
        await runSql('INSERT INTO teacher_classes (teacher_id, class_id) VALUES (?, ?)', [result.lastInsertRowid, cid]);
      }
    }
    res.json({ id: result.lastInsertRowid, message: 'Kullanıcı oluşturuldu' });
  } catch (err) {
    if (err.message.includes('UNIQUE')) return res.status(400).json({ error: 'Bu kullanıcı adı zaten kullanılıyor' });
    res.status(500).json({ error: 'Bir hata oluştu' });
  }
});

app.put('/api/users/:id', authenticateToken, requireAdmin, async (req, res) => {
  const { full_name, password, class_ids } = req.body;
  const userId = req.params.id;

  if (full_name) await runSql('UPDATE users SET full_name = ? WHERE id = ?', [full_name, userId]);
  if (password) {
    const hash = bcrypt.hashSync(password, 10);
    await runSql('UPDATE users SET password_hash = ? WHERE id = ?', [hash, userId]);
  }
  if (class_ids !== undefined) {
    await runSql('DELETE FROM teacher_classes WHERE teacher_id = ?', [userId]);
    for (const cid of class_ids) {
      await runSql('INSERT INTO teacher_classes (teacher_id, class_id) VALUES (?, ?)', [userId, cid]);
    }
  }
  res.json({ message: 'Kullanıcı güncellendi' });
});

app.delete('/api/users/:id', authenticateToken, requireAdmin, async (req, res) => {
  if (parseInt(req.params.id) === req.user.id) return res.status(400).json({ error: 'Kendinizi silemezsiniz' });
  await runSql('DELETE FROM users WHERE id = ?', [req.params.id]);
  res.json({ message: 'Kullanıcı silindi' });
});

// ==================== SEARCH ====================

app.get('/api/search/students', authenticateToken, async (req, res) => {
  const { q } = req.query;
  if (!q || q.length < 2) return res.json([]);
  const students = await queryAll(`
    SELECT s.*, c.name as class_name FROM students s
    JOIN classes c ON c.id = s.class_id
    WHERE s.full_name LIKE ? ORDER BY c.name, s.student_no LIMIT 20
  `, [`%${q}%`]);
  res.json(students);
});

// ==================== START SERVER ====================

async function start() {
  await initializeDatabase();

  const HOST = '0.0.0.0';
  app.listen(PORT, HOST, () => {
    // Ağ IP adresini bul
    const os = require('os');
    const nets = os.networkInterfaces();
    let localIP = 'bilinmiyor';
    for (const name of Object.keys(nets)) {
      for (const net of nets[name]) {
        if (net.family === 'IPv4' && !net.internal) {
          localIP = net.address;
          break;
        }
      }
      if (localIP !== 'bilinmiyor') break;
    }

    console.log(`\n🏫 Devamsızlık Takip Sistemi çalışıyor!`);
    console.log(`📍 Yerel:  http://localhost:${PORT}`);
    console.log(`🌐 Ağ:    http://${localIP}:${PORT}`);
    console.log(`👤 Varsayılan giriş: admin / admin123`);
    console.log(`\n💡 Öğretmenler bu adresi kullanarak giriş yapabilir:`);
    console.log(`   http://${localIP}:${PORT}\n`);
  });
}

start();
