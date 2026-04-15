document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  const btn = document.getElementById('loginBtn');

  if (!username || !password) {
    showToast('Kullanıcı adı ve şifre gerekli', 'error');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Giriş yapılıyor...';

  try {
    const data = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });

    setToken(data.token);
    setUser(data.user);
    showToast('Hoş geldiniz, ' + data.user.full_name, 'success');

    setTimeout(() => {
      if (data.user.role === 'admin') {
        window.location.href = '/admin.html';
      } else {
        window.location.href = '/teacher.html';
      }
    }, 500);
  } catch (err) {
    showToast(err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'Giriş Yap';
  }
});

// Zaten giriş yapılmışsa yönlendir
const existingUser = getUser();
const existingToken = getToken();
if (existingUser && existingToken) {
  window.location.href = existingUser.role === 'admin' ? '/admin.html' : '/teacher.html';
}
