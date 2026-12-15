import { Language, Theme, useDisplay } from './Display';
import { useEffect, useState, type FormEvent } from 'react';
import type { SetupStatus } from '../../shared/api';
import { PASSWORD_MIN_LENGTH, USERNAME_HINT, USERNAME_PATTERN } from '../../shared/rules';
import { api } from '../api/client';
import { AuthShowcase } from './AuthShowcase';
import { Brand } from './Brand';

type Mode = 'login' | 'register' | 'reset';

/** An invite link like https://site/#invite=WTC-XXXX-... pre-fills the code. */
function inviteFromUrl(): string {
  return /invite=([A-Za-z0-9-]+)/.exec(window.location.hash)?.[1] ?? '';
}

function UserIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function KeyIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="15" r="4" />
      <path d="M10.8 12.2L20 3" />
      <path d="M16 7l3 3" />
    </svg>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  );
}

export function AuthScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const { ui } = useDisplay();
  const [setup, setSetup] = useState<SetupStatus | null>(null);
  const [mode, setMode] = useState<Mode>(() => (inviteFromUrl() ? 'register' : 'login'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState(inviteFromUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    api
      .setupStatus()
      .then((s) => {
        setSetup(s);
        if (s.needsSetup) setMode('register');
      })
      .catch(() => undefined);
  }, []);

  const usernameHint = ui(
    USERNAME_HINT,
    'من 3 إلى 32 حرفًا باستخدام الأحرف اللاتينية والأرقام والنقطة والشرطة والشرطة السفلية.',
  );
  const firstRun = setup?.needsSetup ?? false;
  const guestsAllowed = !firstRun && (setup?.guestsAllowed ?? false);

  const switchMode = (m: Mode) => {
    setMode(m);
    setError('');
    setPassword('');
    setConfirm('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const name = username.trim();
    if (mode !== 'login') {
      if (mode === 'register' && !USERNAME_PATTERN.test(name)) return setError(usernameHint);
      if (password.length < PASSWORD_MIN_LENGTH) {
        return setError(
          ui(
            `Choose a password with at least ${PASSWORD_MIN_LENGTH} characters.`,
            `اختر كلمة مرور من ${PASSWORD_MIN_LENGTH} أحرف على الأقل.`,
          ),
        );
      }
      if (password !== confirm)
        return setError(ui('The two passwords do not match.', 'كلمتا المرور غير متطابقتين.'));
      if (!code.trim()) return setError(ui('Enter the code you were given.', 'أدخل الرمز الذي حصلت عليه.'));
    }
    setBusy(true);
    try {
      if (mode === 'login') await api.login(name, password);
      else if (mode === 'register') await api.register(code.trim(), name, password);
      else await api.resetPassword(code.trim(), name, password);
      if (window.location.hash.includes('invite='))
        window.history.replaceState(null, '', window.location.pathname);
      onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const continueAsGuest = async () => {
    setError('');
    setBusy(true);
    try {
      await api.guest();
      if (window.location.hash.includes('invite='))
        window.history.replaceState(null, '', window.location.pathname);
      onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const title = firstRun
    ? ui('Set up your site', 'إعداد الموقع')
    : mode === 'login'
      ? ui('Sign in', 'تسجيل الدخول')
      : mode === 'register'
        ? ui('Create your account', 'إنشاء حساب')
        : ui('Reset your password', 'إعادة تعيين كلمة المرور');

  const subtitle = firstRun
    ? ''
    : mode === 'login'
      ? ui('Welcome back. Sign in to start your next handover.', 'مرحبًا بعودتك. سجّل الدخول لبدء التسليم.')
      : mode === 'register'
        ? ui('Use the invite code you were given.', 'استخدم رمز الدعوة الذي حصلت عليه.')
        : ui('Ask your admin for a reset code.', 'اطلب رمز الاستعادة من المشرف.');

  return (
    <main className="login">
      <AuthShowcase />
      <section>
        <div className="authTop">
          <Brand />
          <Language />
          <Theme />
        </div>
        <form className="authPanel" onSubmit={submit} noValidate>
          <div className="auth-form-head">
            <h1>{title}</h1>
            {subtitle && <p className="muted">{subtitle}</p>}
          </div>

          {firstRun && (
            <div className="notice info">
              {setup?.setupCodeConfigured ? (
                <>
                  {ui(
                    'Enter the one-time admin setup code saved as ADMIN_SETUP_CODE in Cloudflare, then choose your username and password.',
                    'أدخل رمز إعداد المشرف المحفوظ باسم ADMIN_SETUP_CODE في Cloudflare، ثم اختر اسم مستخدم وكلمة مرور. يُستخدم الرمز مرة واحدة.',
                  )}
                </>
              ) : (
                <>
                  {ui(
                    'Add ADMIN_SETUP_CODE as a secret in Cloudflare Pages and redeploy. See docs/DEPLOYMENT.md.',
                    'أضف ADMIN_SETUP_CODE إلى أسرار Cloudflare Pages وأعد النشر. راجع docs/DEPLOYMENT.md.',
                  )}
                </>
              )}
            </div>
          )}

          {mode !== 'login' && (
            <label className="auth-field">
              <span>
                {firstRun
                  ? ui('Admin setup code', 'رمز إعداد المشرف')
                  : mode === 'register'
                    ? ui('Invite code', 'رمز الدعوة')
                    : ui('Reset code', 'رمز الاستعادة')}
              </span>
              <span className="auth-input">
                <KeyIcon />
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoComplete="one-time-code"
                  autoCapitalize="characters"
                  spellCheck={false}
                  placeholder={
                    firstRun ? '' : mode === 'register' ? 'WTC-XXXX-XXXX-XXXX-XXXX' : 'RST-XXXX-XXXX-XXXX-XXXX'
                  }
                  required
                />
              </span>
            </label>
          )}

          <div className="auth-field">
            <label htmlFor="auth-username">{ui('Username', 'اسم المستخدم')}</label>
            <span className="auth-input">
              <UserIcon />
              <input
                id="auth-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby={mode === 'register' ? 'auth-username-hint' : undefined}
                required
              />
            </span>
            {mode === 'register' && (
              <small id="auth-username-hint" className="hint">
                {usernameHint}
              </small>
            )}
          </div>

          <div className="auth-field">
            <div className="auth-label-row">
              <label htmlFor="auth-password">
                {mode === 'login' ? ui('Password', 'كلمة المرور') : ui('New password', 'كلمة المرور الجديدة')}
              </label>
              {mode === 'login' && !firstRun && (
                <button type="button" className="link auth-forgot" onClick={() => switchMode('reset')}>
                  {ui('Forgot password?', 'نسيت كلمة المرور؟')}
                </button>
              )}
            </div>
            <span className="auth-input">
              <LockIcon />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                aria-describedby={mode !== 'login' ? 'auth-password-hint' : undefined}
                required
              />
              <button
                type="button"
                className="auth-eye"
                aria-label={
                  showPassword
                    ? ui('Hide password', 'إخفاء كلمة المرور')
                    : ui('Show password', 'إظهار كلمة المرور')
                }
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                <EyeIcon off={showPassword} />
              </button>
            </span>
            {mode !== 'login' && (
              <small id="auth-password-hint" className="hint">
                {ui(`At least ${PASSWORD_MIN_LENGTH} characters.`, `${PASSWORD_MIN_LENGTH} أحرف على الأقل.`)}
              </small>
            )}
          </div>

          {mode !== 'login' && (
            <label className="auth-field">
              <span>{ui('Repeat password', 'تأكيد كلمة المرور')}</span>
              <span className="auth-input">
                <LockIcon />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </span>
            </label>
          )}

          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}

          <button className="solid block auth-submit" type="submit" disabled={busy}>
            {busy
              ? ui('Please wait…', 'يرجى الانتظار…')
              : mode === 'login'
                ? ui('Sign in', 'تسجيل الدخول')
                : mode === 'register'
                  ? ui('Create account', 'إنشاء حساب')
                  : ui('Set new password', 'تعيين كلمة المرور')}
            {!busy && (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14" />
                <path d="M13 6l6 6-6 6" />
              </svg>
            )}
          </button>

          {!firstRun && (
            <>
              {guestsAllowed && mode === 'login' && (
                <>
                  <div className="or">{ui('or', 'أو')}</div>
                  <button
                    type="button"
                    className="outline block"
                    onClick={() => void continueAsGuest()}
                    disabled={busy}
                  >
                    {ui('Continue as guest', 'المتابعة كضيف')}
                  </button>
                </>
              )}
              {mode !== 'login' && (
                <button type="button" className="link center" onClick={() => switchMode('login')}>
                  {ui('I already have an account', 'لديّ حساب بالفعل')}
                </button>
              )}
              {mode !== 'register' && (
                <button type="button" className="link center" onClick={() => switchMode('register')}>
                  {ui('I have an invite code', 'لديّ رمز دعوة')}
                </button>
              )}
              <small>
                {guestsAllowed
                  ? ui('Signing out ends the guest session.', 'تسجيل الخروج يُنهي جلسة الضيف.')
                  : ui(
                      "Accounts are by invitation only, to protect the site's transcription credits.",
                      'إنشاء الحسابات بالدعوة فقط للحفاظ على رصيد التفريغ.',
                    )}
              </small>
            </>
          )}
          <p className="security">
            {ui('Training only. Never enter real patient data.', 'للتدريب فقط. لا تُدخل بيانات مرضى حقيقيين.')}
          </p>
          <small dir="ltr">by Ibrahim Baabdullah</small>
        </form>
      </section>
    </main>
  );
}
