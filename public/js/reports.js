// ==================== REPORTS JS ====================

const user = requireAuth();
if (!user) throw new Error('Unauthorized');

// Sidebar & Mobile Header
document.getElementById('sidebarContainer').innerHTML = renderSidebar(user, 'reports');
document.getElementById('mobileHeaderContainer').innerHTML = renderMobileHeader('Raporlar');

let searchTimeout = null;

// ==================== INIT ====================

async function init() {
  // Sınıfları yükle
  try {
    const classes = await api('/api/classes');
    const select = document.getElementById('reportClassSelect');
    select.innerHTML = '<option value="">Tüm Sınıflar</option>' +
      classes.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  } catch (err) {
    showToast('Hata: ' + err.message, 'error');
  }

  // Varsayılan tarih aralığı: bu ayın başı - bugün
  const today = new Date();
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  document.getElementById('startDate').value = monthStart.toISOString().split('T')[0];
  document.getElementById('endDate').value = getTodayStr();

  loadReport();
  loadSummaryStats();
}

// ==================== TAB SWITCHING ====================

function switchReportTab(tab) {
  document.querySelectorAll('#reportTabs .tab').forEach(t => t.classList.remove('active'));
  event.target.classList.add('active');
  document.querySelectorAll('#mainContent .tab-content').forEach(c => c.classList.remove('active'));
  document.getElementById(`reportTab-${tab}`).classList.add('active');

  if (tab === 'classReport') loadClassReport();
  if (tab === 'studentDetail') {
    document.getElementById('studentSearch').focus();
  }
}

// ==================== LOAD REPORT ====================

async function loadReport() {
  const classId = document.getElementById('reportClassSelect').value;
  const startDate = document.getElementById('startDate').value;
  const endDate = document.getElementById('endDate').value;

  let params = [];
  if (classId) params.push(`class_id=${classId}`);
  if (startDate) params.push(`start_date=${startDate}`);
  if (endDate) params.push(`end_date=${endDate}`);

  try {
    const absences = await api(`/api/absences?${params.join('&')}`);
    const tbody = document.getElementById('absenceListBody');

    if (absences.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-state"><p>Bu filtrelere uygun devamsızlık kaydı yok</p></td></tr>`;
    } else {
      tbody.innerHTML = absences.map(a => `
        <tr>
          <td>${formatDate(a.absence_date)}</td>
          <td><span class="badge badge-purple">${a.class_name}</span></td>
          <td>${a.student_no || '-'}</td>
          <td><a href="#" onclick="loadStudentDetail(${a.student_id});return false;" style="color:var(--text-primary);font-weight:500;">${a.student_name}</a></td>
          <td><span style="color:var(--text-secondary);">${a.teacher_name}</span></td>
        </tr>
      `).join('');
    }

    // Sınıf raporu da güncelle
    if (classId) loadClassReport();
    loadSummaryStats();

  } catch (err) {
    showToast('Rapor yüklenirken hata: ' + err.message, 'error');
  }
}

// ==================== SUMMARY STATS ====================

async function loadSummaryStats() {
  const startDate = document.getElementById('startDate').value;
  const endDate = document.getElementById('endDate').value;

  let params = [];
  if (startDate) params.push(`start_date=${startDate}`);
  if (endDate) params.push(`end_date=${endDate}`);

  try {
    const summary = await api(`/api/reports/summary?${params.join('&')}`);

    document.getElementById('reportStats').innerHTML = `
      <div class="stat-card">
        <div class="stat-icon red">⚠️</div>
        <div class="stat-content">
          <div class="stat-value">${summary.totalAbsences}</div>
          <div class="stat-label">Toplam Devamsızlık</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon purple">👩‍🎓</div>
        <div class="stat-content">
          <div class="stat-value">${summary.totalStudents}</div>
          <div class="stat-label">Toplam Öğrenci</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon yellow">🏫</div>
        <div class="stat-content">
          <div class="stat-value">${summary.totalClasses}</div>
          <div class="stat-label">Toplam Sınıf</div>
        </div>
      </div>
    `;

    // En çok devamsızlık yapanlar (eğer varsa)
    if (summary.topAbsentees && summary.topAbsentees.length > 0) {
      document.getElementById('reportStats').innerHTML += `
        <div class="stat-card" style="grid-column: span 1;">
          <div class="stat-icon red">🏆</div>
          <div class="stat-content">
            <div class="stat-value" style="font-size:var(--font-size-md);">${summary.topAbsentees[0].full_name}</div>
            <div class="stat-label">En Çok Devamsız (${summary.topAbsentees[0].absence_count} gün)</div>
          </div>
        </div>
      `;
    }
  } catch (err) {
    console.error('Summary stats error:', err);
  }
}

// ==================== CLASS REPORT ====================

async function loadClassReport() {
  const classId = document.getElementById('reportClassSelect').value;
  const startDate = document.getElementById('startDate').value;
  const endDate = document.getElementById('endDate').value;

  if (!classId) {
    document.getElementById('classReportTitle').textContent = 'Sınıf seçin';
    document.getElementById('classReportContent').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📊</div>
        <p>Filtreden bir sınıf seçerek raporu görüntüleyin</p>
      </div>
    `;
    return;
  }

  let params = [];
  if (startDate) params.push(`start_date=${startDate}`);
  if (endDate) params.push(`end_date=${endDate}`);

  try {
    const report = await api(`/api/reports/class/${classId}?${params.join('&')}`);

    document.getElementById('classReportTitle').textContent = report.class_name + ' — Devamsızlık Raporu';

    if (report.students.length === 0) {
      document.getElementById('classReportContent').innerHTML = `
        <div class="empty-state"><p>Bu sınıfta öğrenci yok</p></div>
      `;
      return;
    }

    const maxAbsence = Math.max(...report.students.map(s => s.absence_count), 1);

    document.getElementById('classReportContent').innerHTML = `
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>Öğrenci No</th>
              <th>Ad Soyad</th>
              <th>Devamsızlık Sayısı</th>
              <th>Grafik</th>
              <th>Detay</th>
            </tr>
          </thead>
          <tbody>
            ${report.students.map(s => {
              const barWidth = maxAbsence > 0 ? (s.absence_count / maxAbsence * 100) : 0;
              const barColor = s.absence_count > 10 ? 'red' : s.absence_count > 5 ? 'yellow' : 'green';
              return `
                <tr>
                  <td>${s.student_no || '-'}</td>
                  <td><strong>${s.full_name}</strong></td>
                  <td>
                    <span class="badge ${s.absence_count > 5 ? 'badge-red' : s.absence_count > 0 ? 'badge-yellow' : 'badge-green'}">
                      ${s.absence_count} gün
                    </span>
                  </td>
                  <td style="width:200px;">
                    <div class="progress-bar-container">
                      <div class="progress-bar ${barColor}" style="width:${barWidth}%;"></div>
                    </div>
                  </td>
                  <td><button class="btn btn-sm btn-ghost" onclick="loadStudentDetail(${s.student_id})">Detay →</button></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    showToast('Sınıf raporu hatası: ' + err.message, 'error');
  }
}

// ==================== STUDENT SEARCH & DETAIL ====================

function searchStudent(query) {
  clearTimeout(searchTimeout);
  if (query.length < 2) {
    document.getElementById('studentSearchResults').style.display = 'none';
    return;
  }

  searchTimeout = setTimeout(async () => {
    try {
      const results = await api(`/api/search/students?q=${encodeURIComponent(query)}`);
      const container = document.getElementById('studentSearchResults');

      if (results.length === 0) {
        container.innerHTML = '<p style="color:var(--text-muted);font-size:var(--font-size-sm);">Sonuç bulunamadı</p>';
      } else {
        container.innerHTML = `
          <div class="student-list">
            ${results.map(s => `
              <div class="student-item" onclick="loadStudentDetail(${s.id})" style="cursor:pointer;">
                <div class="student-no">${s.student_no || '-'}</div>
                <div class="student-name">${s.full_name}</div>
                <span class="badge badge-purple">${s.class_name}</span>
              </div>
            `).join('')}
          </div>
        `;
      }
      container.style.display = 'block';
    } catch (err) {
      console.error('Search error:', err);
    }
  }, 300);
}

async function loadStudentDetail(studentId) {
  // Tab'ı aktif et
  document.querySelectorAll('#reportTabs .tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('#reportTabs .tab')[2].classList.add('active');
  document.querySelectorAll('#mainContent .tab-content').forEach(c => c.classList.remove('active'));
  document.getElementById('reportTab-studentDetail').classList.add('active');

  document.getElementById('studentSearchResults').style.display = 'none';

  try {
    const data = await api(`/api/reports/student/${studentId}`);

    document.getElementById('studentDetailTitle').textContent = data.student.full_name + ' — Devamsızlık Detayı';

    document.getElementById('studentDetailContent').innerHTML = `
      <div style="display:flex;gap:var(--space-lg);flex-wrap:wrap;margin-bottom:var(--space-lg);">
        <div class="stat-card" style="flex:1;min-width:150px;">
          <div class="stat-icon purple">👩‍🎓</div>
          <div class="stat-content">
            <div class="stat-value" style="font-size:var(--font-size-lg);">${data.student.full_name}</div>
            <div class="stat-label">${data.student.class_name} | No: ${data.student.student_no || '-'}</div>
          </div>
        </div>
        <div class="stat-card" style="flex:0 0 auto;">
          <div class="stat-icon red">⚠️</div>
          <div class="stat-content">
            <div class="stat-value">${data.total}</div>
            <div class="stat-label">Toplam Devamsızlık</div>
          </div>
        </div>
      </div>

      ${data.absences.length === 0 ? `
        <div class="empty-state">
          <div class="empty-icon">✅</div>
          <p>Bu öğrencinin devamsızlık kaydı yok</p>
        </div>
      ` : `
        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Tarih</th>
                <th>Kaydeden Öğretmen</th>
              </tr>
            </thead>
            <tbody>
              ${data.absences.map((a, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td>${formatDate(a.absence_date)}</td>
                  <td>${a.teacher_name}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    `;
  } catch (err) {
    showToast('Öğrenci detay hatası: ' + err.message, 'error');
  }
}

// ==================== EXCEL EXPORT ====================

function exportExcel() {
  const classId = document.getElementById('reportClassSelect').value;
  const startDate = document.getElementById('startDate').value;
  const endDate = document.getElementById('endDate').value;

  let params = [];
  if (classId) params.push(`class_id=${classId}`);
  if (startDate) params.push(`start_date=${startDate}`);
  if (endDate) params.push(`end_date=${endDate}`);

  const token = getToken();
  const url = `/api/export/absences?${params.join('&')}`;

  // Token'ı header ile gönderemediğimiz için fetch kullanıyoruz
  fetch(url, {
    headers: { 'Authorization': `Bearer ${token}` }
  })
    .then(response => {
      if (!response.ok) throw new Error('Dışa aktarma hatası');
      return response.blob();
    })
    .then(blob => {
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `devamsizlik-raporu-${getTodayStr()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast('Excel dosyası indirildi', 'success');
    })
    .catch(err => {
      showToast(err.message, 'error');
    });
}

// ==================== INIT ====================

init();
