import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MeResponse, UsageSummary } from '../../shared/api';
import {
  CHECK_KEYS,
  CHECKS,
  MAX_NOTES,
  missingItems,
  SbarError,
  SECTION_KEYS,
  SECTIONS,
  STATUSES,
  validateNotes,
  type CheckStatus,
  type ChecklistRow,
  type SbarLanguage,
  type SbarReport,
} from '../../shared/sbar';
import { sampleNotes, sampleReport } from '../../shared/sbarExamples';
import { format, tr } from '../../shared/sbarI18n';
import { api } from '../api/client';
import { copyText } from '../lib/clipboard';
import type { Settings } from '../lib/settings';
import { downloadFile, printDocument, reportText } from '../lib/sbarExport';
import { useDisplay, Heading, Sheet } from './Display';
import {
  FileText,
  ClipboardList,
  Mic,
  BookOpen,
  Plus,
  Copy,
  Download,
  ChevronDown,
  ListChecks,
  TriangleAlert,
  ChevronRight,
  Printer,
  Trash2,
} from 'lucide-react';
import { DictatePanel, type HandoffOptions } from './DictatePanel';

interface Props {
  me: MeResponse;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  vocabularyCount: number;
  onUsage: (usage: UsageSummary) => void;
  active: boolean;
}

interface ShownReport {
  data: SbarReport;
  /** The notes revision and language (and language switch count) the report was generated from. */
  revision: number;
  language: SbarLanguage;
  languageSwitches: number;
  demo: boolean;
}

const STATUS_GLYPH: Record<CheckStatus, string> = { documented: '✓', partial: '◐', missing: '○', unclear: '?' };

function Notice({ kind, children }: { kind: 'info' | 'success' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div className={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

function StatusBadge({ status, language }: { status: CheckStatus; language: SbarLanguage }) {
  return (
    <span className={`status-badge status-${status}`}>
      <span aria-hidden="true">{STATUS_GLYPH[status]}</span> {tr(STATUSES[status], language)}
    </span>
  );
}

function ChecklistRows({
  rows,
  language,
  showEvidence,
}: {
  rows: ChecklistRow[];
  language: SbarLanguage;
  showEvidence: boolean;
}) {
  return (
    <ul className="check-list">
      {rows.map((row) => (
        <li key={row.category} className="check-row">
          <div className="check-head">
            <span>{tr(CHECKS[row.category], language)}</span>
            <StatusBadge status={row.status} language={language} />
          </div>
          {showEvidence && row.evidence && <q className="evidence">{row.evidence}</q>}
        </li>
      ))}
    </ul>
  );
}

const MicGlyph = () => (
  <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
    <path
      fill="currentColor"
      d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"
    />
  </svg>
);

/**
 * VoiceSBAR's main screen: dictate (VoiceScribe), structure with one Gemini call, review the S/B/A/R
 * report against its source quotes. Any change to the notes or the language hides the report.
 */
export function HandoffPanel({ me, settings, updateSettings, vocabularyCount, onUsage, active }: Props) {
  const { ui, language, switches: languageSwitches } = useDisplay();
  const [modal, open] = useState<'check' | 'gaps' | 'export' | 'replace' | null>(null);
  const [pane, select] = useState('notes');
  const [working, work] = useState(false);
  const [caseId, newCase] = useState(0);
  const showReport = () => {
    select('report');
    if (window.innerWidth <= 900) document.documentElement.scrollTo?.(0, 0);
  };
  const t = useCallback((text: string) => tr(text, language), [language]);
  const [notes, setNotes] = useState({ text: '', revision: 0 });
  const nextRevision = useRef(0);
  const [source, setSource] = useState({ dictated: false, typed: false });
  const [consent, setConsent] = useState(false);
  const [report, setReport] = useState<ShownReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [model, setModel] = useState<string | null>(null);

  /** Every change, typed or dictated, gets a new revision; a report only shows for its own revision. */
  const changeNotes = useCallback((value: string | ((prev: string) => string)) => {
    const revision = ++nextRevision.current;
    setNotes((prev) => ({ text: typeof value === 'function' ? value(prev.text) : value, revision }));
    setCopyState('idle');
  }, []);

  const reset = () => {
    setModel(null);
    newCase((v) => v + 1);
    open(null);
    select('notes');
    setShowEvidence(false);
    changeNotes('');
    setReport(null);
    setError(null);
    setConsent(false);
    setSource({ dictated: false, typed: false });
  };

  const loadExample = () => {
    reset();
    changeNotes(sampleNotes(language));
    setSource({ dictated: false, typed: true });
  };

  const previewExample = () => {
    loadExample();
    showReport();
    setReport({
      data: sampleReport(language),
      revision: nextRevision.current,
      language,
      languageSwitches,
      demo: true,
    });
  };

  const generate = async () => {
    // Clear prior results before every attempt so failures cannot leave a stale handoff.
    setReport(null);
    setError(null);
    if (!consent) {
      setError(t('أكد أولًا أن الملاحظات تخص حالة وهمية وأنك توافق على إرسالها.'));
      return;
    }
    try {
      validateNotes(notes.text);
    } catch (err) {
      setError(err instanceof SbarError ? t(err.message) : String(err));
      return;
    }
    const revision = notes.revision;
    const switches = languageSwitches;
    setBusy(true);
    try {
      const res = await api.sbar(notes.text, language, true);
      setModel(res.model);
      if (revision === nextRevision.current) showReport();
      setReport({ data: res.report, revision, language: res.language, languageSwitches: switches, demo: false });
    } catch (err) {
      // Server messages are already in the selected language and never contain notes or keys.
      setError(err instanceof Error ? err.message : t('خدمة Gemini غير متاحة مؤقتًا. حاول لاحقًا.'));
    } finally {
      setBusy(false);
    }
  };

  const notesChanged = report !== null && report.revision !== notes.revision;
  const languageChanged =
    report !== null &&
    !notesChanged &&
    (report.language !== language || report.languageSwitches !== languageSwitches);
  const shown = report && !notesChanged && !languageChanged ? report : null;
  const text = useMemo(() => (shown ? reportText(shown.data, shown.demo, shown.language) : ''), [shown]);

  const doCopy = async () => {
    const method = await copyText(text);
    setCopyState(method === 'failed' ? 'failed' : 'copied');
  };

  const sourceLabel =
    source.dictated && source.typed ? 'مُملى ثم عُدّل' : source.dictated ? 'مُملى' : source.typed ? 'مكتوب' : null;
  const frozen = busy || working;
  const handoff: HandoffOptions = {
    hideHotkey: !!shown && pane === 'report',
    consent,
    disabled: busy,
    onWorking: work,
    controls: (
      <div className="panel permit">
        <label className="consent" data-hotkey-pass>
          <input
            type="checkbox"
            checked={consent}
            disabled={frozen}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>{t('أؤكد أن الحالة وهمية وأوافق على إرسال الصوت إلى ElevenLabs والملاحظات إلى Gemini.')}</span>
        </label>
      </div>
    ),
    actions: (
      <>
        {error && <Notice kind="error">{error}</Notice>}
        {!shown && (
          <button className="solid block" disabled={frozen || !notes.text.trim()} onClick={() => void generate()}>
            <FileText size={18} />
            {busy ? t('جارٍ تنظيم الملاحظات وفحص مصادرها…') : t('إنشاء تقرير SBAR  ←')}
          </button>
        )}
      </>
    ),
    sectionLabel: t('01 · إملاء الملاحظات'),
    editorId: 'handoff-notes',
    label: t('ملاحظات الحالة الوهمية'),
    placeholder: t(
      'مثال: حالة وهمية، العمر 65 سنة، سبب الدخول...\nالساعة... الضغط... النبض... الحساسية...\nالخطة الموثقة للوردية التالية...',
    ),
    maxLength: MAX_NOTES,
    meta: (
      <>
        <span>
          <bdi dir="ltr">{[...notes.text].length} / 6,000</bdi> {ui('characters', 'حرف')}
        </span>
        {!notes.text ? (
          <button disabled={frozen} onClick={loadExample}>
            <BookOpen size={16} />
            {t('إدراج حالة وهمية')}
          </button>
        ) : (
          <button disabled={frozen} onClick={reset}>
            <Trash2 size={16} />
            {t('مسح الحالة والتقرير')}
          </button>
        )}
      </>
    ),
    chip: notes.text && sourceLabel && (
      <span className={`source-chip ${source.dictated ? 'dictated' : 'typed'}`}>
        {source.dictated && <MicGlyph />}
        {t(sourceLabel)}
      </span>
    ),
    // Audio goes to ElevenLabs, so the fictional-case consent comes before the first recording.
    recordBlocked: () => (consent ? null : t('أكد أولًا أن الحالة وهمية وأنك توافق على الإرسال، ثم ابدأ التسجيل.')),
    onSource: (kind) => setSource((prev) => ({ ...prev, [kind]: true })),
  };

  const missing = shown ? missingItems(shown.data) : [];
  const dir = language === 'ar' ? 'rtl' : 'ltr';
  const check = ui('Review checklist', 'قائمة المراجعة');
  const reportHeading = ui('SBAR report', 'تقرير SBAR');
  const title = ui('Nursing handoff', 'التسليم التمريضي');
  const displayPane = shown ? pane : 'notes';
  const preview = () => {
    if (notes.text && notes.text !== sampleNotes(language)) open('replace');
    else previewExample();
  };
  const previewMessage = t('معاينة تعليمية ثابتة للحالة المرفقة — لم يتم استدعاء Gemini.');
  const verified = t('تم تنظيم الملاحظات باستخدام Gemini. راجع المحتوى مقابل المصدر.');
  return (
    <section className="handoff" dir={dir} lang={language} aria-label={t('تسليم')}>
      <Heading title={title} usage={me.usage}>
        {shown ? (
          <button className="solid" disabled={frozen} onClick={reset}>
            <Plus size={18} />
            {ui('New handoff', 'تسليم جديد')}
          </button>
        ) : (
          <button className="solid" disabled={frozen} onClick={preview}>
            <BookOpen size={18} />
            {t('معاينة مثال جاهز')}
          </button>
        )}
      </Heading>
      <div className="mobile-tabs">
        {['notes', 'report'].map((k, i) => (
          <button
            key={k}
            className={displayPane === k ? 'active' : ''}
            disabled={i === 1 && (!shown || working)}
            aria-pressed={displayPane === k}
            onClick={() => select(k)}
          >
            {i ? <FileText size={17} /> : <Mic size={17} />}
            {i ? reportHeading : ui('Case notes', 'ملاحظات الحالة')}
            {!!i && !!missing.length && <b>{missing.length}</b>}
          </button>
        ))}
      </div>
      {notesChanged && (
        <Notice kind="warn">{t('تغيّرت الملاحظات. أعد إنشاء التقرير لعرض نسخة تطابق النص الحالي.')}</Notice>
      )}
      {languageChanged && (
        <Notice kind="warn">
          {t('تغيّرت اللغة. أعد إنشاء التقرير باللغة المختارة، أو افتح معاينة المثال الجاهز.')}
        </Notice>
      )}
      <div className={'grid pane-' + displayPane}>
        <DictatePanel
          key={caseId}
          me={me}
          settings={settings}
          updateSettings={updateSettings}
          text={notes.text}
          setText={changeNotes}
          vocabularyCount={vocabularyCount}
          onUsage={onUsage}
          onTranscribed={() => undefined}
          active={active}
          handoff={handoff}
        />
        <section className="panel report">
          <div className="row reporthead">
            <h2>
              <FileText size={22} />
              {reportHeading}
              {shown && <span className="badge">{shown.demo ? ui('Example', 'مثال') : ui('Draft', 'مسودة')}</span>}
            </h2>
            {shown && (
              <label className="switch">
                <input
                  type="checkbox"
                  checked={showEvidence}
                  onChange={(e) => setShowEvidence(e.target.checked)}
                />
                {t('عرض العبارات الأصلية')}
              </label>
            )}
          </div>
          {shown ? (
            <>
              <p className="report-disclaimer" role="status">
                {shown.demo ? previewMessage : verified}
              </p>
              {missing.length ? (
                <button className="warning" onClick={() => open('gaps')}>
                  <TriangleAlert className="ic" size={19} />
                  <strong>
                    {ui(
                      missing.length === 1 ? '1 item to review' : missing.length + ' items to review',
                      'للمراجعة (' + missing.length + ')',
                    )}
                  </strong>
                  <span>{missing.map((row) => t(CHECKS[row.category])).join(ui(', ', '، '))}</span>
                  <ChevronRight className="ic forward" size={16} />
                </button>
              ) : (
                <Notice kind="info">
                  {t('لم يرصد الفحص الآلي نقصًا في قائمته المحدودة؛ هذا لا يؤكد اكتمال التسليم.')}
                </Notice>
              )}
              <div className="sections">
                {SECTION_KEYS.map((k) => {
                  const [letter, name, hint] = SECTIONS[k];
                  return (
                    <article key={k}>
                      <b aria-hidden className={'letter ' + k}>
                        {letter}
                      </b>
                      <div>
                        <h3 title={t(hint)}>{t(name)}</h3>
                        {shown.data[k].length ? (
                          shown.data[k].map((line, i) => (
                            <div className="source" key={i}>
                              <p>{line.text}</p>
                              {showEvidence && <blockquote dir="auto">{line.evidence}</blockquote>}
                            </div>
                          ))
                        ) : (
                          <p>{t('غير مذكور في الملاحظات.')}</p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="row reportfoot">
                <button className="text" onClick={() => open('check')}>
                  <ListChecks size={18} />
                  {check}
                </button>
                <div className="inline">
                  <button className="outline" onClick={() => open('export')}>
                    <Download size={16} />
                    {ui('Export', 'تصدير')}
                    <ChevronDown size={14} />
                  </button>
                  <button className="solid" onClick={() => void doCopy()}>
                    <Copy size={16} />
                    {copyState === 'copied' ? t('تم النسخ') : t('نسخ التقرير')}
                  </button>
                </div>
              </div>
              {copyState === 'failed' && (
                <>
                  <Notice kind="warn">
                    {t('منع المتصفح النسخ التلقائي. حدّد نص التقرير أدناه وانسخه يدويًا.')}
                  </Notice>
                  <pre>{text}</pre>
                </>
              )}
              {(modal === 'gaps' || modal === 'check') && (
                <Sheet title={check} close={() => open(null)}>
                  <div className="seg">
                    <button aria-pressed={modal === 'gaps'} onClick={() => open('gaps')}>
                      {ui('Needs review', 'للمراجعة')} ({missing.length})
                    </button>
                    <button aria-pressed={modal === 'check'} onClick={() => open('check')}>
                      {ui('All items', 'كل البنود')} ({CHECK_KEYS.length})
                    </button>
                  </div>
                  <p>{t('وجود عبارة في المصدر لا يضمن صحة تفسير النموذج لها؛ راجع المعنى والأرقام بنفسك.')}</p>
                  <h3>{modal === 'gaps' ? t('معلومات ناقصة أو تحتاج توضيحًا') : check}</h3>
                  <ChecklistRows
                    rows={
                      modal === 'gaps'
                        ? missing
                        : CHECK_KEYS.map((k) => shown.data.checklist.find((row) => row.category === k)!)
                    }
                    language={language}
                    showEvidence
                  />
                </Sheet>
              )}
              {modal === 'export' && (
                <Sheet title={ui('Export', 'تصدير')} close={() => open(null)}>
                  <button
                    className="setting"
                    onClick={() => downloadFile('sbar-handoff.txt', text, 'text/plain;charset=utf-8')}
                  >
                    <Download size={18} />
                    {t('تنزيل التقرير كنص')}
                  </button>
                  <button
                    className="setting"
                    onClick={() =>
                      downloadFile(
                        'sbar-handoff.html',
                        printDocument(shown.data, shown.demo, shown.language),
                        'text/html;charset=utf-8',
                      )
                    }
                  >
                    <Printer size={18} />
                    {t('تنزيل نسخة للطباعة / PDF')}
                  </button>
                  <details>
                    <summary>{t('نص التقرير')}</summary>
                    <pre>{text}</pre>
                  </details>
                </Sheet>
              )}
            </>
          ) : (
            <div className="empty">
              <div className="paper">
                <ClipboardList size={46} />
              </div>
              <h2>{t('تسليم واضح يبدأ بملاحظاتك')}</h2>
              <p>{t('سيظهر تقريرك هنا بعد الإنشاء.')}</p>
              <div className="key">
                {SECTION_KEYS.map((k) => (
                  <div key={k}>
                    <b className={'letter ' + k}>{SECTIONS[k][0]}</b>
                    {t(SECTIONS[k][1])}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
      {modal === 'replace' && (
        <Sheet
          title={ui('Replace notes with the example?', 'استبدال الملاحظات بالمثال؟')}
          close={() => open(null)}
        >
          <button className="solid block" onClick={previewExample}>
            {ui('Replace notes', 'استبدال الملاحظات')}
          </button>
        </Sheet>
      )}
      <details className="privacy">
        <summary>{t('إعدادات الاتصال والخصوصية')}</summary>
        <p>
          {t(
            'للتعلّم بالحالات الوهمية فقط. لا تُدخل أسماء أو بيانات مرضى حقيقيين. التقرير مسودة للمراجعة وليس قرارًا سريريًا.',
          )}
        </p>
        <p>
          {t(
            'عند التسجيل يُرسل الصوت إلى ElevenLabs لتفريغه، وعند إنشاء التقرير تُرسل الملاحظات إلى Google Gemini. لا يحفظ هذا الموقع الصوت أو الملاحظات أو التقارير على الخادم. قد يعالج كل مزوّد المحتوى وفق شروطه.',
          )}
        </p>
        <p>{t('لا تحفظ ملاحظات التسليم في السجل.')}</p>
        {model && (
          <p>
            {format(t('النموذج: {model} · تتغير الحصة المجانية حسب حساب Google؛ لا يفعّل التطبيق فوترة مدفوعة.'), {
              model,
            })}
          </p>
        )}
      </details>
    </section>
  );
}
