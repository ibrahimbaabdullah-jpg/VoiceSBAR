import { createContext, useContext, useCallback, useEffect, useState, useId, useRef, type ReactNode } from 'react';
import { Globe, Moon, Sun, X, GraduationCap } from 'lucide-react';
import { readJson, writeJson } from '../lib/storage';
import type { SbarLanguage } from '../../shared/sbar';
import type { UsageSummary } from '../../shared/api';
import { UsageMeter } from './UsageMeter';
import { formatMinutes } from '../lib/format';
const key = 'vsbar.handoffLanguage.v1';
const themeKey = 'vsbar.theme';
const Context = createContext({
  language: 'ar' as SbarLanguage,
  switches: 0,
  night: false,
  changeLanguage: () => {},
  changeTheme: () => {},
});
export function Display({ children }: { children: ReactNode }) {
  const [language, set] = useState<SbarLanguage>(() => (readJson<string>(key, 'ar') === 'en' ? 'en' : 'ar'));
  const [switches, count] = useState(0);
  const [night, dark] = useState(() =>
    readJson(themeKey, window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false),
  );
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.dataset.theme = night ? 'night' : 'day';
  }, [language, night]);
  function changeLanguage() {
    const next = language === 'ar' ? 'en' : 'ar';
    set(next);
    count((v) => v + 1);
    writeJson(key, next);
  }
  function changeTheme() {
    dark(!night);
    writeJson(themeKey, !night);
  }
  return (
    <Context.Provider value={{ language, night, switches, changeTheme, changeLanguage }}>
      {children}
    </Context.Provider>
  );
}
export function useDisplay() {
  const display = useContext(Context);
  const ui = useCallback((en: string, ar: string) => (display.language === 'ar' ? ar : en), [display.language]);
  return { ...display, ui };
}
export function Language() {
  const { ui, changeLanguage } = useDisplay();
  return (
    <button className="lang" onClick={changeLanguage} lang={ui('ar', 'en')}>
      <Globe size={18} />
      {ui('العربية', 'English')}
    </button>
  );
}
export function Theme() {
  const { ui, night, changeTheme } = useDisplay();
  return (
    <button
      className="iconbtn"
      onClick={changeTheme}
      aria-label={night ? ui('Light mode', 'الوضع الفاتح') : ui('Dark mode', 'الوضع الداكن')}
    >
      {night ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}
export function Sheet({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  const { ui } = useDisplay();
  useEffect(() => {
    const el = ref.current!;
    if (el.showModal) el.showModal();
    else el.open = true;
    return () => el.close?.();
  }, []);
  return (
    <dialog
      data-hotkey-pass
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-labelledby={id}
    >
      <div className="sheet">
        <div className="row mb">
          <h2 id={id}>{title}</h2>
          <button className="iconbtn" aria-label={ui('Close', 'إغلاق')} onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Heading({ title, usage, children }: { title: string; usage: UsageSummary; children?: ReactNode }) {
  const { ui } = useDisplay();
  const [show, open] = useState(false);
  const pct = Math.min(1, usage.daySeconds / Math.max(1, usage.dayLimitSeconds));
  return (
    <div className="heading row">
      <div>
        <h1>{title}</h1>
        <div className="sub">
          <GraduationCap size={18} />
          {ui(
            'Training only. Use fictional cases and review every draft.',
            'للتدريب فقط. استخدم حالات وهمية وراجع كل مسودة.',
          )}
        </div>
      </div>
      <div className="actions">
        <button className="use" onClick={() => open(true)}>
          <svg width="27" height="27" viewBox="0 0 30 30" aria-hidden="true">
            <circle cx="15" cy="15" r="11" fill="none" stroke="var(--line)" strokeWidth="3.4" />
            <circle
              cx="15"
              cy="15"
              r="11"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="3.4"
              strokeDasharray={`${pct * 69.12} 100`}
              transform="rotate(-90 15 15)"
            />
          </svg>
          <span>
            <b dir="ltr">
              {formatMinutes(usage.daySeconds)}/{formatMinutes(usage.dayLimitSeconds)}
            </b>{' '}
            {ui('min today', 'دقيقة اليوم')}
          </span>
        </button>
        {children}
      </div>
      {show && (
        <Sheet title={ui('Recording time', 'وقت التسجيل')} close={() => open(false)}>
          <UsageMeter usage={usage} />
        </Sheet>
      )}
    </div>
  );
}
