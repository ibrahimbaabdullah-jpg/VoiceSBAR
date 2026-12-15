import { ClipboardList, Mic, BookOpen, History, Settings, Users, ChevronDown, ShieldCheck } from 'lucide-react';
import { Display, useDisplay, Language, Theme, Sheet } from './components/Display';
import { useCallback, useEffect, useState } from 'react';
import type { MeResponse, UsageSummary } from '../shared/api';
import { api, ApiError, onUnauthorized } from './api/client';
import { AdminPanel } from './components/AdminPanel';
import { AuthScreen } from './components/AuthScreen';
import { Brand } from './components/Brand';
import { DictatePanel } from './components/DictatePanel';
import { HandoffPanel } from './components/HandoffPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { UsageMeter } from './components/UsageMeter';
import { VocabularyPanel } from './components/VocabularyPanel';
import { clearStoredHistory, useHistory } from './lib/history';
import { useSettings } from './lib/settings';

type Tab = 'handoff' | 'dictate' | 'history' | 'vocabulary' | 'settings' | 'admin';
const TABS: { id: Tab; label: string; adminOnly?: boolean }[] = [
  { id: 'handoff', label: 'Handoff' },
  { id: 'dictate', label: 'Dictate' },
  { id: 'history', label: 'History' },
  { id: 'vocabulary', label: 'Vocabulary' },
  { id: 'settings', label: 'Settings' },
  { id: 'admin', label: 'Admin', adminOnly: true },
];

function tabFromHash(): Tab {
  const id = window.location.hash.replace(/^#\/?/, '');
  return (TABS.find((t) => t.id === id)?.id ?? 'handoff') as Tab;
}

export function App() {
  return (
    <Display>
      <Session />
    </Display>
  );
}
function Session() {
  const { ui } = useDisplay();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'signed-out' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');

  const load = useCallback(
    () =>
      api.me().then(
        (data) => {
          setMe(data);
          setStatus('ready');
        },
        (err: unknown) => {
          if (err instanceof ApiError && err.status === 401) {
            setMe(null);
            setStatus('signed-out');
          } else {
            setLoadError(err instanceof Error ? err.message : 'Could not load the app.');
            setStatus('error');
          }
        },
      ),
    [],
  );

  useEffect(() => {
    void load();
    return onUnauthorized(() => {
      setMe(null);
      setStatus('signed-out');
    });
  }, [load]);

  if (status === 'loading') {
    return (
      <div className="center-screen" aria-busy="true">
        <p className="muted">{ui('Loading…', 'جارٍ التحميل…')}</p>
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <Brand />
          <p className="notice error" role="alert">
            {loadError}
          </p>
          <button className="btn primary" onClick={() => void load()}>
            {ui('Try again', 'إعادة المحاولة')}
          </button>
        </div>
      </div>
    );
  }
  if (status === 'signed-out' || !me) {
    return <AuthScreen onSignedIn={() => void load()} />;
  }
  return (
    <SignedInApp
      me={me}
      onUsage={(usage) => setMe((m) => (m ? { ...m, usage } : m))}
      onSignedOut={() => {
        setMe(null);
        setStatus('signed-out');
      }}
    />
  );
}

function SignedInApp({
  me,
  onUsage,
  onSignedOut,
}: {
  me: MeResponse;
  onUsage: (u: UsageSummary) => void;
  onSignedOut: () => void;
}) {
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [settings, updateSettings] = useSettings();
  const history = useHistory(me.user.username);
  const [editorText, setEditorText] = useState('');
  const [vocabularyCount, setVocabularyCount] = useState(0);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    api
      .getVocabulary()
      .then((v) => setVocabularyCount(v.terms.length))
      .catch(() => undefined);
  }, []);

  const go = (t: Tab) => {
    document.documentElement.scrollTo?.(0, 0);
    setTab(t);
    window.history.replaceState(null, '', t === 'handoff' ? window.location.pathname : `#/${t}`);
  };

  const signOut = async (clearHistory: boolean, everywhere = false) => {
    try {
      await (everywhere ? api.logoutAll() : api.logout());
    } catch {
      // Even if the server is unreachable, forget the session locally.
    }
    if (clearHistory) clearStoredHistory(me.user.username);
    onSignedOut();
  };

  const { ui } = useDisplay();
  const [account, menu] = useState(false);
  const [privacy, info] = useState(false);
  const names = {
    handoff: 'التسليم',
    dictate: 'الإملاء',
    history: 'السجل',
    vocabulary: 'المفردات',
    settings: 'الإعدادات',
    admin: 'الإدارة',
  };
  const icons = {
    handoff: ClipboardList,
    dictate: Mic,
    history: History,
    vocabulary: BookOpen,
    settings: Settings,
    admin: Users,
  };
  const visibleTabs = TABS.filter((t) => !t.adminOnly || me.user.role === 'admin');

  return (
    <div className="app">
      <header>
        <div className="top wrap">
          <Brand />
          <nav aria-label={ui('Sections', 'الأقسام')}>
            {visibleTabs.slice(0, 4).map((t) => {
              const Icon = icons[t.id];
              return (
                <button
                  key={t.id}
                  className={tab === t.id ? 'active' : ''}
                  aria-current={tab === t.id ? 'page' : undefined}
                  onClick={() => go(t.id)}
                >
                  <Icon size={19} />
                  {ui(t.label, names[t.id])}
                </button>
              );
            })}
          </nav>
          <div className="util">
            <Language />
            <div className="tools">
              <Theme />
              {visibleTabs.slice(4).map((t) => {
                const Icon = icons[t.id];
                return (
                  <button
                    className="iconbtn"
                    key={t.id}
                    aria-label={ui(t.label, names[t.id])}
                    onClick={() => go(t.id)}
                  >
                    <Icon size={19} />
                  </button>
                );
              })}
            </div>
            <button className="user" aria-label={ui('Account menu', 'قائمة الحساب')} onClick={() => menu(true)}>
              <span>{me.user.username.slice(0, 2).toUpperCase()}</span>
              <ChevronDown size={15} />
            </button>
          </div>
        </div>
      </header>
      {account && (
        <Sheet title={me.user.guest ? ui('Guest', 'ضيف') : me.user.username} close={() => menu(false)}>
          <UsageMeter usage={me.usage} />
          <Theme />
          {visibleTabs.slice(4).map((t) => (
            <button
              className="setting"
              key={t.id}
              onClick={() => {
                menu(false);
                go(t.id);
              }}
            >
              {ui(t.label, names[t.id])}
            </button>
          ))}
        </Sheet>
      )}
      <main className="wrap">
        {/* The handoff and dictation panels stay mounted to preserve text. Switching tabs discards local audio. */}
        <div hidden={tab !== 'handoff'}>
          <HandoffPanel
            me={me}
            settings={settings}
            updateSettings={updateSettings}
            vocabularyCount={vocabularyCount}
            onUsage={onUsage}
            active={tab === 'handoff'}
          />
        </div>
        <div hidden={tab !== 'dictate'}>
          <DictatePanel
            me={me}
            settings={settings}
            updateSettings={updateSettings}
            text={editorText}
            setText={setEditorText}
            vocabularyCount={vocabularyCount}
            onUsage={onUsage}
            onTranscribed={(entry) => settings.saveHistory && history.add(entry)}
            active={tab === 'dictate'}
          />
        </div>
        <div className="secondary" hidden={tab === 'handoff' || tab === 'dictate'}>
          {(tab === 'settings' || tab === 'admin') && (
            <h1>{ui(tab === 'settings' ? 'Settings' : 'Admin', names[tab])}</h1>
          )}
          {tab === 'history' && (
            <HistoryPanel
              history={history}
              enabled={settings.saveHistory}
              onUse={(text) => {
                setEditorText((current) => (current.trim() ? `${current.trimEnd()}\n\n${text}` : text));
                go('dictate');
              }}
            />
          )}
          {tab === 'vocabulary' && (
            <VocabularyPanel features={me.features} onSaved={(terms) => setVocabularyCount(terms.length)} />
          )}
          {tab === 'settings' && (
            <SettingsPanel me={me} settings={settings} updateSettings={updateSettings} onSignOut={signOut} />
          )}
          {tab === 'admin' && me.user.role === 'admin' && <AdminPanel currentUserId={me.user.id} />}
        </div>
      </main>
      <footer className="wrap">
        <span dir="ltr">
          VoiceSBAR <span>by Ibrahim Baabdullah</span>
        </span>
        <button onClick={() => info(true)}>
          <ShieldCheck size={16} />
          {ui('Privacy & data', 'الخصوصية والبيانات')}
        </button>
        <a href="https://github.com/ibrahimbaabdullah-jpg/VoiceSBAR" target="_blank" rel="noreferrer">
          {ui('Open source (MIT)', 'مفتوح المصدر (MIT)')}
        </a>
      </footer>
      {privacy && (
        <Sheet title={ui('Privacy & data', 'الخصوصية والبيانات')} close={() => info(false)}>
          <p>
            {ui(
              'Audio goes to ElevenLabs for transcription. Google Gemini processes notes for reports. Optional punctuation and vocabulary features also use external providers. Each provider has its own terms. This site does not store recordings, reports or notes on the server.',
              'يُرسل الصوت إلى ElevenLabs للتفريغ والملاحظات إلى Google Gemini لإنشاء التقرير. تستخدم ميزتا الترقيم والمفردات مزودين خارجيين أيضًا. لكل مزود شروطه. لا يحفظ الموقع التسجيلات أو الملاحظات أو التقارير على الخادم.',
            )}
          </p>
          <p>
            {ui(
              'The latest clip is available in memory for playback. Dictation history can be saved on this device. Handoff notes never go to history. Use fictional cases only.',
              'يتوفر آخر مقطع مؤقتًا للاستماع. يمكن حفظ سجل الإملاء على الجهاز ولا تدخل ملاحظات التسليم في السجل. للتدريب بحالات وهمية فقط.',
            )}
          </p>
          <a className="text" href="/third-party-notices.txt" target="_blank" rel="noreferrer">
            {ui('Font and icon licenses', 'تراخيص الخطوط والأيقونات')}
          </a>
        </Sheet>
      )}
    </div>
  );
}
