/**
 * Authentication Portal Controller for China Ocean University (@stu.ouc.edu.cn).
 * Supports:
 * 1. Register with @stu.ouc.edu.cn + password + email verification (6-digit OTP or confirm link)
 * 2. Password sign-in (instant, zero email rate limit after initial registration)
 * 3. Passwordless Email OTP / Magic Link sign-in
 * 4. Forgot password & Password Recovery flow
 */

import {
  checkEmailDeliveryStatus,
  EMAIL_SEND_FAILED_ERROR,
  formatAuthError,
  getAppRedirectUrl,
  getKeepSignedInPref,
  getSupabase,
  INVALID_EMAIL_FORMAT_ERROR,
  isStudentIdOucEmail,
  isValidOucEmail,
  normalizeOucEmail,
  setKeepSignedInPref,
  STUDENT_ID_EMAIL_ERROR
} from './supabaseClient.js?v=20261229i';

let authMode = 'register'; // 'register' | 'login' | 'otp'
let pendingVerifyEmail = '';
let pendingVerifyType = 'signup'; // 'signup' | 'email'
let resendCountdown = 0;
let resendTimer = null;
let deliveryWatchTimer = null;
let deliveryWatchSeq = 0;

function stopDeliveryWatch() {
  deliveryWatchSeq++;
  clearInterval(deliveryWatchTimer);
  deliveryWatchTimer = null;
}

/**
 * Poll server-recorded Resend delivery/bounce events right after sending a verification
 * or reset email. If Resend receives a hard bounce / failure from the OUC mail server,
 * immediately alert the user that the email address is invalid and return to edit mode.
 */
function startDeliveryWatch(email, sentAtIso, { returnToFormOnBounce = true, inputId = 'reg-email' } = {}) {
  stopDeliveryWatch();
  const seq = ++deliveryWatchSeq;
  let attempts = 0;
  const MAX_ATTEMPTS = 18; // ~45 seconds at 2.5s interval

  const checkOnce = async () => {
    if (seq !== deliveryWatchSeq) return;
    attempts++;
    const ev = await checkEmailDeliveryStatus(email, sentAtIso);
    if (seq !== deliveryWatchSeq) return;

    if (ev && (ev.status === 'bounced' || ev.status === 'failed')) {
      stopDeliveryWatch();
      if (returnToFormOnBounce) {
        document.getElementById('auth-verify-step')?.classList.add('hidden');
        document.getElementById('auth-primary-forms')?.classList.remove('hidden');
        const inp = document.getElementById(inputId);
        if (inp) {
          inp.focus();
          inp.select();
        }
      }
      setAlert('error', EMAIL_SEND_FAILED_ERROR);
      return;
    }

    if (ev && ev.status === 'delivered') {
      stopDeliveryWatch();
      const verifyStep = document.getElementById('auth-verify-step');
      if (verifyStep && !verifyStep.classList.contains('hidden')) {
        setAlert(
          'success',
          `验证邮件已成功送达 ${email} 所在海大邮箱服务器！请查收邮件中的 8 位验证码（如未看到请留意垃圾箱），或直接点击确认链接。`
        );
      }
      return;
    }

    if (attempts >= MAX_ATTEMPTS) {
      stopDeliveryWatch();
    }
  };

  deliveryWatchTimer = setInterval(checkOnce, 2500);
  setTimeout(checkOnce, 1800);
}

function setAlert(type, message) {
  const el = document.getElementById('auth-alert');
  if (!message) {
    el.className = 'auth-alert hidden';
    el.textContent = '';
    return;
  }
  el.className = `auth-alert ${type}`;
  el.textContent = message;
}

function setLoading(btnId, loading, idleText, loadingText) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = loading;
  btn.textContent = loading ? loadingText : idleText;
}

function startResendCooldown(seconds = 60) {
  clearInterval(resendTimer);
  resendCountdown = seconds;
  const btn = document.getElementById('btn-resend-code');
  const update = () => {
    if (!btn) return;
    if (resendCountdown > 0) {
      btn.disabled = true;
      btn.textContent = `重新发送 (${resendCountdown}s)`;
    } else {
      btn.disabled = false;
      btn.textContent = '重新发送验证邮件';
    }
  };
  update();
  resendTimer = setInterval(() => {
    resendCountdown--;
    update();
    if (resendCountdown <= 0) clearInterval(resendTimer);
  }, 1000);
}

function switchAuthMode(mode) {
  stopDeliveryWatch();
  authMode = mode;
  setAlert('', '');
  document.getElementById('auth-verify-step').classList.add('hidden');
  document.getElementById('auth-primary-forms').classList.remove('hidden');

  document.querySelectorAll('.auth-mode-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.authMode === mode);
  });
  document.getElementById('form-register').classList.toggle('hidden', mode !== 'register');
  document.getElementById('form-login').classList.toggle('hidden', mode !== 'login');
  document.getElementById('form-otp').classList.toggle('hidden', mode !== 'otp');
}

function openVerifyStep(email, type, infoMsg, sentAtIso, inputId) {
  pendingVerifyEmail = email;
  pendingVerifyType = type;
  document.getElementById('auth-primary-forms').classList.add('hidden');
  document.getElementById('auth-verify-step').classList.remove('hidden');
  document.getElementById('verify-target-email').textContent = email;
  document.getElementById('input-otp-code').value = '';
  setAlert('success', infoMsg);
  startResendCooldown(60);
  startDeliveryWatch(email, sentAtIso, { returnToFormOnBounce: true, inputId });
  setTimeout(() => document.getElementById('input-otp-code').focus(), 80);
}

function readAndValidateEmail(inputId) {
  const raw = document.getElementById(inputId).value;
  const email = normalizeOucEmail(raw);
  if (!email) {
    setAlert('error', '请输入你的中国海洋大学学生别名邮箱（@stu.ouc.edu.cn）。');
    return null;
  }
  // Check student-ID email first so it ALWAYS shows the dedicated OUC network-center notice
  if (isStudentIdOucEmail(email)) {
    setAlert('error', STUDENT_ID_EMAIL_ERROR);
    return null;
  }
  if (!isValidOucEmail(email)) {
    setAlert('error', INVALID_EMAIL_FORMAT_ERROR);
    return null;
  }
  return email;
}

/**
 * Toggle visibility between Auth Gate, Checking Splash, and Main App Shell.
 */
export function showAuthChecking() {
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('auth-checking-box').classList.remove('hidden');
  document.getElementById('auth-forms-container').classList.add('hidden');
  document.getElementById('app-shell').classList.add('hidden');
}

export function showAuthPortal(notice = '') {
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('auth-checking-box').classList.add('hidden');
  document.getElementById('auth-forms-container').classList.remove('hidden');
  document.getElementById('app-shell').classList.add('hidden');
  if (notice) setAlert('info', notice);
}

export function showMainAppShell(userEmail) {
  stopDeliveryWatch();
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  const emailPill = document.getElementById('topbar-user-email');
  if (emailPill) {
    emailPill.textContent = userEmail || '';
    emailPill.title = userEmail || '';
  }
}

export function openPasswordResetModal() {
  document.getElementById('modal-reset-password').classList.add('open');
}

export function initAuthUI({ onSignedIn }) {
  // Sync "Keep signed in" toggle across auth portal
  const keepCheckbox = document.getElementById('auth-keep-signed-in');
  if (keepCheckbox) {
    keepCheckbox.checked = getKeepSignedInPref();
    keepCheckbox.addEventListener('change', e => {
      setKeepSignedInPref(e.target.checked);
    });
  }

  // Mode tabs
  document.querySelectorAll('.auth-mode-tab').forEach(btn => {
    btn.addEventListener('click', () => switchAuthMode(btn.dataset.authMode));
  });

  // 1. Register form (@stu.ouc.edu.cn + password -> sends email OTP / confirm link)
  document.getElementById('form-register').addEventListener('submit', async e => {
    e.preventDefault();
    setAlert('', '');
    const email = readAndValidateEmail('reg-email');
    if (!email) return;

    const password = document.getElementById('reg-password').value;
    const confirmPwd = document.getElementById('reg-password-confirm').value;
    if (password.length < 6) {
      setAlert('error', '密码长度至少需要 6 位。');
      return;
    }
    if (password !== confirmPwd) {
      setAlert('error', '两次输入的密码不一致，请重新确认。');
      return;
    }

    setLoading('btn-reg-submit', true, '发送验证邮件并注册', '正在发送验证邮件...');
    const sentAtIso = new Date(Date.now() - 5000).toISOString();
    try {
      const sb = getSupabase();
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: getAppRedirectUrl()
        }
      });
      if (error) {
        setAlert('error', formatAuthError(error, { isEmailSend: true }));
        return;
      }
      // If email confirmations are off (immediate session), proceed directly
      if (data.session) {
        onSignedIn(data.session);
        return;
      }
      // Detect existing unconfirmed vs already-registered obfuscated empty identities
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setAlert('info', '该海大邮箱可能已注册过账号，请直接切换至「密码登录」或「免密登录」。');
        return;
      }
      openVerifyStep(
        email,
        'signup',
        `验证邮件已提交发送至 ${email}，请打开海大校园邮箱（如未看到请留意垃圾箱）：输入邮件中的 8 位验证码，或直接点击确认链接完成注册。`,
        sentAtIso,
        'reg-email'
      );
    } catch (err) {
      setAlert('error', formatAuthError(err, { isEmailSend: true }));
    } finally {
      setLoading('btn-reg-submit', false, '发送验证邮件并注册', '正在发送验证邮件...');
    }
  });

  // 2. Password login form
  document.getElementById('form-login').addEventListener('submit', async e => {
    e.preventDefault();
    setAlert('', '');
    const email = readAndValidateEmail('login-email');
    if (!email) return;
    const password = document.getElementById('login-password').value;
    if (!password) {
      setAlert('error', '请输入密码。');
      return;
    }

    setLoading('btn-login-submit', true, '立即登录题库', '正在登录...');
    try {
      const sb = getSupabase();
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        setAlert('error', formatAuthError(error));
        return;
      }
      if (data.session) {
        onSignedIn(data.session);
      }
    } catch (err) {
      setAlert('error', formatAuthError(err));
    } finally {
      setLoading('btn-login-submit', false, '立即登录题库', '正在登录...');
    }
  });

  // Forgot password button inside login form
  document.getElementById('btn-forgot-password').addEventListener('click', async () => {
    setAlert('', '');
    const email = readAndValidateEmail('login-email');
    if (!email) return;
    const sentAtIso = new Date(Date.now() - 5000).toISOString();
    try {
      const sb = getSupabase();
      const { error } = await sb.auth.resetPasswordForEmail(email, {
        redirectTo: getAppRedirectUrl()
      });
      if (error) {
        setAlert('error', formatAuthError(error, { isEmailSend: true }));
        return;
      }
      setAlert('success', `密码重置邮件已提交发送至 ${email}，请查收海大校园邮箱并点击链接设置新密码。`);
      startDeliveryWatch(email, sentAtIso, { returnToFormOnBounce: false, inputId: 'login-email' });
    } catch (err) {
      setAlert('error', formatAuthError(err, { isEmailSend: true }));
    }
  });

  // 3. Passwordless Email OTP / Magic Link form
  document.getElementById('form-otp').addEventListener('submit', async e => {
    e.preventDefault();
    setAlert('', '');
    const email = readAndValidateEmail('otp-email');
    if (!email) return;

    setLoading('btn-otp-send', true, '发送登录验证码', '正在发送...');
    const sentAtIso = new Date(Date.now() - 5000).toISOString();
    try {
      const sb = getSupabase();
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: getAppRedirectUrl()
        }
      });
      if (error) {
        setAlert('error', formatAuthError(error, { isEmailSend: true }));
        return;
      }
      openVerifyStep(
        email,
        'email',
        `登录验证邮件已提交发送至 ${email}，请输入邮件中的 8 位数字验证码，或直接点击邮件中的登录链接。`,
        sentAtIso,
        'otp-email'
      );
    } catch (err) {
      setAlert('error', formatAuthError(err, { isEmailSend: true }));
    } finally {
      setLoading('btn-otp-send', false, '发送登录验证码', '正在发送...');
    }
  });

  // 4. Verify 6-digit OTP code step
  document.getElementById('form-verify-otp').addEventListener('submit', async e => {
    e.preventDefault();
    setAlert('', '');
    const code = document.getElementById('input-otp-code').value.replace(/\s+/g, '');
    if (!/^\d{6,10}$/.test(code)) {
      setAlert('error', '请输入邮件中的数字验证码（通常为 8 位数字）。');
      return;
    }

    setLoading('btn-verify-submit', true, '验证并进入题库', '正在校验验证码...');
    try {
      const sb = getSupabase();
      // Try primary OTP type first, fall back cleanly between 'signup' and 'email'
      let res = await sb.auth.verifyOtp({
        email: pendingVerifyEmail,
        token: code,
        type: pendingVerifyType
      });
      if (res.error) {
        const altType = pendingVerifyType === 'signup' ? 'email' : 'signup';
        const res2 = await sb.auth.verifyOtp({
          email: pendingVerifyEmail,
          token: code,
          type: altType
        });
        if (!res2.error) res = res2;
      }

      if (res.error) {
        setAlert('error', formatAuthError(res.error));
        return;
      }
      if (res.data?.session) {
        onSignedIn(res.data.session);
      }
    } catch (err) {
      setAlert('error', formatAuthError(err));
    } finally {
      setLoading('btn-verify-submit', false, '验证并进入题库', '正在校验验证码...');
    }
  });

  // Resend verification email
  document.getElementById('btn-resend-code').addEventListener('click', async () => {
    if (!pendingVerifyEmail || resendCountdown > 0) return;
    if (isStudentIdOucEmail(pendingVerifyEmail)) {
      setAlert('error', STUDENT_ID_EMAIL_ERROR);
      return;
    }
    setAlert('', '');
    const sentAtIso = new Date(Date.now() - 5000).toISOString();
    try {
      const sb = getSupabase();
      let errObj = null;
      if (pendingVerifyType === 'signup') {
        const { error } = await sb.auth.resend({
          type: 'signup',
          email: pendingVerifyEmail,
          options: { emailRedirectTo: getAppRedirectUrl() }
        });
        errObj = error;
      } else {
        const { error } = await sb.auth.signInWithOtp({
          email: pendingVerifyEmail,
          options: { shouldCreateUser: true, emailRedirectTo: getAppRedirectUrl() }
        });
        errObj = error;
      }
      if (errObj) {
        setAlert('error', formatAuthError(errObj, { isEmailSend: true }));
        return;
      }
      setAlert('success', `已重新向 ${pendingVerifyEmail} 提交发送验证邮件，请查收！`);
      startResendCooldown(60);
      startDeliveryWatch(pendingVerifyEmail, sentAtIso, {
        returnToFormOnBounce: true,
        inputId: pendingVerifyType === 'signup' ? 'reg-email' : 'otp-email'
      });
    } catch (err) {
      setAlert('error', formatAuthError(err, { isEmailSend: true }));
    }
  });

  document.getElementById('btn-back-auth').addEventListener('click', () => {
    switchAuthMode(authMode);
  });

  // Password recovery modal submit
  document.getElementById('form-new-password').addEventListener('submit', async e => {
    e.preventDefault();
    const pwd = document.getElementById('new-password-input').value;
    const msgEl = document.getElementById('new-password-msg');
    if (pwd.length < 6) {
      msgEl.textContent = '新密码至少需要 6 位字符。';
      msgEl.style.color = 'var(--rose-600)';
      return;
    }
    try {
      const sb = getSupabase();
      const { error } = await sb.auth.updateUser({ password: pwd });
      if (error) {
        msgEl.textContent = formatAuthError(error);
        msgEl.style.color = 'var(--rose-600)';
        return;
      }
      msgEl.textContent = '新密码设置成功！';
      msgEl.style.color = 'var(--green-600)';
      setTimeout(() => {
        document.getElementById('modal-reset-password').classList.remove('open');
        document.getElementById('new-password-input').value = '';
        msgEl.textContent = '';
      }, 900);
    } catch (err) {
      msgEl.textContent = formatAuthError(err);
      msgEl.style.color = 'var(--rose-600)';
    }
  });

  switchAuthMode('register');
}
