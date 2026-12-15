import { useDisplay } from './Display';
import { useMemo, useState } from 'react';
import { copyText } from '../lib/clipboard';
import { formatDate, languageName } from '../lib/format';
import { HISTORY_LIMIT, type useHistory } from '../lib/history';

interface Props {
  history: ReturnType<typeof useHistory>;
  enabled: boolean;
  onUse: (text: string) => void;
}

export function HistoryPanel({ history, enabled, onUse }: Props) {
  const { ui } = useDisplay();

  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? history.entries.filter((e) => e.text.toLowerCase().includes(q)) : history.entries;
  }, [history.entries, query]);

  const copy = async (id: string, text: string) => {
    const method = await copyText(text);
    setCopiedId(method === 'failed' ? null : id);
    if (method !== 'failed') window.setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <section className="card" aria-label={ui('History', 'السجل')}>
      <div className="section-head">
        <h2>{ui('History', 'السجل')}</h2>
        {history.entries.length > 0 &&
          (confirmClear ? (
            <span className="inline-confirm">
              {ui('Delete all', 'هل تريد حذف كل النصوص وعددها')} {history.entries.length}?
              <button
                className="btn small danger"
                onClick={() => {
                  history.clear();
                  setConfirmClear(false);
                }}
              >
                {ui('Delete all', 'حذف الكل')}
              </button>
              <button className="btn small" onClick={() => setConfirmClear(false)}>
                {ui('Cancel', 'إلغاء')}
              </button>
            </span>
          ) : (
            <button className="btn small ghost" onClick={() => setConfirmClear(true)}>
              {ui('Clear history', 'مسح السجل')}
            </button>
          ))}
      </div>
      <p className="hint">
        {ui('Stored only in this browser on this device (last', 'يحتفظ هذا المتصفح فقط بآخر النصوص (حتى')}{' '}
        {HISTORY_LIMIT}
        {ui('). The server never keeps your transcripts.', '). لا يحفظ الخادم نصوصك.')}
        {!enabled &&
          ui(' Saving new history is turned off in Settings.', ' حفظ النصوص الجديدة متوقف في الإعدادات.')}
      </p>
      {history.entries.length > 0 && (
        <input
          className="search"
          type="search"
          placeholder={ui('Search history…', 'البحث في السجل…')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={ui('Search history', 'البحث في السجل')}
        />
      )}
      {filtered.length === 0 ? (
        <p className="muted empty">
          {history.entries.length
            ? ui('No matches.', 'لا توجد نتائج مطابقة.')
            : ui('Nothing here yet. Your transcriptions will appear here.', 'ستظهر نصوص الإملاء هنا.')}
        </p>
      ) : (
        <ul className="history-list">
          {filtered.map((e) => (
            <li key={e.id} className="history-item">
              <div className="history-meta muted">
                {formatDate(e.createdAt)} · {languageName(e.languageCode)} · {e.durationSeconds.toFixed(1)}{' '}
                {ui('s', 'ث')}
                {e.enhanced ? ui(' · AI cleaned', ' · محسّن بالذكاء الاصطناعي') : ''}
              </div>
              <p className="history-text" dir="auto">
                {e.text}
              </p>
              <div className="history-actions">
                <button className="btn small primary" onClick={() => void copy(e.id, e.text)}>
                  {copiedId === e.id ? ui('✓ Copied', 'تم النسخ') : ui('Copy', 'نسخ')}
                </button>
                <button className="btn small" onClick={() => onUse(e.text)}>
                  {ui('Add to editor', 'إضافة إلى المحرر')}
                </button>
                {e.enhanced && e.rawText !== e.text && (
                  <button className="btn small" onClick={() => void copy(`${e.id}-raw`, e.rawText)}>
                    {copiedId === `${e.id}-raw` ? ui('✓ Copied', 'تم النسخ') : ui('Copy original', 'نسخ الأصل')}
                  </button>
                )}
                <button
                  className="btn small ghost"
                  onClick={() => history.remove(e.id)}
                  aria-label={ui('Delete this entry', 'حذف هذا النص')}
                >
                  {ui('Delete', 'حذف')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
