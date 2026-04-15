// ==================== TEACHER PANEL JS ====================

const user = requireAuth();
if (!user) throw new Error('Unauthorized');

// Sidebar & Mobile Header
document.getElementById('sidebarContainer').innerHTML = renderSidebar(user, 'attendance');
document.getElementById('mobileHeaderContainer').innerHTML = renderMobileHeader('Yoklama');

// Bugünün tarihi
document.getElementById('dateSelect').value = getTodayStr();

let allStudents = [];
let absentIds = new Set();

// ==================== LOAD CLASSES ====================

async function loadClasses() {
  try {
    const classes = await api('/api/classes');
    const select = document.getElementById('classSelect');

    if (classes.length === 0) {
      select.innerHTML = '<option value="">Atanmış sınıf yok</option>';
      return;
    }

    select.innerHTML = '<option value="">Sınıf seçin...</option>' +
      classes.map(c => `<option value="${c.id}">${c.name} (${c.student_count} öğrenci)</option>`).join('');

    // Tek sınıf varsa otomatik seç
    if (classes.length === 1) {
      select.value = classes[0].id;
      loadStudentsForAttendance();
    }
  } catch (err) {
    showToast('Sınıflar yüklenirken hata: ' + err.message, 'error');
  }
}

// ==================== LOAD STUDENTS ====================

async function loadStudentsForAttendance() {
  const classId = document.getElementById('classSelect').value;
  const date = document.getElementById('dateSelect').value;

  if (!classId) {
    document.getElementById('studentListArea').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📋</div>
        <p>Sınıf seçerek yoklama almaya başlayın</p>
      </div>
    `;
    document.getElementById('attendanceStats').style.display = 'none';
    document.getElementById('saveBtn').disabled = true;
    return;
  }

  try {
    // Öğrencileri yükle
    allStudents = await api(`/api/classes/${classId}/students`);

    // Daha önce kaydedilmiş devamsızlıkları yükle
    const existingAbsent = await api(`/api/absences/ids?class_id=${classId}&date=${date}`);
    absentIds = new Set(existingAbsent);

    renderStudentList();
    document.getElementById('saveBtn').disabled = false;
    document.getElementById('attendanceStats').style.display = 'grid';

  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==================== RENDER STUDENT LIST ====================

function renderStudentList() {
  const area = document.getElementById('studentListArea');

  if (allStudents.length === 0) {
    area.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">👩‍🎓</div>
        <p>Bu sınıfta henüz öğrenci yok</p>
      </div>
    `;
    return;
  }

  area.innerHTML = `
    <div style="margin-bottom:var(--space-md);display:flex;justify-content:space-between;align-items:center;">
      <p style="color:var(--text-secondary);font-size:var(--font-size-sm);">
        💡 Gelmeyen öğrenciye tıklayarak <span style="color:var(--accent-danger);">devamsız</span> olarak işaretleyin
      </p>
      <div style="display:flex;gap:var(--space-sm);">
        <button class="btn btn-sm btn-outline" onclick="selectNone()">Tümünü Temizle</button>
        <button class="btn btn-sm btn-outline" onclick="selectAll()">Tümünü İşaretle</button>
      </div>
    </div>
    <div class="student-list">
      ${allStudents.map(s => `
        <div class="student-item ${absentIds.has(s.id) ? 'absent' : ''}" 
             data-id="${s.id}" 
             onclick="toggleAbsent(${s.id}, this)">
          <div class="student-no">${s.student_no || '-'}</div>
          <div class="student-name">${s.full_name}</div>
          <div class="student-status"></div>
        </div>
      `).join('')}
    </div>
  `;

  updateStats();
}

// ==================== TOGGLE ABSENT ====================

function toggleAbsent(studentId, el) {
  if (absentIds.has(studentId)) {
    absentIds.delete(studentId);
    el.classList.remove('absent');
  } else {
    absentIds.add(studentId);
    el.classList.add('absent');
  }
  updateStats();
}

function selectAll() {
  allStudents.forEach(s => absentIds.add(s.id));
  renderStudentList();
}

function selectNone() {
  absentIds.clear();
  renderStudentList();
}

function updateStats() {
  const total = allStudents.length;
  const absent = absentIds.size;
  const present = total - absent;

  document.getElementById('totalCount').textContent = total;
  document.getElementById('absentCount').textContent = absent;
  document.getElementById('presentCount').textContent = present;
}

// ==================== SAVE ATTENDANCE ====================

async function saveAttendance() {
  const classId = document.getElementById('classSelect').value;
  const date = document.getElementById('dateSelect').value;

  if (!classId) { showToast('Sınıf seçin', 'error'); return; }
  if (!date) { showToast('Tarih seçin', 'error'); return; }

  const btn = document.getElementById('saveBtn');
  btn.disabled = true;
  btn.textContent = '⏳ Kaydediliyor...';

  try {
    await api('/api/absences', {
      method: 'POST',
      body: JSON.stringify({
        class_id: parseInt(classId),
        absence_date: date,
        absent_student_ids: Array.from(absentIds)
      })
    });

    const absentCount = absentIds.size;
    if (absentCount === 0) {
      showToast('Yoklama kaydedildi — Tüm öğrenciler gelmiş ✅', 'success');
    } else {
      showToast(`${absentCount} öğrenci devamsız olarak kaydedildi`, 'success');
    }
  } catch (err) {
    showToast('Kayıt hatası: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 Kaydet';
  }
}

// ==================== INIT ====================

loadClasses();
