import { useDisplay } from './Display';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AdminInviteRow, AdminOverview, AdminUserRow, CreatedCode } from '../../shared/api';
import { api } from '../api/client';
import { copyText } from '../lib/clipboard';
import { formatDay, formatMinutes } from '../lib/format';

function parseMinutes(value: string): number | null {
  const v = value.trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function CodeBox({ title, created, onClose }: { title: string; created: CreatedCode; onClose: () => void }) {
  const { ui } = useDisplay();

  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/#invite=${created.code}`;
  const isInvite = created.code.startsWith('WTC-');
  const copy = async (text: string) => {
    if ((await copyText(text)) !== 'failed') {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };
  return (
    <div className="notice success code-box" role="status">
      <strong>{title}</strong>
      <code className="code" dir="ltr">
        {created.code}
      </code>
      <p className="hint">
        {ui(
          'Shown only once. It works one time and expires on',
          'يظهر الرمز مرة واحدة ويُستخدم مرة واحدة فقط. تنتهي صلاحيته في',
        )}{' '}
        {formatDay(created.expiresAt)}
        {ui('. Send it privately.', '. أرسله بشكل خاص.')}
        {isInvite
          ? ui(
              ' The person opens the site, chooses “I have an invite code” and picks a username and password.',
              ' يختار المستلم «لديّ رمز دعوة» ويحدد اسم المستخدم وكلمة المرور.',
            )
          : ui(
              ' The person opens the site, chooses “Forgot password?” and enters their username, this code and a new password.',
              ' يختار المستلم «نسيت كلمة المرور؟» ويدخل اسم المستخدم والرمز وكلمة مرور جديدة.',
            )}
      </p>
      <div className="toolbar">
        <button className="btn small primary" onClick={() => void copy(created.code)}>
          {copied ? ui('✓ Copied', 'تم النسخ') : ui('Copy code', 'نسخ الرمز')}
        </button>
        {isInvite && (
          <button className="btn small" onClick={() => void copy(link)}>
            {ui('Copy invite link', 'نسخ رابط الدعوة')}
          </button>
        )}
        <button className="btn small ghost" onClick={onClose}>
          {ui('Done', 'تم')}
        </button>
      </div>
    </div>
  );
}

export function AdminPanel({ currentUserId }: { currentUserId: number }) {
  const { ui } = useDisplay();

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [invites, setInvites] = useState<AdminInviteRow[]>([]);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ title: string; code: CreatedCode } | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);

  const reload = useCallback(
    () =>
      Promise.all([api.admin.overview(), api.admin.users(), api.admin.invites()]).then(
        ([o, u, i]) => {
          setOverview(o);
          setUsers(u.users);
          setInvites(i.invites);
          setLoadedAt(Date.now() / 1000);
          setError('');
        },
        (err: unknown) =>
          setError(
            err instanceof Error ? err.message : ui('Could not load admin data.', 'تعذّر تحميل بيانات الإدارة.'),
          ),
      ),
    [ui],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : ui('That did not work.', 'تعذّر تنفيذ الطلب.'));
    }
  };

  return (
    <div className="stack">
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {overview && <Overview o={overview} />}
      {created && <CodeBox title={created.title} created={created.code} onClose={() => setCreated(null)} />}
      <InviteForm
        onCreated={async (code) => {
          setCreated({ title: ui('Invite code created', 'تم إنشاء رمز الدعوة'), code });
          await reload();
        }}
        onError={setError}
      />
      <section className="card">
        <h2>
          {ui('People (', 'المستخدمون (')}
          {users.length})
        </h2>
        <ul className="user-list">
          {users.map((u) => (
            <UserRow
              key={u.id}
              user={u}
              isSelf={u.id === currentUserId}
              onUpdate={(patch) => run(() => api.admin.updateUser(u.id, patch))}
              onDelete={() => run(() => api.admin.deleteUser(u.id))}
              onResetCode={() =>
                run(async () =>
                  setCreated({
                    title: ui('Password reset code for ', 'رمز استعادة كلمة مرور ') + `${u.username}`,
                    code: await api.admin.resetCode(u.id),
                  }),
                )
              }
            />
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>{ui('Codes', 'الرموز')}</h2>
        {invites.length === 0 ? (
          <p className="muted">{ui('No codes yet.', 'لا توجد رموز حتى الآن.')}</p>
        ) : (
          <ul className="invite-list">
            {invites.map((i) => {
              const now = loadedAt;
              const state = i.usedAt
                ? ui('used by ', 'استخدمه ') + `${i.usedByUsername ?? ui('a deleted user', 'مستخدم محذوف')}`
                : i.expiresAt < now
                  ? ui('expired', 'منتهي الصلاحية')
                  : ui('active until ', 'صالح حتى ') + formatDay(i.expiresAt);
              return (
                <li key={i.id} className="invite-item">
                  <div>
                    <strong>
                      {i.kind === 'reset'
                        ? ui('Password reset for ', 'استعادة كلمة مرور ') + `${i.targetUsername ?? '?'}`
                        : ui(`Invite (${i.role})`, i.role === 'admin' ? 'دعوة مشرف' : 'دعوة مستخدم')}
                    </strong>
                    {i.note && <span className="muted"> · {i.note}</span>}
                    <div className="muted small-text">
                      {ui('Created', 'تاريخ الإنشاء')} {formatDay(i.createdAt)} · {state}
                    </div>
                  </div>
                  {!i.usedAt && i.expiresAt >= now && (
                    <button
                      className="btn small ghost"
                      onClick={() => void run(() => api.admin.deleteInvite(i.id))}
                    >
                      {ui('Revoke', 'إلغاء الرمز')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Overview({ o }: { o: AdminOverview }) {
  const { ui } = useDisplay();

  return (
    <section className="card">
      <h2>{ui('Overview', 'نظرة عامة')}</h2>
      {!o.providers.elevenlabsConfigured && (
        <p className="notice error">
          {ui('ElevenLabs is not configured. Add the', 'لم يتم إعداد ElevenLabs. أضف المفتاح')}{' '}
          <code>ELEVENLABS_API_KEY</code>{' '}
          {ui('secret in Cloudflare and redeploy.', 'إلى أسرار Cloudflare وأعد النشر.')}
        </p>
      )}
      <div className="stats">
        <div className="stat">
          <span className="stat-value">{formatMinutes(o.dayAudioSeconds)}</span>
          <span className="stat-label">
            {ui('minutes today (site cap', 'دقيقة اليوم (حد الموقع')} {formatMinutes(o.globalDailyLimitSeconds)})
          </span>
        </div>
        <div className="stat">
          <span className="stat-value">{formatMinutes(o.monthAudioSeconds)}</span>
          <span className="stat-label">
            {ui('minutes this month (cap', 'دقيقة هذا الشهر (الحد')} {formatMinutes(o.globalMonthlyLimitSeconds)})
          </span>
        </div>
        <div className="stat">
          <span className="stat-value">${o.estimatedMonthCostUsd.toFixed(2)}</span>
          <span className="stat-label">
            {ui('estimated ElevenLabs cost this month', 'تكلفة ElevenLabs التقديرية لهذا الشهر')}
          </span>
        </div>
        <div className="stat">
          <span className="stat-value">{o.dayRequests}</span>
          <span className="stat-label">
            {ui('recordings today (', 'تسجيل اليوم (')}
            {o.dayErrors} {ui('failed)', 'لم ينجح)')}
          </span>
        </div>
      </div>
      <p className="hint">
        {ui('AI clean-up:', 'تحسين النص بالذكاء الاصطناعي')}{' '}
        {o.providers.enhancementConfigured
          ? ui(
              `on (${o.providers.enhanceModel}), ${o.monthEnhanceRequests} requests this month`,
              `مفعّل (${o.providers.enhanceModel})، ${o.monthEnhanceRequests} طلب هذا الشهر`,
            )
          : ui('not configured', 'غير معدّ')}{' '}
        {ui('· Vocabulary minutes this month:', '· دقائق المفردات لهذا الشهر')}{' '}
        {formatMinutes(o.monthKeytermSeconds)} {ui('· Period', '· الفترة')} {o.month} ({o.timeZone}
        {ui('). The estimate uses the prices in', '). يعتمد التقدير على الأسعار في')} <code>wrangler.toml</code>
        {ui('; your ElevenLabs dashboard is authoritative.', 'والمرجع النهائي هو لوحة ElevenLabs.')}
      </p>
    </section>
  );
}

function InviteForm({
  onCreated,
  onError,
}: {
  onCreated: (c: CreatedCode) => Promise<void>;
  onError: (m: string) => void;
}) {
  const { ui } = useDisplay();

  const [note, setNote] = useState('');
  const [daily, setDaily] = useState('');
  const [monthly, setMonthly] = useState('');
  const [days, setDays] = useState('7');
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const code = await api.admin.createInvite({
        role,
        note: note.trim() || undefined,
        dailyLimitMinutes: parseMinutes(daily),
        monthlyLimitMinutes: parseMinutes(monthly),
        expiresInDays: Math.min(30, Math.max(1, Number(days) || 7)),
      });
      setNote('');
      await onCreated(code);
    } catch (err) {
      onError(err instanceof Error ? err.message : ui('Could not create the invite.', 'تعذّر إنشاء الدعوة.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>{ui('Invite someone', 'دعوة مستخدم')}</h2>
      <div className="grid-2">
        <label className="field">
          <span>{ui('Note (who is it for?)', 'ملاحظة عن المستلم')}</span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder={ui('e.g. Dr. Sara', 'مثل د. سارة')}
          />
        </label>
        <label className="field">
          <span>{ui('Role', 'الصلاحية')}</span>
          <select value={role} onChange={(e) => setRole(e.target.value as 'user' | 'admin')}>
            <option value="user">{ui('User', 'مستخدم')}</option>
            <option value="admin">
              {ui('Admin (can invite and manage people)', 'مشرف يملك صلاحية الدعوة وإدارة المستخدمين')}
            </option>
          </select>
        </label>
        <label className="field">
          <span>{ui('Daily limit (minutes)', 'الحد اليومي بالدقائق')}</span>
          <input
            inputMode="decimal"
            value={daily}
            onChange={(e) => setDaily(e.target.value)}
            placeholder={ui('site default', 'الافتراضي للموقع')}
          />
        </label>
        <label className="field">
          <span>{ui('Monthly limit (minutes)', 'الحد الشهري بالدقائق')}</span>
          <input
            inputMode="decimal"
            value={monthly}
            onChange={(e) => setMonthly(e.target.value)}
            placeholder={ui('site default', 'الافتراضي للموقع')}
          />
        </label>
        <label className="field">
          <span>{ui('Code expires after (days)', 'صلاحية الرمز بالأيام')}</span>
          <input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
        </label>
      </div>
      <button className="btn primary" type="submit" disabled={busy}>
        {busy ? ui('Creating…', 'جارٍ الإنشاء…') : ui('Create invite code', 'إنشاء رمز دعوة')}
      </button>
    </form>
  );
}

function UserRow({
  user,
  isSelf,
  onUpdate,
  onDelete,
  onResetCode,
}: {
  user: AdminUserRow;
  isSelf: boolean;
  onUpdate: (patch: Parameters<typeof api.admin.updateUser>[1]) => Promise<void>;
  onDelete: () => Promise<void>;
  onResetCode: () => Promise<void>;
}) {
  const { ui } = useDisplay();

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [daily, setDaily] = useState('');
  const [monthly, setMonthly] = useState('');

  const startEdit = () => {
    setDaily(user.customDailyLimit ? String(user.dailyLimitSeconds / 60) : '');
    setMonthly(user.customMonthlyLimit ? String(user.monthlyLimitSeconds / 60) : '');
    setEditing(true);
  };

  return (
    <li className={`user-item ${user.disabled ? 'disabled' : ''}`}>
      <div className="user-main">
        <div>
          <strong>{user.username}</strong>
          {user.role === 'admin' && <span className="badge">{ui('admin', 'مشرف')}</span>}
          {user.guest && <span className="badge muted-badge">{ui('guest', 'ضيف')}</span>}
          {user.disabled && <span className="badge danger">{ui('disabled', 'معطّل')}</span>}
          {!user.enhanceAllowed && <span className="badge muted-badge">{ui('AI off', 'التحسين متوقف')}</span>}
          {isSelf && <span className="badge muted-badge">{ui('you', 'أنت')}</span>}
        </div>
        <div className="muted small-text">
          {ui('Today', 'اليوم')} {formatMinutes(user.daySeconds)}/{formatMinutes(user.dailyLimitSeconds)}{' '}
          {ui('min', 'دقيقة')}
          {user.customDailyLimit ? '' : ui(' (default)', ' (افتراضي)')} {ui('· Month', '· الشهر')}{' '}
          {formatMinutes(user.monthSeconds)}/{formatMinutes(user.monthlyLimitSeconds)} {ui('min', 'دقيقة')}
          {user.customMonthlyLimit ? '' : ui(' (default)', ' (افتراضي)')} {ui('· Last sign-in', '· آخر دخول')}{' '}
          {user.lastLoginAt ? formatDay(user.lastLoginAt) : ui('never', 'لم يسجّل الدخول')}
        </div>
      </div>
      {editing ? (
        <form
          className="limit-form"
          onSubmit={(e) => {
            e.preventDefault();
            void onUpdate({
              dailyLimitMinutes: parseMinutes(daily),
              monthlyLimitMinutes: parseMinutes(monthly),
            }).then(() => setEditing(false));
          }}
        >
          <label className="field">
            <span>{ui('Daily minutes', 'الدقائق اليومية')}</span>
            <input
              inputMode="decimal"
              value={daily}
              onChange={(e) => setDaily(e.target.value)}
              placeholder="default"
            />
          </label>
          <label className="field">
            <span>{ui('Monthly minutes', 'الدقائق الشهرية')}</span>
            <input
              inputMode="decimal"
              value={monthly}
              onChange={(e) => setMonthly(e.target.value)}
              placeholder="default"
            />
          </label>
          <button className="btn small primary" type="submit">
            {ui('Save', 'حفظ')}
          </button>
          <button className="btn small ghost" type="button" onClick={() => setEditing(false)}>
            {ui('Cancel', 'إلغاء')}
          </button>
        </form>
      ) : confirmDelete ? (
        <div className="inline-confirm">
          {ui('Delete', 'هل تريد حذف')} {user.username} {ui('permanently?', 'نهائيًا؟')}
          <button className="btn small danger" onClick={() => void onDelete()}>
            {ui('Delete', 'حذف')}
          </button>
          <button className="btn small" onClick={() => setConfirmDelete(false)}>
            {ui('Cancel', 'إلغاء')}
          </button>
        </div>
      ) : (
        <div className="user-actions">
          <button className="btn small" onClick={startEdit}>
            {ui('Limits', 'الحدود')}
          </button>
          <button className="btn small" onClick={() => void onUpdate({ enhanceAllowed: !user.enhanceAllowed })}>
            {user.enhanceAllowed ? ui('Turn AI off', 'إيقاف التحسين') : ui('Turn AI on', 'تفعيل التحسين')}
          </button>
          {!user.guest && (
            <button className="btn small" onClick={() => void onResetCode()}>
              {ui('Reset password', 'إعادة تعيين كلمة المرور')}
            </button>
          )}
          {!isSelf && (
            <>
              <button className="btn small" onClick={() => void onUpdate({ disabled: !user.disabled })}>
                {user.disabled ? ui('Enable', 'تفعيل') : ui('Disable', 'تعطيل')}
              </button>
              {!user.guest && (
                <button
                  className="btn small"
                  onClick={() => void onUpdate({ role: user.role === 'admin' ? 'user' : 'admin' })}
                >
                  {user.role === 'admin' ? ui('Make user', 'تعيين كمستخدم') : ui('Make admin', 'تعيين كمشرف')}
                </button>
              )}
              <button className="btn small danger-outline" onClick={() => setConfirmDelete(true)}>
                {ui('Delete', 'حذف')}
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}
