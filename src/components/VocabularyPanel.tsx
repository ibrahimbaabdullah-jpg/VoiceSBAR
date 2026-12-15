import { useDisplay } from './Display';
import { useEffect, useMemo, useState } from 'react';
import type { Features } from '../../shared/api';
import { checkKeytermList, KEYTERM_MAX_COUNT, KEYTERM_MAX_WORDS } from '../../shared/rules';
import { api } from '../api/client';

interface Props {
  features: Features;
  onSaved: (terms: string[]) => void;
}

export function VocabularyPanel({ features, onSaved }: Props) {
  const { ui } = useDisplay();

  const [saved, setSaved] = useState<string[] | null>(null);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    api
      .getVocabulary()
      .then((v) => {
        setSaved(v.terms);
        setDraft(v.terms.join('\n'));
      })
      .catch((err: Error) => setLoadError(err.message));
  }, []);

  const check = useMemo(() => checkKeytermList(draft.split('\n')), [draft]);
  const dirty = saved !== null && check.terms.join('\n') !== saved.join('\n');
  const { audioPerHourUsd, keytermsPerHourUsd } = features.pricing;
  const surchargePct = audioPerHourUsd > 0 ? Math.round((keytermsPerHourUsd / audioPerHourUsd) * 100) : 0;

  const save = async () => {
    if (check.errors.length) return;
    setSaving(true);
    setStatus(null);
    try {
      const res = await api.saveVocabulary(check.terms);
      setSaved(res.terms);
      setDraft(res.terms.join('\n'));
      onSaved(res.terms);
      setStatus({
        kind: 'success',
        message: ui(
          `Saved ${res.terms.length} term${res.terms.length === 1 ? '' : 's'}.`,
          `تم الحفظ. عدد المصطلحات ${res.terms.length}`,
        ),
      });
    } catch (err) {
      setStatus({
        kind: 'error',
        message: err instanceof Error ? err.message : ui('Could not save.', 'تعذّر الحفظ.'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card" aria-label={ui('Vocabulary', 'المفردات')}>
      <h2>{ui('My vocabulary', 'مفرداتي')}</h2>
      <p>
        {ui(
          'Add words that speech recognition might get wrong: drug names, diseases, gene names, people, places, course codes, or technical terms in English or Arabic. They are sent to ElevenLabs as',
          'أضف مصطلحات يصعب التعرّف عليها مثل أسماء الأدوية والأمراض والجينات والمصطلحات التقنية بالعربية أو الإنجليزية. تُرسل إلى ElevenLabs على شكل',
        )}{' '}
        <em>{ui('keyterms', 'كلمات مفتاحية')}</em>{' '}
        {ui(
          'to improve recognition. One term per line, at most',
          'لتحسين الدقة. ضع مصطلحًا واحدًا في كل سطر بحد أقصى',
        )}{' '}
        {KEYTERM_MAX_WORDS} {ui('words each.', 'كلمات للمصطلح الواحد.')}
      </p>
      <div className="notice warn">
        <strong>{ui('Extra cost:', 'تكلفة إضافية')}</strong>{' '}
        {ui(
          'when your vocabulary is used, ElevenLabs charges an additional keyterm fee',
          'تفرض ElevenLabs رسومًا إضافية عند استخدام مفرداتك',
        )}
        {keytermsPerHourUsd > 0 && audioPerHourUsd > 0
          ? ui(
              ` (about $${keytermsPerHourUsd.toFixed(2)} per audio hour on top of $${audioPerHourUsd.toFixed(2)}, roughly +${surchargePct}%)`,
              ` (${keytermsPerHourUsd.toFixed(2)} دولار إضافي لكل ساعة صوتية فوق ${audioPerHourUsd.toFixed(2)} دولار، بزيادة تقارب ${surchargePct}٪)`,
            )
          : ''}
        {ui(
          ". It counts against the site's budget, not your minutes. You can switch vocabulary off at any time on the Dictate page or in Settings.",
          '. تُخصم من ميزانية الموقع ولا تؤثر على رصيد دقائقك. يمكنك إيقاف الميزة من خيارات التسجيل أو الإعدادات.',
        )}
        {!features.keytermsAvailable &&
          ui(' Vocabulary is currently disabled by the site admin.', ' عطّل المشرف ميزة المفردات حاليًا.')}
      </div>
      {loadError ? (
        <p className="notice error">{loadError}</p>
      ) : saved === null ? (
        <p className="muted">{ui('Loading…', 'جارٍ التحميل…')}</p>
      ) : (
        <>
          <label className="field">
            <span>
              {ui('Terms (', 'المصطلحات (')}
              {check.terms.length}/{KEYTERM_MAX_COUNT})
            </span>
            <textarea
              className="vocab-input"
              dir="auto"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setStatus(null);
              }}
              placeholder={'amlodipine\nHbA1c\nKaplan-Meier\nاحتشاء عضلة القلب'}
              rows={10}
              spellCheck={false}
            />
          </label>
          {check.errors.length > 0 && (
            <ul className="notice error error-list" role="alert">
              {check.errors.map((e) => (
                <li key={e.term}>
                  <bdi>{e.term}</bdi>: {e.error}
                </li>
              ))}
            </ul>
          )}
          {status && <p className={`notice ${status.kind}`}>{status.message}</p>}
          <div className="toolbar">
            <button
              className="btn primary"
              onClick={() => void save()}
              disabled={!dirty || saving || check.errors.length > 0}
            >
              {saving ? ui('Saving…', 'جارٍ الحفظ…') : ui('Save vocabulary', 'حفظ المفردات')}
            </button>
            {dirty && (
              <button className="btn ghost" onClick={() => setDraft(saved.join('\n'))}>
                {ui('Discard changes', 'تجاهل التغييرات')}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
