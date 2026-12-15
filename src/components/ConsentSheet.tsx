import { useState } from 'react';
import { Sheet, useDisplay } from './Display';

export type ConsentAction = 'hold' | 'lock' | 'report' | 'enhance';

interface Props {
  action: ConsentAction;
  handoff: boolean;
  enhancementAvailable: boolean;
  close: () => void;
  confirm: () => void;
}

export function ConsentSheet({ action, handoff, enhancementAvailable, close, confirm }: Props) {
  const { ui } = useDisplay();
  // Draft consent belongs only to this dialog. Closing it discards even a checked box.
  const [checked, setChecked] = useState(false);
  const label = {
    hold: ui('Continue', 'متابعة'),
    lock: ui('Start recording', 'بدء التسجيل'),
    report: ui('Generate report', 'إنشاء التقرير'),
    enhance: ui('Improve punctuation', 'تحسين الترقيم'),
  }[action];
  return (
    <Sheet title={ui('Before you start', 'قبل البدء')} close={close}>
      <p>
        {ui(
          'Use only fictional training cases. Never enter real patient information.',
          'للتدريب بحالات وهمية فقط. لا تُدخل معلومات مرضى حقيقيين.',
        )}
      </p>
      <label className="consent">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>
          {ui(
            'I confirm this training case is fictional, contains no real patient data and I agree to the transfers described below.',
            'أؤكد أن الحالة التدريبية وهمية ولا تتضمن بيانات مرضى حقيقيين، وأوافق على الإرسال الموضّح أدناه.',
          )}
        </span>
      </label>
      <p className="info">
        {ui(
          'When you stop recording, VoiceSBAR sends audio to ElevenLabs for transcription.',
          'عند إيقاف التسجيل، يُرسل VoiceSBAR الصوت إلى ElevenLabs للتفريغ.',
        )}
        {handoff &&
          ui(
            ' Generating a report sends your notes to Google Gemini.',
            ' وعند إنشاء التقرير، تُرسل ملاحظاتك إلى Google Gemini.',
          )}
        {enhancementAvailable &&
          ui(
            ' Optional AI clean-up sends text to an external provider.',
            ' وتحسين الترقيم الاختياري يرسل النص إلى مزوّد خارجي.',
          )}
      </p>
      <button
        type="button"
        className="solid block"
        disabled={!checked}
        onClick={() => {
          if (checked) confirm();
        }}
      >
        {label}
      </button>
    </Sheet>
  );
}
