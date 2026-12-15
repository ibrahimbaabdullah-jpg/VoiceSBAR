import { ConsentSheet, type ConsentAction } from './ConsentSheet';
import {
  AudioLines,
  Mic,
  LockKeyhole,
  Square,
  SlidersHorizontal,
  NotebookPen,
  Trash2,
  Maximize2,
  Minimize2,
  X,
  ChevronDown,
} from 'lucide-react';
import { useDisplay, Heading, Sheet } from './Display';
import { Wave } from './Brand';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { EnhancementResult, MeResponse, UsageSummary } from '../../shared/api';

import { trRecorder } from '../../shared/sbarI18n';
import { api, ApiError } from '../api/client';
import { recordingSupported, SILENCE_THRESHOLD, type Recording } from '../audio/recorder';
import { useHotkey } from '../hooks/useHotkey';
import { useRecorder } from '../hooks/useRecorder';
import { copyText } from '../lib/clipboard';
import { formatClock, keyLabel, languageName } from '../lib/format';
import type { HistoryEntry } from '../lib/history';
import type { Settings } from '../lib/settings';
import { insertText, wordCount } from '../lib/text';
import { UsageMeter } from './UsageMeter';

interface Notice {
  kind: 'info' | 'success' | 'warn' | 'error';
  message: ReactNode;
  actions?: { label: string; onClick: () => void }[];
}

interface ResultInfo {
  languageCode: string | null;
  durationSeconds: number;
  keytermsUsed: number;
  enhancement: EnhancementResult;
}

/** Turns the panel into the capture stage of the Handoff tab (the SBAR notes field). */
export interface HandoffOptions {
  sectionLabel: string;
  editorId: string;
  label: string;
  placeholder: string;
  maxLength: number;
  /** Shown in place of the word and character counts. */
  meta: ReactNode;
  actions: (requestReport: () => void) => ReactNode;
  generate: (consent: boolean) => Promise<void>;
  hideHotkey: boolean;
  onWorking: (working: boolean) => void;
  disabled: boolean;
  /** Shown beside the editor label, e.g. the Dictated/Typed chip. */
  chip?: ReactNode;
  onSource: (source: 'dictated' | 'typed') => void;
}

interface Props {
  me: MeResponse;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  text: string;
  setText: (value: string | ((prev: string) => string)) => void;
  vocabularyCount: number;
  onUsage: (usage: UsageSummary) => void;
  onTranscribed: (entry: Omit<HistoryEntry, 'id' | 'createdAt'>) => void;
  active: boolean;
  handoff?: HandoffOptions;
}

/** Filter accidental short holds. A stationary mic tap explicitly locks instead. */
const MIN_HOLD_SECONDS = 0.4;
const MIC_TAP_MS = 300;

export function DictatePanel({
  me,
  settings,
  updateSettings,
  text,
  setText,
  vocabularyCount,
  onUsage,
  onTranscribed,
  active,
  handoff,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [result, setResult] = useState<ResultInfo | null>(null);
  const [undoText, setUndoText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const caretRef = useRef<number | null>(null);
  const supported = recordingSupported();
  const { features } = me;
  const { language, ui } = useDisplay();
  // HandoffPanel mounts a fresh recorder for each new case. No consent is persisted.
  const [consent, setConsent] = useState(false);
  const [pending, request] = useState<ConsentAction | null>(null);
  const [options, configure] = useState(false);
  const [expanded, expand] = useState(false);
  const [clip, setClip] = useState('');
  const player = useRef<HTMLAudioElement>(null);
  const [locked, lock] = useState(false);
  const pointer = useRef<{ id: number; x: number; y: number; time: number; moved: boolean } | null>(null);
  const isLocked = useRef(false);
  const setLock = (value: boolean) => {
    isLocked.current = value;
    lock(value);
  };
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip);
    },
    [clip],
  );

  const L = useCallback(
    (english: string, values?: Record<string, string | number>) => trRecorder(english, language, values),
    [language],
  );
  const useKeyterms = settings.useVocabulary && features.keytermsAvailable && vocabularyCount > 0;
  const wantEnhance = settings.enhance && features.enhancementAvailable;

  /** Puts new text into the editor (at the caret, at the end, or replacing) and returns the result. */
  const applyText = useCallback(
    (incoming: string): string => {
      // Read the live editor value: this runs after an await, when `text` may be stale.
      const current = editorRef.current?.value ?? '';
      setUndoText(current);
      let next: string;
      if (settings.insertMode === 'replace' || !current.trim()) {
        next = incoming;
        caretRef.current = incoming.length;
      } else {
        const res = insertText(current, incoming, caretRef.current);
        next = res.text;
        caretRef.current = res.caret;
      }
      setText(next);
      return next;
    },
    [setText, settings.insertMode],
  );

  const discardAction = useCallback(
    () => ({
      label: L('Discard'),
      onClick: () => {
        setNotice(null);
        setClip('');
      },
    }),
    [L],
  );
  // Retry buttons call the latest `send` through a ref (it cannot reference itself directly).
  const sendRef = useRef<(recording: Recording) => Promise<void>>(async () => undefined);
  const retryActions = useCallback(
    (recording: Recording) => [
      { label: L('Retry'), onClick: () => void sendRef.current(recording) },
      discardAction(),
    ],
    [discardAction, L],
  );

  const send = useCallback(
    async (recording: Recording) => {
      if (!active || !consent) return;
      if (navigator.onLine === false) {
        setNotice({
          kind: 'error',
          message: L("You're offline. Your recording is kept — press Retry when you're back online."),
          actions: retryActions(recording),
        });
        return;
      }
      setBusy(true);
      setNotice(null);
      try {
        const res = await api.transcribe(recording.blob, {
          durationSeconds: recording.durationSeconds,
          language: settings.language,
          enhance: wantEnhance,
          keyterms: useKeyterms,
          removeFillers: settings.removeFillers,
        });
        onUsage(res.usage);
        setResult({
          languageCode: res.languageCode,
          durationSeconds: res.durationSeconds,
          keytermsUsed: res.keytermsUsed,
          enhancement: res.enhancement,
        });
        if (!res.text) {
          setNotice({ kind: 'info', message: L('No speech was recognized in that recording.') });
          return;
        }
        applyText(res.text);
        handoff?.onSource('dictated');
        onTranscribed({
          text: res.text,
          rawText: res.rawText,
          languageCode: res.languageCode,
          durationSeconds: res.durationSeconds,
          enhanced: res.enhancement.status === 'applied',
        });

        const enhanceNote =
          wantEnhance && res.enhancement.message && res.enhancement.status !== 'applied'
            ? ` ${res.enhancement.message}`
            : '';
        // Handoff notes are not copied: the finished report is what gets handed over.
        if (settings.autoCopy && !handoff) {
          // Copy just the new dictation, ready to paste into another app.
          const method = await copyText(res.text);
          setNotice(
            method === 'failed'
              ? {
                  kind: 'info',
                  message:
                    (language === 'ar'
                      ? 'تم التفريغ. اضغط «نسخ النص» لنسخه.'
                      : 'Done. Press “Copy text” to copy it.') + enhanceNote,
                }
              : {
                  kind: 'success',
                  message:
                    (language === 'ar'
                      ? 'نُسخ النص الجديد إلى الحافظة.'
                      : 'Done — the new text is on your clipboard. Paste it anywhere with Ctrl+V (⌘V on Mac).') +
                    enhanceNote,
                },
          );
        } else {
          setNotice({ kind: enhanceNote ? 'warn' : 'success', message: `${L('Done.')}${enhanceNote}` });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : L('Transcription failed.');
        const keep = !(
          err instanceof ApiError && ['audio_invalid', 'audio_too_short', 'audio_unsupported'].includes(err.code)
        );
        setNotice({
          kind: 'error',
          message: keep
            ? L("{message} Your recording is kept, so you don't need to speak again.", { message })
            : message,
          actions: keep ? retryActions(recording) : undefined,
        });
      } finally {
        setBusy(false);
      }
    },
    [
      active,
      consent,
      language,
      settings.language,
      settings.removeFillers,
      settings.autoCopy,
      wantEnhance,
      useKeyterms,
      applyText,
      onUsage,
      onTranscribed,
      retryActions,
      handoff,
      L,
    ],
  );

  useLayoutEffect(() => {
    sendRef.current = send;
  });

  const onFinished = useCallback(
    (recording: Recording, reason: 'stopped' | 'limit') => {
      pointer.current = null;
      if (!active || !consent) return;
      if (recording.blob.size) setClip(URL.createObjectURL(recording.blob));
      if (
        !isLocked.current &&
        settings.mode === 'hold' &&
        reason === 'stopped' &&
        recording.durationSeconds < MIN_HOLD_SECONDS
      ) {
        setNotice({
          kind: 'info',
          message: settings.hotkey
            ? L('Keep holding the button (or {key}) while you speak, then let go.', {
                key: keyLabel(settings.hotkey),
              })
            : L('Keep holding the button while you speak, then let go.'),
        });
        return;
      }
      if (settings.skipSilence && recording.peakLevel < SILENCE_THRESHOLD) {
        setNotice({
          kind: 'warn',
          message: L(
            "We didn't hear anything, so nothing was sent and no credits were used. Check that the right microphone is selected in Settings.",
          ),
          actions: [{ label: L('Send anyway'), onClick: () => void send(recording) }, discardAction()],
        });
        return;
      }
      if (reason === 'limit') {
        setNotice({
          kind: 'info',
          message: L('You reached the maximum recording length, so the recording was sent automatically.'),
        });
      }
      void send(recording);
    },
    [active, consent, settings.mode, settings.hotkey, settings.skipSilence, send, discardAction, L],
  );

  const recorder = useRecorder({
    deviceId: settings.deviceId,
    keepMicOpen: settings.keepMicOpen,
    maxSeconds: features.maxRecordingSeconds,
    onFinished,
    onError: (err) => setNotice({ kind: 'error', message: L(err.message) }),
  });

  const recording = recorder.state === 'recording' || recorder.state === 'starting';
  const canRecord = supported && !busy && active && !handoff?.disabled && recorder.state !== 'stopping';
  const working = busy || recorder.state !== 'idle';
  const onWorking = handoff?.onWorking;
  useLayoutEffect(() => onWorking?.(working), [working, onWorking]);
  if (!active && pending) request(null);
  if (!active && !handoff && consent) setConsent(false);
  const cancel = recorder.cancel;
  useEffect(() => {
    if (active && consent) return;
    pointer.current = null;
    if (recorder.state !== 'stopping') cancel();
  }, [active, consent, recorder.state, cancel]);
  // Retry handlers also hold the audio blob. Drop them whenever playback is cleared.
  if (!active || !consent) {
    if (clip) setClip('');
    if (notice?.actions) setNotice(null);
  }
  const beginRecording = (fixed: boolean) => {
    if (!canRecord || recording) return false;
    if (player.current && !player.current.paused) player.current.pause();
    setLock(fixed);
    setNotice(null);
    void recorder.start();
    return true;
  };
  const start = (fixed: boolean) => {
    if (!canRecord || recording) return false;
    if (!consent) {
      request(fixed ? 'lock' : 'hold');
      return false;
    }
    return beginRecording(fixed);
  };
  const stop = () => {
    pointer.current = null;
    if (recorder.state === 'starting') recorder.cancel();
    else recorder.stop();
  };
  const toggle = () => {
    if (!recording) start(true);
    else if (isLocked.current) stop();
    else {
      pointer.current = null;
      setLock(true);
    }
  };
  const press = () => {
    if (handoff?.hideHotkey && window.matchMedia?.('(max-width: 900px)').matches) return;
    if (settings.mode === 'toggle' || (recording && locked)) toggle();
    else start(false);
  };
  useHotkey({
    code: settings.hotkey,
    enabled: active && supported && !expanded,
    onPress: press,
    onRelease: () => {
      if (settings.mode === 'hold' && !isLocked.current && !pointer.current) stop();
    },
  });
  const abort = () => {
    pointer.current = null;
    recorder.cancel();
    setNotice({ kind: 'info', message: L('Recording discarded. Nothing was sent.') });
  };
  // Escape discards the current recording.
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        pointer.current = null;
        recorder.cancel();
        setNotice({ kind: 'info', message: L('Recording discarded. Nothing was sent.') });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [recording, recorder, L]);

  const doCopy = async () => {
    if (!text) return;
    const method = await copyText(text);
    if (method === 'failed') {
      editorRef.current?.focus();
      editorRef.current?.select();
      setNotice({
        kind: 'warn',
        message:
          language === 'ar'
            ? 'منع المتصفح النسخ التلقائي. انسخ النص المحدد يدويًا.'
            : 'Your browser blocked automatic copying. The text is selected — press Ctrl+C (⌘C on Mac) to copy it.',
      });
    } else {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const doEnhance = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const res = await api.enhance(text);
      onUsage(res.usage);
      if (res.enhancement.status === 'applied') {
        setUndoText(text);
        setText(res.text);
        setNotice({ kind: 'success', message: L('Punctuation and formatting improved. Use Undo to go back.') });
      } else if (res.enhancement.status === 'unchanged') {
        setNotice({ kind: 'info', message: L('The text already looks good — nothing was changed.') });
      } else {
        setNotice({ kind: 'warn', message: res.enhancement.message ?? L('AI clean-up was not applied.') });
      }
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : L('AI clean-up failed.') });
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    if (!active || !pending || working || handoff?.disabled) return;
    setConsent(true);
    request(null);
    // A hold ends when the original pointer/key is released. Never turn it into
    // an unattended recording while the user is interacting with the dialog.
    switch (pending) {
      case 'hold':
        setNotice({
          kind: 'info',
          message: ui(
            'Ready. Hold the mic to speak or tap to lock.',
            'جاهز. اضغط مطولًا على الميكروفون للتحدث أو انقر للتثبيت.',
          ),
        });
        break;
      case 'lock':
        beginRecording(true);
        break;
      case 'report':
        void handoff?.generate(true);
        break;
      case 'enhance':
        void doEnhance();
        break;
    }
  };

  const download = () => {
    // A byte-order mark makes Arabic display correctly in Windows Notepad.
    const blob = new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dictation-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const holdHint = L(settings.mode === 'hold' ? 'Hold to talk' : recording ? 'Tap to stop' : 'Tap to start');
  const keyHint =
    settings.hotkey &&
    L(settings.mode === 'hold' ? 'or hold {key} on your keyboard' : 'or press {key} to start and stop', {
      key: keyLabel(settings.hotkey),
    });
  const statusText =
    recorder.state === 'starting'
      ? L('Starting microphone…')
      : recorder.state === 'recording'
        ? L('Listening… {elapsed} / {max}', {
            elapsed: formatClock(recorder.elapsed),
            max: formatClock(features.maxRecordingSeconds),
          })
        : recorder.state === 'stopping' || busy
          ? L('Transcribing…')
          : L('Ready');
  const recordLabel = L(
    recording
      ? !locked
        ? 'Recording — release to stop'
        : 'Recording — tap to stop'
      : settings.mode === 'hold'
        ? 'Record — hold to talk'
        : 'Record — tap to start',
  );

  return (
    <section
      className={handoff ? 'col' : 'plain-dictate'}
      aria-label={handoff ? handoff.sectionLabel : ui('Dictation', 'الإملاء')}
    >
      {!handoff && <Heading title={ui('Voice dictation', 'الإملاء الصوتي')} usage={me.usage} />}
      <div className={handoff ? 'recorder-stack' : 'single col'}>
        {!supported && (
          <p className="notice error" role="alert">
            {L(
              window.isSecureContext
                ? 'This browser cannot record audio. Please use a recent Chrome, Edge, Firefox or Safari over https.'
                : 'This browser cannot record audio on an insecure (http) page. Please use a recent Chrome, Edge, Firefox or Safari over https.',
            )}
          </p>
        )}

        <div
          className={
            'deck' + (recorder.state === 'recording' ? ' live' : '') + (recording && locked ? ' locked' : '')
          }
          style={{ '--level': recorder.level } as React.CSSProperties}
        >
          <Wave id={handoff ? 'case-wave' : 'dictate-wave'} />
          <div className="row">
            <h2>
              <AudioLines size={21} />
              {ui('Voice input', 'الإملاء الصوتي')}
            </h2>
            {working ? (
              <div className="record-state" role="status">
                <span>
                  {recording && locked && <LockKeyhole size={15} />}
                  {recorder.state === 'recording'
                    ? locked
                      ? ui('Recording locked', 'التسجيل مثبّت')
                      : ui('Recording', 'جارٍ التسجيل')
                    : statusText}
                </span>
                {recording && (
                  <button className="iconbtn" onClick={abort} aria-label={L('Discard')}>
                    <X size={18} />
                  </button>
                )}
              </div>
            ) : (
              <div className="inline">
                <button className="detect" onClick={() => configure(true)}>
                  {settings.language === 'auto'
                    ? ui('Auto · AR + EN', 'تلقائي · عربي وإنجليزي')
                    : L(settings.language === 'ar' ? 'Mostly Arabic' : 'Mostly English')}
                  <ChevronDown size={15} />
                </button>
                <button
                  className="iconbtn"
                  onClick={() => configure(true)}
                  aria-label={ui('Recording options', 'خيارات التسجيل')}
                >
                  <SlidersHorizontal size={18} />
                </button>
              </div>
            )}
          </div>
          <div className="sound">
            <button
              type="button"
              className="mic"
              aria-pressed={recording}
              aria-label={recordLabel}
              disabled={!canRecord && !recording}
              onPointerDown={(e) => {
                if (e.button !== 0 || e.isPrimary === false || settings.mode === 'toggle') return;
                if (recording && locked) {
                  stop();
                  return;
                }
                if (recording || !start(false)) return;
                pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, moved: false };
                e.currentTarget.setPointerCapture?.(e.pointerId);
              }}
              onPointerMove={(e) => {
                const p = pointer.current;
                if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 20) p.moved = true;
              }}
              onPointerUp={(e) => {
                const p = pointer.current;
                if (!p || p.id !== e.pointerId) return;
                pointer.current = null;
                if (!p.moved && e.timeStamp - p.time < MIC_TAP_MS) setLock(true);
                else stop();
              }}
              onPointerCancel={(e) => {
                if (pointer.current?.id === e.pointerId) abort();
              }}
              onLostPointerCapture={(e) => {
                if (pointer.current?.id === e.pointerId) abort();
              }}
              onClick={(e) => {
                if (settings.mode === 'toggle' || e.detail === 0) toggle();
              }}
              onContextMenu={(e) => e.preventDefault()}
            >
              {recording ? <Square size={26} /> : <Mic size={36} />}
            </button>
          </div>
          <div className="talk">
            <div className="hold-instructions">
              {recording ? (
                <>
                  <span dir="ltr" className="duration">
                    {formatClock(recorder.elapsed)}
                    {locked && ` / ${formatClock(features.maxRecordingSeconds)}`}
                  </span>
                  {!locked && <span>{ui('Release to stop', 'أفلت للإيقاف')}</span>}
                </>
              ) : (
                <>
                  <span>{holdHint}</span>
                  {settings.hotkey && <kbd>{keyLabel(settings.hotkey)}</kbd>}
                </>
              )}
            </div>
            <button
              className="tap-hint"
              type="button"
              aria-pressed={locked && recording}
              disabled={!canRecord && !recording}
              onClick={toggle}
            >
              {recording && locked ? (
                <>
                  <Square size={15} />
                  {ui('Tap to stop', 'انقر للإيقاف')}
                </>
              ) : (
                <>
                  <LockKeyhole size={16} />
                  {ui('Tap to lock', 'انقر للتثبيت')}
                </>
              )}
            </button>
          </div>
          {active && <span className="sr">{statusText}</span>}
          <span className="sr">{keyHint}</span>
        </div>
        {options && (
          <Sheet title={ui('Recording options', 'خيارات التسجيل')} close={() => configure(false)}>
            <div className="quick-options">
              <label className="select-inline">
                <span>{L('Language')}</span>
                <select
                  value={settings.language}
                  onChange={(e) => updateSettings({ language: e.target.value as Settings['language'] })}
                >
                  <option value="auto">{L('Auto (Arabic + English)')}</option>
                  <option value="ar">{L('Mostly Arabic')}</option>
                  <option value="en">{L('Mostly English')}</option>
                </select>
              </label>
              <div className="segmented" role="group" aria-label={L('Recording mode')}>
                <button
                  type="button"
                  className={settings.mode === 'hold' ? 'on' : ''}
                  aria-pressed={settings.mode === 'hold'}
                  onClick={() => updateSettings({ mode: 'hold' })}
                  disabled={recording}
                >
                  {L('Hold to talk')}
                </button>
                <button
                  type="button"
                  className={settings.mode === 'toggle' ? 'on' : ''}
                  aria-pressed={settings.mode === 'toggle'}
                  onClick={() => updateSettings({ mode: 'toggle' })}
                  disabled={recording}
                >
                  {L('Tap to toggle')}
                </button>
              </div>
            </div>

            <div className="chips">
              {features.enhancementAvailable && (
                <label className="chip">
                  <input
                    type="checkbox"
                    checked={settings.enhance}
                    onChange={(e) => updateSettings({ enhance: e.target.checked })}
                  />
                  {L('AI clean-up')}
                </label>
              )}
              {features.keytermsAvailable && vocabularyCount > 0 && (
                <label
                  className="chip"
                  title={L('Adds an extra ElevenLabs charge (keyterm prompting). See the Vocabulary page.')}
                >
                  <input
                    type="checkbox"
                    checked={settings.useVocabulary}
                    onChange={(e) => updateSettings({ useVocabulary: e.target.checked })}
                  />
                  {L('My vocabulary ({count}) · extra cost', { count: vocabularyCount })}
                </label>
              )}
            </div>
            <button className="solid block" onClick={() => configure(false)}>
              {ui('Done', 'تم')}
            </button>
          </Sheet>
        )}
        {active && pending && (
          <ConsentSheet
            action={pending}
            handoff={!!handoff}
            enhancementAvailable={features.enhancementAvailable}
            close={() => request(null)}
            confirm={confirm}
          />
        )}
        {!handoff && (
          <p className="info">
            {ui(
              'When you stop, audio goes to ElevenLabs for transcription. Playback is temporary on this device.',
              'عند الإيقاف يُرسل الصوت إلى ElevenLabs للتفريغ. يمكنك الاستماع للمقطع مؤقتًا على هذا الجهاز.',
            )}
          </p>
        )}
        {clip && !recording && (
          <div className="panel clip">
            <div className="row">
              <h3>
                <AudioLines size={18} />
                {ui('Your recording', 'تسجيلك الصوتي')}
              </h3>
              <button
                className="erase-audio"
                disabled={busy}
                onClick={() => {
                  setClip('');
                  if (notice?.actions) setNotice(null);
                }}
              >
                <Trash2 size={16} />
                {ui('Delete recording', 'حذف التسجيل')}
              </button>
            </div>
            <audio ref={player} controls controlsList="nodownload" src={clip} />
            <small>
              {ui(
                'Temporary playback on this device. Deleting this clip does not undo transcription.',
                'استماع مؤقت على الجهاز. حذف المقطع لا يلغي التفريغ.',
              )}
            </small>
          </div>
        )}
        {notice && (
          <div className={`notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
            <div>{notice.message}</div>
            {notice.actions && (
              <div className="notice-actions">
                {notice.actions.map((a) => (
                  <button key={a.label} type="button" className="btn small" onClick={a.onClick}>
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className={'panel editor' + (text ? '' : ' blank') + (expanded ? ' expanded' : '')}>
          <div className="row">
            <span className="editor-title">
              <NotebookPen size={20} />
              <label htmlFor={handoff?.editorId ?? 'editor'} className="editor-label">
                {handoff ? handoff.label : ui('Your text', 'النص المفرّغ')}
              </label>
              {handoff?.chip}
            </span>
            <div className="inline">
              <select
                className="compact-dir"
                aria-label={L('Text direction')}
                value={settings.textDirection}
                onChange={(e) => updateSettings({ textDirection: e.target.value as Settings['textDirection'] })}
              >
                <option value="auto">{L('Auto')}</option>
                <option value="rtl">RTL</option>
                <option value="ltr">LTR</option>
              </select>
              <div className="segmented small" role="group" aria-label={L('Text direction')}>
                {(['auto', 'rtl', 'ltr'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={settings.textDirection === d ? 'on' : ''}
                    aria-pressed={settings.textDirection === d}
                    onClick={() => updateSettings({ textDirection: d })}
                    title={L(
                      d === 'auto'
                        ? 'Each paragraph follows its own language'
                        : d === 'rtl'
                          ? 'Right to left'
                          : 'Left to right',
                    )}
                  >
                    {d === 'auto' ? L('Auto') : d.toUpperCase()}
                  </button>
                ))}
              </div>
              <button
                className="iconbtn"
                disabled={recording}
                aria-label={expanded ? ui('Collapse', 'تصغير') : ui('Expand', 'توسيع')}
                onClick={() => expand(!expanded)}
              >
                {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </button>
            </div>
          </div>
          <textarea
            id={handoff?.editorId ?? 'editor'}
            ref={editorRef}
            maxLength={handoff?.maxLength}
            className="notes-text"
            dir={settings.textDirection}
            value={text}
            placeholder={
              handoff
                ? handoff.placeholder
                : ui(
                    'Your transcription appears here. You can edit it before copying.',
                    'سيظهر النص هنا بعد التفريغ. يمكنك تعديله قبل النسخ.',
                  )
            }
            onChange={(e) => {
              setText(e.target.value);
              handoff?.onSource('typed');
              caretRef.current = e.target.selectionStart;
            }}
            onSelect={(e) => {
              caretRef.current = e.currentTarget.selectionEnd;
            }}
            spellCheck
          />
          <div className="row meta">
            {handoff ? (
              <span>{handoff.meta}</span>
            ) : (
              <span>
                {wordCount(text)} {ui('words', 'كلمات')} · {text.length} {ui('characters', 'حرف')}
              </span>
            )}
            {result && (
              <span>
                {L('Last: {language} · {seconds} s', {
                  language: L(languageName(result.languageCode)),
                  seconds: result.durationSeconds.toFixed(1),
                })}
                {result.keytermsUsed > 0
                  ? ` · ${L('{count} vocabulary terms', { count: result.keytermsUsed })}`
                  : ''}
                {result.enhancement.status === 'applied' ? ` · ${L('AI cleaned')}` : ''}
              </span>
            )}
          </div>
          <div className="toolbar">
            {!handoff && (
              <button type="button" className="btn primary big" onClick={() => void doCopy()} disabled={!text}>
                {copied ? ui('✓ Copied', 'تم النسخ') : ui('Copy text', 'نسخ النص')}
              </button>
            )}
            {features.enhancementAvailable && text.trim() && (
              <button
                type="button"
                className="btn"
                onClick={() => (consent ? void doEnhance() : request('enhance'))}
                disabled={!text.trim() || working || handoff?.disabled}
              >
                {L('Improve punctuation (AI)')}
              </button>
            )}
            {undoText !== null && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setText(undoText);
                  setUndoText(null);
                }}
              >
                {L('Undo')}
              </button>
            )}
            {!handoff && (
              <>
                <button type="button" className="btn" onClick={download} disabled={!text}>
                  {ui('Download .txt', 'تنزيل النص')}
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    setUndoText(text);
                    setText('');
                    setConsent(false);
                    caretRef.current = null;
                  }}
                  disabled={!text || working}
                >
                  {ui('Clear', 'مسح')}
                </button>
              </>
            )}
          </div>
          {handoff?.actions(() => (consent ? void handoff.generate(consent) : request('report')))}
        </div>

        {!handoff && (
          <div className="card">
            <UsageMeter usage={me.usage} />
          </div>
        )}
      </div>
    </section>
  );
}
