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

  function redirectHome() {
    window.location.href = 'index.html';
  }

  function getClient() {
    if (!window.supabase || !window.SUPABASE_URL || !window.SUPABASE_ANON_KEY || window.SUPABASE_URL.indexOf('YOUR-PROJECT') !== -1) {
      return null;
    }
    return window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
  }

  var sb = getClient();

  async function checkExistingSession() {
    if (!sb) {
      showError(loginError, 'Supabase is not configured yet. Set SUPABASE_URL and SUPABASE_ANON_KEY in js/supabase-config.js.');
      return;
    }
    var res = await sb.auth.getSession();
    if (res.data && res.data.session) redirectHome();
  }

  loginForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    showError(loginError, '');
    if (!sb) { showError(loginError, 'Supabase is not configured yet.'); return; }
    var email = document.getElementById('loginUsername').value.trim().toLowerCase();
    var password = document.getElementById('loginPassword').value;
    if (!email || !password) {
      showError(loginError, 'Please enter your Gmail and password.');
      return;
    }
    if (!/^[^\s@]+@gmail\.com$/i.test(email)) {
      showError(loginError, 'Please use a valid @gmail.com address.');
      return;
    }
    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = 'Signing in...';
    try {
      var result = await sb.auth.signInWithPassword({ email: email, password: password });
      if (result.error) throw result.error;
      redirectHome();
    } catch (err) {
      showError(loginError, (err && err.message) || 'Sign in failed.');
    } finally {
      loginSubmitBtn.disabled = false;
      loginSubmitBtn.textContent = 'Sign In';
    }
  });

  registerForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    showError(registerError, '');
    if (!sb) { showError(registerError, 'Supabase is not configured yet.'); return; }
    var fullName = document.getElementById('registerFullName').value.trim();
    var email = document.getElementById('registerUsername').value.trim().toLowerCase();
    var password = document.getElementById('registerPassword').value;
    var password2 = document.getElementById('registerPassword2').value;
    if (!fullName || !email || !password) {
      showError(registerError, 'Please complete all fields.');
      return;
    }
    if (!/^[^\s@]+@gmail\.com$/i.test(email)) {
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
      var result = await sb.auth.signUp({
        email: email,
        password: password,
        options: { data: { full_name: fullName } }
      });
      if (result.error) throw result.error;
      // If email confirmation is disabled in Supabase, session exists now.
      if (result.data && result.data.session) {
        redirectHome();
        return;
      }
      // Email confirmation enabled: try sign-in (will fail until confirmed) and show message.
      showError(registerError, 'Account created. Please check your Gmail to confirm, then sign in.');
      setTab('login');
      showError(loginError, 'Account created. Confirm your Gmail, then sign in.');
    } catch (err) {
      showError(registerError, (err && err.message) || 'Could not create account.');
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
