// ==================== ADMIN PANEL JS ====================

const user = requireAuth('admin');
if (!user) throw new Error('Unauthorized');

// Sidebar & Mobile Header
document.getElementById('sidebarContainer').innerHTML = renderSidebar(user, 'dashboard');
document.getElementById('mobileHeaderContainer').innerHTML = renderMobileHeader('Yönetim Paneli');
document.getElementById('dashDate').textContent = formatDate(getTodayStr()) + ' — Bugünkü Devamsızlık Özeti';

let currentUploadClassId = null;
let selectedTeacherClasses = [];
let refreshInterval = null;

// ==================== SECTION SWITCHING ====================

function switchSection(section) {
  document.querySelectorAll('#mainTabs .tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`#mainTabs .tab[data-section="${section}"]`).classList.add('active');

  document.querySelectorAll('.main-content > .tab-content').forEach(c => c.classList.remove('active'));
  document.getElementById(`section-${section}`).classList.add('active');

  // Sidebar nav items
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  if (section === 'dashboard') {
    loadDashboard();
  } else if (section === 'manage') {
    loadClasses();
    loadTeachers();
  }
}

function switchManageTab(tab) {
  document.querySelectorAll('#manageTabs .tab').forEach(t => t.classList.remove('active'));
  event.target.classList.add('active');

  document.querySelectorAll('#section-manage .tab-content').forEach(c => c.classList.remove('active'));
  document.getElementById(`manageTab-${tab}`).classList.add('active');
}

// ==================== DASHBOARD ====================

async function loadDashboard() {
  try {
    const data = await api('/api/reports/today');
    const summary = await api('/api/reports/summary');

    // Stats
    const totalAbsent = data.recentAbsences.length;
    const classesWithAbsent = data.summary.filter(s => s.absent_count > 0).length;

    document.getElementById('statsGrid').innerHTML = `
      <div class="stat-card">
        <div class="stat-icon purple">📚</div>
        <div class="stat-content">
          <div class="stat-value">${summary.totalClasses}</div>
          <div class="stat-label">Toplam Sınıf</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon green">👩‍🎓</div>
        <div class="stat-content">
          <div class="stat-value">${summary.totalStudents}</div>
          <div class="stat-label">Toplam Öğrenci</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon red">⚠️</div>
        <div class="stat-content">
          <div class="stat-value">${totalAbsent}</div>
          <div class="stat-label">Bugün Devamsız</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon yellow">🏫</div>
        <div class="stat-content">
          <div class="stat-value">${classesWithAbsent}</div>
          <div class="stat-label">Devamsızlık Olan Sınıf</div>
        </div>
      </div>
    `;

    // Sınıf özet tablosu
    const tbody = document.getElementById('classSummaryBody');
    if (data.summary.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state"><p>Henüz sınıf oluşturulmamış</p></td></tr>';
    } else {
      tbody.innerHTML = data.summary.map(s => {
        const present = s.total_students - s.absent_count;
        const rate = s.total_students > 0 ? ((s.absent_count / s.total_students) * 100).toFixed(1) : 0;
        const barColor = rate > 20 ? 'red' : rate > 10 ? 'yellow' : 'green';
        return `
          <tr>
            <td><strong>${s.class_name}</strong></td>
            <td>${s.total_students}</td>
            <td><span class="badge badge-red">${s.absent_count}</span></td>
            <td><span class="badge badge-green">${present}</span></td>
            <td>
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="min-width:40px;">%${rate}</span>
                <div class="progress-bar-container" style="flex:1;">
                  <div class="progress-bar ${barColor}" style="width:${rate}%"></div>
                </div>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    // Bugünkü devamsızlıklar timeline
    const timeline = document.getElementById('absenceTimeline');
    document.getElementById('todayAbsentCount').textContent = totalAbsent;

    if (data.recentAbsences.length === 0) {
      timeline.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">✅</div>
          <p>Bugün henüz devamsızlık kaydı yok</p>
        </div>
      `;
    } else {
      timeline.innerHTML = data.recentAbsences.map(a => {
        const time = a.created_at ? new Date(a.created_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';
        return `
          <div class="timeline-item">
            <span class="timeline-time">${time}</span>
            <div class="timeline-info">
              <span class="timeline-class">${a.class_name}</span>
              <span class="timeline-student">${a.student_name}${a.student_no ? ' (' + a.student_no + ')' : ''}</span>
            </div>
            <span class="badge badge-red">Devamsız</span>
          </div>
        `;
      }).join('');
    }

  } catch (err) {
    showToast('Dashboard yüklenirken hata: ' + err.message, 'error');
  }
}

// ==================== CLASS MANAGEMENT ====================

async function loadClasses() {
  try {
    const classes = await api('/api/classes');
    const container = document.getElementById('classesManageList');

    if (classes.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📚</div>
          <p>Henüz sınıf eklenmemiş</p>
          <p>Yukarıdaki "Yeni Sınıf" butonuyla başlayın</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>Sınıf</th>
              <th>Öğrenci Sayısı</th>
              <th>İşlemler</th>
            </tr>
          </thead>
          <tbody>
            ${classes.map(c => `
              <tr>
                <td><strong style="font-size:var(--font-size-lg);">${c.name}</strong></td>
                <td><span class="badge badge-purple">${c.student_count} öğrenci</span></td>
                <td>
                  <div style="display:flex;gap:var(--space-sm);flex-wrap:wrap;">
                    <button class="btn btn-sm btn-outline" onclick="viewStudents(${c.id}, '${c.name}')">👁 Öğrenciler</button>
                    <button class="btn btn-sm btn-success" onclick="openUploadModal(${c.id}, '${c.name}')">📄 Liste Yükle</button>
                    <button class="btn btn-sm btn-danger" onclick="deleteClass(${c.id}, '${c.name}')">🗑 Sil</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    showToast('Sınıflar yüklenirken hata: ' + err.message, 'error');
  }
}

function openAddClassModal() {
  document.getElementById('className').value = '';
  openModal('addClassModal');
}

async function addClass() {
  const name = document.getElementById('className').value.trim();
  if (!name) { showToast('Sınıf adı girin', 'error'); return; }

  try {
    await api('/api/classes', { method: 'POST', body: JSON.stringify({ name }) });
    showToast(`"${name}" sınıfı oluşturuldu`, 'success');
    closeModal('addClassModal');
    loadClasses();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteClass(id, name) {
  if (!confirm(`"${name}" sınıfını silmek istediğinize emin misiniz?\nTüm öğrenciler ve devamsızlık kayıtları silinecek!`)) return;

  try {
    await api(`/api/classes/${id}`, { method: 'DELETE' });
    showToast(`"${name}" silindi`, 'success');
    loadClasses();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==================== STUDENT UPLOAD ====================

function openUploadModal(classId, className) {
  currentUploadClassId = classId;
  document.getElementById('uploadClassName').textContent = className;
  document.getElementById('fileInput').value = '';
  document.getElementById('selectedFileName').style.display = 'none';
  document.getElementById('uploadBtn').disabled = true;
  openModal('uploadStudentsModal');
}

function handleFileSelected(input) {
  if (input.files.length > 0) {
    document.getElementById('selectedFileName').textContent = '📎 ' + input.files[0].name;
    document.getElementById('selectedFileName').style.display = 'block';
    document.getElementById('uploadBtn').disabled = false;
  }
}

async function uploadStudents() {
  const fileInput = document.getElementById('fileInput');
  if (!fileInput.files.length) { showToast('Dosya seçin', 'error'); return; }

  const formData = new FormData();
  formData.append('file', fileInput.files[0]);

  try {
    const data = await api(`/api/classes/${currentUploadClassId}/upload`, {
      method: 'POST',
      body: formData,
      headers: {} // Content-Type otomatik ayarlanacak
    });
    showToast(data.message, 'success');
    closeModal('uploadStudentsModal');
    loadClasses();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function viewStudents(classId, className) {
  document.getElementById('studentListTitle').textContent = className + ' — Öğrenci Listesi';
  document.getElementById('studentListContent').innerHTML = '<div class="loading-spinner"></div>';
  openModal('studentListModal');

  try {
    const students = await api(`/api/classes/${classId}/students`);
    if (students.length === 0) {
      document.getElementById('studentListContent').innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">👩‍🎓</div>
          <p>Bu sınıfta öğrenci yok</p>
        </div>
      `;
      return;
    }

    document.getElementById('studentListContent').innerHTML = `
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr><th>#</th><th>Öğrenci No</th><th>Ad Soyad</th><th>Sil</th></tr>
          </thead>
          <tbody>
            ${students.map((s, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${s.student_no || '-'}</td>
                <td>${s.full_name}</td>
                <td><button class="btn btn-sm btn-danger" onclick="deleteStudent(${s.id})">🗑</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteStudent(id) {
  if (!confirm('Bu öğrenciyi silmek istediğinize emin misiniz?')) return;
  try {
    await api(`/api/students/${id}`, { method: 'DELETE' });
    showToast('Öğrenci silindi', 'success');
    closeModal('studentListModal');
    loadClasses();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==================== TEACHER MANAGEMENT ====================

async function loadTeachers() {
  try {
    const users = await api('/api/users');
    const teachers = users.filter(u => u.role === 'teacher');
    const tbody = document.getElementById('teachersBody');

    if (teachers.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-state"><p>Henüz öğretmen eklenmemiş</p></td></tr>';
      return;
    }

    tbody.innerHTML = teachers.map(t => `
      <tr>
        <td><strong>${t.full_name}</strong></td>
        <td><span style="color:var(--text-secondary);">${t.username}</span></td>
        <td>
          ${t.assigned_classes
            ? t.assigned_classes.split(',').map(c => `<span class="badge badge-purple" style="margin:2px;">${c}</span>`).join('')
            : '<span style="color:var(--text-muted);">Atanmamış</span>'
          }
        </td>
        <td>
          <div style="display:flex;gap:var(--space-sm);">
            <button class="btn btn-sm btn-outline" onclick="editTeacher(${t.id})">✏️ Düzenle</button>
            <button class="btn btn-sm btn-danger" onclick="deleteTeacher(${t.id}, '${t.full_name}')">🗑 Sil</button>
          </div>
        </td>
      </tr>
    `).join('');
  } catch (err) {
    showToast('Öğretmenler yüklenirken hata: ' + err.message, 'error');
  }
}

async function openAddTeacherModal() {
  document.getElementById('teacherName').value = '';
  document.getElementById('teacherUsername').value = '';
  document.getElementById('teacherPassword').value = '';
  selectedTeacherClasses = [];

  // Sınıfları yükle
  const classes = await api('/api/classes');
  document.getElementById('classChips').innerHTML = classes.map(c => `
    <span class="chip" data-id="${c.id}" onclick="toggleClassChip(this, ${c.id})">${c.name}</span>
  `).join('');

  openModal('addTeacherModal');
}

function toggleClassChip(el, classId) {
  el.classList.toggle('selected');
  if (el.classList.contains('selected')) {
    selectedTeacherClasses.push(classId);
  } else {
    selectedTeacherClasses = selectedTeacherClasses.filter(id => id !== classId);
  }
}

async function addTeacher() {
  const full_name = document.getElementById('teacherName').value.trim();
  const username = document.getElementById('teacherUsername').value.trim();
  const password = document.getElementById('teacherPassword').value;

  if (!full_name || !username || !password) {
    showToast('Tüm alanları doldurun', 'error');
    return;
  }

  try {
    await api('/api/users', {
      method: 'POST',
      body: JSON.stringify({
        full_name, username, password,
        role: 'teacher',
        class_ids: selectedTeacherClasses
      })
    });
    showToast(`"${full_name}" öğretmen olarak eklendi`, 'success');
    closeModal('addTeacherModal');
    loadTeachers();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function editTeacher(id) {
  // Basit şifre sıfırlama ve sınıf düzenleme
  const newPassword = prompt('Yeni şifre (boş bırakırsanız değişmez):');
  if (newPassword !== null && newPassword.length > 0) {
    try {
      await api(`/api/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ password: newPassword })
      });
      showToast('Şifre güncellendi', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }
}

async function deleteTeacher(id, name) {
  if (!confirm(`"${name}" öğretmenini silmek istediğinize emin misiniz?`)) return;
  try {
    await api(`/api/users/${id}`, { method: 'DELETE' });
    showToast(`"${name}" silindi`, 'success');
    loadTeachers();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==================== MODAL HELPERS ====================

function openModal(id) {
  document.getElementById(id).classList.add('active');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('active');
}

// ESC ile modal kapatma
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
  }
});

// Modal overlay tıklama ile kapatma
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.classList.remove('active');
  });
});

// ==================== AUTO REFRESH ====================

function startAutoRefresh() {
  loadDashboard();
  refreshInterval = setInterval(() => {
    if (document.getElementById('section-dashboard').classList.contains('active')) {
      loadDashboard();
    }
  }, 15000); // 15 saniye
}

// ==================== INIT ====================

startAutoRefresh();

// Hash kontrolü
if (window.location.hash === '#manage') {
  switchSection('manage');
}
