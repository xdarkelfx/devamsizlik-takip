// ==================== COMMON UTILITIES ====================

const API_BASE = '';

// Token yönetimi
function getToken() {
  return localStorage.getItem('token');
}

function setToken(token) {
  localStorage.setItem('token', token);
}

function clearToken() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

function getUser() {
  try {
    return JSON.parse(localStorage.getItem('user'));
  } catch { return null; }
}

function setUser(user) {
  localStorage.setItem('user', JSON.stringify(user));
}

// API istekleri
async function api(endpoint, options = {}) {
  const token = getToken();
  const config = {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      ...options.headers
    },
    ...options
  };

  // FormData gönderiliyorsa Content-Type silmeli
  if (options.body instanceof FormData) {
    delete config.headers['Content-Type'];
  }

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, config);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Bir hata oluştu');
    }

    return data;
  } catch (err) {
    if (err.message.includes('Oturum') || err.message.includes('Giriş')) {
      clearToken();
      window.location.href = '/';
    }
    throw err;
  }
}

// Toast bildirimleri
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const icons = { success: '✓', error: '✕', info: 'ℹ' };
  toast.innerHTML = `<span>${icons[type] || 'ℹ'}</span> ${message}`;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-exit');
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// Tarih formatlama
function formatDate(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatDateTime(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  return d.toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function getTodayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Auth kontrolü
function requireAuth(requiredRole) {
  const user = getUser();
  const token = getToken();
  if (!user || !token) {
    window.location.href = '/';
    return null;
  }
  if (requiredRole && user.role !== requiredRole) {
    window.location.href = user.role === 'admin' ? '/admin.html' : '/teacher.html';
    return null;
  }
  return user;
}

// Sidebar oluşturma
function renderSidebar(user, activePage) {
  const isAdmin = user.role === 'admin';

  const adminNav = `
    <div class="nav-section">
      <div class="nav-section-title">Yönetim</div>
      <a href="/admin.html" class="nav-item ${activePage === 'dashboard' ? 'active' : ''}">
        <span class="nav-icon">📊</span> Anlık Durum
      </a>
      <a href="/admin.html#manage" class="nav-item ${activePage === 'manage' ? 'active' : ''}" onclick="switchSection && switchSection('manage')">
        <span class="nav-icon">⚙️</span> Sınıf & Öğretmen
      </a>
    </div>
  `;

  const teacherNav = `
    <div class="nav-section">
      <div class="nav-section-title">İşlemler</div>
      <a href="/teacher.html" class="nav-item ${activePage === 'attendance' ? 'active' : ''}">
        <span class="nav-icon">✏️</span> Yoklama Al
      </a>
    </div>
  `;

  return `
    <div class="sidebar" id="sidebar">
      <div class="sidebar-header">
        <img src="/images/logo.png" alt="Logo" class="sidebar-logo-img">
        <div class="logo-text">
          Devamsızlık Takip
          <small>${isAdmin ? 'Yönetim Paneli' : 'Öğretmen Paneli'}</small>
        </div>
      </div>
      <nav class="sidebar-nav">
        ${isAdmin ? adminNav : teacherNav}
        <div class="nav-section">
          <div class="nav-section-title">Raporlar</div>
          <a href="/reports.html" class="nav-item ${activePage === 'reports' ? 'active' : ''}">
            <span class="nav-icon">📋</span> Raporlar
          </a>
        </div>
      </nav>
      <div class="sidebar-footer">
        <div class="user-info">
          <div class="user-avatar">${user.full_name.charAt(0).toUpperCase()}</div>
          <div class="user-details">
            <div class="user-name">${user.full_name}</div>
            <div class="user-role">${isAdmin ? 'Tugsat - 2026' : 'Öğretmen'}</div>
          </div>
        </div>
        <button class="btn btn-ghost btn-full" onclick="logout()" style="margin-top:8px;">
          🚪 Çıkış Yap
        </button>
      </div>
    </div>
  `;
}

function logout() {
  clearToken();
  window.location.href = '/';
}

// Mobil sidebar toggle
function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  sidebar.classList.toggle('open');
}

// Mobil header
function renderMobileHeader(title) {
  return `
    <div class="mobile-header">
      <button class="hamburger" onclick="toggleSidebar()">☰</button>
      <span style="font-weight:600;font-size:var(--font-size-md);">${title}</span>
      <span></span>
    </div>
  `;
}
