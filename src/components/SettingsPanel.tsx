import { useDisplay } from './Display';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { MeResponse } from '../../shared/api';
import { PASSWORD_MIN_LENGTH } from '../../shared/rules';
import { api } from '../api/client';
import { listMicrophones, Recorder, toMicrophoneError } from '../audio/recorder';
import { isTypingKey } from '../hooks/useHotkey';
import { keyLabel } from '../lib/format';
import type { Settings } from '../lib/settings';

interface Props {
  me: MeResponse;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  onSignOut: (clearHistory: boolean, everywhere?: boolean) => Promise<void>;
}

function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={`toggle ${disabled ? 'disabled' : ''}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <strong>{label}</strong>
        {hint && <small className="hint">{hint}</small>}
      </span>
    </label>
  );
}

export function SettingsPanel({ me, settings, updateSettings, onSignOut }: Props) {
  const { ui } = useDisplay();

  return (
    <div className="stack">
      <RecordingSettings settings={settings} updateSettings={updateSettings} />

      <section className="card">
        <h2>{ui('Transcription', 'التفريغ الصوتي')}</h2>
        <label className="field">
          <span>{ui('Language', 'اللغة')}</span>
          <select
            value={settings.language}
            onChange={(e) => updateSettings({ language: e.target.value as Settings['language'] })}
          >
            <option value="auto">
              {ui(
                'Automatic — Arabic, English, or both mixed (recommended)',
                'تلقائي للعربية والإنجليزية أو مزيج منهما (موصى به)',
              )}
            </option>
            <option value="ar">{ui('Mostly Arabic', 'العربية غالبًا')}</option>
            <option value="en">{ui('Mostly English', 'الإنجليزية غالبًا')}</option>
          </select>
          <small className="hint">
            {ui(
              'Speech is never translated: Arabic stays in Arabic script and English terms stay in English.',
              'يبقى كل جزء بلغته الأصلية دون ترجمة.',
            )}
          </small>
        </label>
        <Toggle
          checked={settings.removeFillers}
          onChange={(v) => updateSettings({ removeFillers: v })}
          label={ui('Remove filler words', 'إزالة كلمات الحشو')}
          hint={ui(
            'Leaves out “um”, “uh”, false starts and background sounds.',
            'يتجاهل التردد والتكرار في بداية الكلام وأصوات الخلفية.',
          )}
        />
        <Toggle
          checked={settings.useVocabulary}
          onChange={(v) => updateSettings({ useVocabulary: v })}
          disabled={!me.features.keytermsAvailable}
          label={ui('Use my vocabulary', 'استخدام مفرداتي')}
          hint={
            me.features.keytermsAvailable
              ? ui(
                  'Improves recognition of your terms. Adds an ElevenLabs keyterm charge on each recording.',
                  'يحسّن التعرّف على مصطلحاتك. تفرض ElevenLabs رسومًا إضافية على كل تسجيل.',
                )
              : ui('Disabled by the site admin.', 'عطّل المشرف هذه الميزة.')
          }
        />
        <Toggle
          checked={settings.enhance}
          onChange={(v) => updateSettings({ enhance: v })}
          disabled={!me.features.enhancementAvailable}
          label={ui(
            'AI clean-up of punctuation and capitalization',
            'تحسين الترقيم وتنسيق النص بالذكاء الاصطناعي',
          )}
          hint={
            me.features.enhancementAvailable
              ? ui(
                  'An AI model fixes punctuation, capitals and paragraphs only. If it changes any word, number or term, the original transcript is kept automatically.',
                  'يعدّل النموذج الترقيم وحالة الأحرف والفقرات فقط. يُحتفظ بالنص الأصلي تلقائيًا عند تغيّر أي كلمة أو رقم أو مصطلح.',
                )
              : ui(
                  'Not available on this site or for your account.',
                  'هذه الميزة غير متاحة لهذا الموقع أو الحساب.',
                )
          }
        />
      </section>

      <section className="card">
        <h2>{ui('Text', 'النص')}</h2>
        <Toggle
          checked={settings.autoCopy}
          onChange={(v) => updateSettings({ autoCopy: v })}
          label={ui('Copy new text to the clipboard automatically', 'نسخ النص الجديد تلقائيًا إلى الحافظة')}
          hint={ui(
            'Some browsers (especially Safari) block this; use the Copy button then.',
            'قد يمنع متصفحك النسخ التلقائي. استخدم زر النسخ عندها.',
          )}
        />
        <fieldset className="radio-group">
          <legend>{ui('When new text arrives', 'عند وصول نص جديد')}</legend>
          <label>
            <input
              type="radio"
              checked={settings.insertMode === 'append'}
              onChange={() => updateSettings({ insertMode: 'append' })}
            />
            {ui('Add it at the cursor (or the end)', 'إدراجه عند المؤشر أو في نهاية النص')}
          </label>
          <label>
            <input
              type="radio"
              checked={settings.insertMode === 'replace'}
              onChange={() => updateSettings({ insertMode: 'replace' })}
            />
            {ui('Replace the text in the editor', 'استبدال النص في المحرر')}
          </label>
        </fieldset>
      </section>

      <section className="card">
        <h2>{ui('Privacy', 'الخصوصية')}</h2>
        <Toggle
          checked={settings.saveHistory}
          onChange={(v) => updateSettings({ saveHistory: v })}
          label={ui('Keep a history on this device', 'حفظ سجل على هذا الجهاز')}
          hint={ui(
            'Transcripts are stored only in this browser. Only the latest clip is available for temporary playback.',
            'تُحفظ نصوص الإملاء في هذا المتصفح فقط. يتوفر المقطع الأخير مؤقتًا للاستماع.',
          )}
        />
      </section>

      <AccountSettings me={me} onSignOut={onSignOut} />
    </div>
  );
}

function RecordingSettings({ settings, updateSettings }: Pick<Props, 'settings' | 'updateSettings'>) {
  const { ui } = useDisplay();

  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [testLevel, setTestLevel] = useState<number | null>(null);
  const [testError, setTestError] = useState('');
  const testRecorder = useRef<Recorder | null>(null);

  const refreshMics = useCallback(() => {
    listMicrophones()
      .then(setMics)
      .catch(() => setMics([]));
  }, []);

  useEffect(() => {
    refreshMics();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshMics);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshMics);
      testRecorder.current?.cancel();
    };
  }, [refreshMics]);

  useEffect(() => {
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape' && e.code) updateSettings({ hotkey: e.code });
      setCapturing(false);
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [capturing, updateSettings]);

  const testMic = async () => {
    setTestError('');
    const r = new Recorder();
    testRecorder.current = r;
    try {
      await r.start({ deviceId: settings.deviceId || undefined, onLevel: setTestLevel });
      refreshMics(); // labels become visible after permission is granted
      window.setTimeout(() => {
        r.cancel();
        setTestLevel(null);
      }, 5000);
    } catch (err) {
      setTestLevel(null);
      setTestError(toMicrophoneError(err).message);
    }
  };

  const labelsHidden = mics.length > 0 && mics.every((m) => !m.label);

  return (
    <section className="card">
      <h2>{ui('Recording', 'التسجيل')}</h2>
      <fieldset className="radio-group">
        <legend>{ui('Recording mode', 'طريقة التسجيل')}</legend>
        <label>
          <input
            type="radio"
            checked={settings.mode === 'hold'}
            onChange={() => updateSettings({ mode: 'hold' })}
          />
          {ui(
            'Hold the mic or shortcut to talk, release to transcribe. A quick mic tap locks recording.',
            'اضغط مطولًا أثناء التحدث وأفلت للتفريغ، أو انقر للتثبيت',
          )}
        </label>
        <label>
          <input
            type="radio"
            checked={settings.mode === 'toggle'}
            onChange={() => updateSettings({ mode: 'toggle' })}
          />
          {ui('Tap to toggle — press once to start, again to stop', 'نقرة للتبديل بين بدء التسجيل وإيقافه')}
        </label>
      </fieldset>

      <div className="field">
        <span>
          {ui(
            'Keyboard shortcut (works while this page is open and focused)',
            'اختصار لوحة المفاتيح أثناء استخدام هذه الصفحة',
          )}
        </span>
        <div className="row">
          <kbd className="kbd">{settings.hotkey ? keyLabel(settings.hotkey) : ui('Off', 'متوقف')}</kbd>
          <button className="btn small" onClick={() => setCapturing(true)} disabled={capturing}>
            {capturing
              ? ui('Press any key… (Esc to cancel)', 'اضغط أي مفتاح أو Esc للإلغاء')
              : ui('Change', 'تغيير')}
          </button>
          {settings.hotkey && (
            <button className="btn small ghost" onClick={() => updateSettings({ hotkey: '' })}>
              {ui('Turn off', 'تعطيل')}
            </button>
          )}
        </div>
        <small className="hint">
          {settings.hotkey && isTypingKey(settings.hotkey)
            ? ui(
                `${keyLabel(settings.hotkey)} is ignored while typing. Choose an F-key (e.g. F2) for use in the editor.`,
                `يتوقف اختصار ${keyLabel(settings.hotkey)} أثناء الكتابة. اختر مفتاحًا مثل F2 لاستخدامه داخل المحرر.`,
              )
            : ui(
                'Websites cannot see keys pressed in other apps, so switch back to this tab to dictate.',
                'ارجع إلى هذه الصفحة لاستخدام الاختصار والإملاء.',
              )}
        </small>
      </div>

      <div className="field">
        <label htmlFor="mic-select">{ui('Microphone', 'الميكروفون')}</label>
        <div className="row">
          <select
            id="mic-select"
            value={settings.deviceId}
            onChange={(e) => updateSettings({ deviceId: e.target.value })}
          >
            <option value="">{ui('System default', 'الإعداد الافتراضي للنظام')}</option>
            {mics.map((m, i) => (
              <option key={m.deviceId} value={m.deviceId}>
                {m.label || `Microphone ${i + 1}`}
              </option>
            ))}
          </select>
          <button className="btn small" type="button" onClick={() => void testMic()} disabled={testLevel !== null}>
            {testLevel !== null ? ui('Listening…', 'جارٍ الاستماع…') : ui('Test', 'اختبار')}
          </button>
        </div>
        {testLevel !== null && (
          <div className="meter ok live-meter" aria-label={ui('Microphone level', 'مستوى صوت الميكروفون')}>
            <div style={{ width: `${Math.round(testLevel * 100)}%` }} />
          </div>
        )}
        {testError && <p className="notice error">{testError}</p>}
        {labelsHidden && (
          <small className="hint">
            {ui(
              'Press Test once to allow the microphone and see device names.',
              'اختر «اختبار» للسماح باستخدام الميكروفون وإظهار أسماء الأجهزة.',
            )}
          </small>
        )}
      </div>

      <Toggle
        checked={settings.skipSilence}
        onChange={(v) => updateSettings({ skipSilence: v })}
        label={ui("Don't send silent recordings", 'عدم إرسال التسجيلات الصامتة')}
        hint={ui(
          'Saves credits when the microphone picked up nothing. You can still choose “Send anyway”.',
          'يوفر الرصيد عند عدم رصد صوت. يمكنك اختيار الإرسال على أي حال.',
        )}
      />
      <Toggle
        checked={settings.keepMicOpen}
        onChange={(v) => updateSettings({ keepMicOpen: v })}
        label={ui('Keep the microphone ready between recordings', 'إبقاء الميكروفون جاهزًا بين التسجيلات')}
        hint={ui(
          "Starts faster so your first word isn't cut off. Your browser will show the microphone as in use while this page is open. Nothing is recorded or sent until you press the button.",
          'يبدأ التسجيل أسرع. سيعرض المتصفح أن الميكروفون قيد الاستخدام، ويبدأ التسجيل عند ضغط الزر فقط.',
        )}
      />
    </section>
  );
}

function AccountSettings({ me, onSignOut }: Pick<Props, 'me' | 'onSignOut'>) {
  if (me.user.guest) return <GuestAccount onSignOut={onSignOut} />;
  return <PasswordAccount me={me} onSignOut={onSignOut} />;
}

function GuestAccount({ onSignOut }: Pick<Props, 'onSignOut'>) {
  const { ui } = useDisplay();

  return (
    <section className="card">
      <h2>{ui('Account', 'الحساب')}</h2>
      <p>
        {ui('You are using VoiceSBAR as a', 'تستخدم VoiceSBAR بصفة')} <strong>{ui('guest', 'ضيف')}</strong>
        {ui(
          '. You have the same limits as other users, and this browser keeps you signed in.',
          '. تسري عليك حدود الاستخدام نفسها وتبقى جلستك في هذا المتصفح.',
        )}
      </p>
      <p className="hint">
        {ui(
          "Ending the guest session deletes it, together with its vocabulary and this device's history. To keep your work across devices, ask the site admin for an invite code.",
          'إنهاء الجلسة يحذف حساب الضيف ومفرداته والسجل على هذا الجهاز. لاستخدام حساب دائم اطلب من المشرف رمز دعوة.',
        )}
      </p>
      <div className="toolbar">
        <button className="btn" onClick={() => void onSignOut(true)}>
          {ui('End guest session', 'إنهاء جلسة الضيف')}
        </button>
      </div>
    </section>
  );
}

function PasswordAccount({ me, onSignOut }: Pick<Props, 'me' | 'onSignOut'>) {
  const { ui } = useDisplay();

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const change = async (e: FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (next.length < PASSWORD_MIN_LENGTH) {
      return setStatus({
        kind: 'error',
        message: ui(
          `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
          `استخدم ${PASSWORD_MIN_LENGTH} أحرف على الأقل.`,
        ),
      });
    }
    if (next !== repeat)
      return setStatus({
        kind: 'error',
        message: ui('The new passwords do not match.', 'كلمتا المرور الجديدتان غير متطابقتين.'),
      });
    setBusy(true);
    try {
      await api.changePassword(me.user.username, current, next);
      setCurrent('');
      setNext('');
      setRepeat('');
      setStatus({
        kind: 'success',
        message: ui(
          'Password changed. Other devices have been signed out.',
          'تم تغيير كلمة المرور وتسجيل الخروج من الأجهزة الأخرى.',
        ),
      });
    } catch (err) {
      setStatus({
        kind: 'error',
        message:
          err instanceof Error ? err.message : ui('Could not change the password.', 'تعذّر تغيير كلمة المرور.'),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2>{ui('Account', 'الحساب')}</h2>
      <p>
        {ui('Signed in as', 'سجّلت الدخول باسم')} <strong>{me.user.username}</strong>
        {me.user.role === 'admin' ? ui(' (admin)', ' (مشرف)') : ''}.
      </p>
      <form onSubmit={change} className="password-form">
        <h3>{ui('Change password', 'تغيير كلمة المرور')}</h3>
        <input type="text" autoComplete="username" value={me.user.username} readOnly hidden />
        <label className="field">
          <span>{ui('Current password', 'كلمة المرور الحالية')}</span>
          <input
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{ui('New password', 'كلمة المرور الجديدة')}</span>
          <input
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{ui('Repeat new password', 'تأكيد كلمة المرور الجديدة')}</span>
          <input
            type="password"
            autoComplete="new-password"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
          />
        </label>
        {status && <p className={`notice ${status.kind}`}>{status.message}</p>}
        <button className="btn" type="submit" disabled={busy || !current || !next}>
          {busy ? ui('Saving…', 'جارٍ الحفظ…') : ui('Change password', 'تغيير كلمة المرور')}
        </button>
      </form>
      <div className="toolbar">
        <button className="btn" onClick={() => void onSignOut(false)}>
          {ui('Sign out', 'تسجيل الخروج')}
        </button>
        <button className="btn" onClick={() => void onSignOut(true)}>
          {ui("Sign out and clear this device's history", 'تسجيل الخروج ومسح السجل على هذا الجهاز')}
        </button>
        <button className="btn ghost" onClick={() => void onSignOut(false, true)}>
          {ui('Sign out on all devices', 'تسجيل الخروج من كل الأجهزة')}
        </button>
      </div>
    </section>
  );
}
