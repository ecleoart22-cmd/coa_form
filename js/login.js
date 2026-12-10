(function () {
  'use strict';

  var tabLogin = document.getElementById('authTabLogin');
  var tabRegister = document.getElementById('authTabRegister');
  var loginForm = document.getElementById('loginForm');
  var registerForm = document.getElementById('registerForm');
  var loginError = document.getElementById('loginError');
  var registerError = document.getElementById('registerError');
  var loginSubmitBtn = document.getElementById('loginSubmitBtn');
  var registerSubmitBtn = document.getElementById('registerSubmitBtn');

  function showError(el, msg) { if (el) el.textContent = msg || ''; }

  function setTab(tab) {
    var isLogin = tab !== 'register';
    tabLogin.classList.toggle('is-active', isLogin);
    tabRegister.classList.toggle('is-active', !isLogin);
    loginForm.hidden = !isLogin;
    registerForm.hidden = isLogin;
    showError(loginError, '');
    showError(registerError, '');
  }

  async function api(url, options) {
    var resp = await fetch(url, Object.assign({ headers: { 'Content-Type': 'application/json' } }, options || {}));
    var json = await resp.json().catch(function () { return {}; });
    if (!resp.ok || !json.ok) {
      var err = new Error(json.error || 'Request failed.');
      err.status = resp.status;
      throw err;
    }
    return json;
  }

  function redirectHome() {
    window.location.href = 'index.html';
  }

  async function checkExistingSession() {
    try {
      var res = await api('api/auth.php');
      if (res.authenticated) redirectHome();
    } catch (_) {
      // stay on login page (e.g. opened as file or backend unavailable)
    }
  }

  loginForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    showError(loginError, '');
    var username = document.getElementById('loginUsername').value.trim().toLowerCase();
    var password = document.getElementById('loginPassword').value;
    if (!username || !password) {
      showError(loginError, 'Please enter your Gmail and password.');
      return;
    }
    if (!/^[^s@]+@gmail.com$/i.test(username)) {
      showError(loginError, 'Please use a valid @gmail.com address.');
      return;
    }
    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = 'Signing in...';
    try {
      await api('api/auth.php', {
        method: 'POST',
        body: JSON.stringify({ action: 'login', username: username, password: password })
      });
      redirectHome();
    } catch (err) {
      showError(loginError, err.message || 'Sign in failed.');
    } finally {
      loginSubmitBtn.disabled = false;
      loginSubmitBtn.textContent = 'Sign In';
    }
  });

  registerForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    showError(registerError, '');
    var fullName = document.getElementById('registerFullName').value.trim();
    var username = document.getElementById('registerUsername').value.trim().toLowerCase();
    var password = document.getElementById('registerPassword').value;
    var password2 = document.getElementById('registerPassword2').value;
    if (!fullName || !username || !password) {
      showError(registerError, 'Please complete all fields.');
      return;
    }
    if (!/^[^s@]+@gmail.com$/i.test(username)) {
      showError(registerError, 'Please use a valid @gmail.com address.');
      return;
    }
    if (password.length < 6) {
      showError(registerError, 'Password must be at least 6 characters.');
      return;
    }
    if (password !== password2) {
      showError(registerError, 'Passwords do not match.');
      return;
    }
    registerSubmitBtn.disabled = true;
    registerSubmitBtn.textContent = 'Creating account...';
    try {
      await api('api/auth.php', {
        method: 'POST',
        body: JSON.stringify({ action: 'register', full_name: fullName, username: username, password: password })
      });
      redirectHome();
    } catch (err) {
      showError(registerError, err.message || 'Could not create account.');
    } finally {
      registerSubmitBtn.disabled = false;
      registerSubmitBtn.textContent = 'Create Account';
    }
  });

  tabLogin.addEventListener('click', function () { setTab('login'); });
  tabRegister.addEventListener('click', function () { setTab('register'); });

  setTab('login');
  checkExistingSession();
})();
