import { Brand, Wave } from './Brand';
import { useDisplay } from './Display';
export function AuthShowcase() {
  const { ui } = useDisplay();
  const names = ['Situation', 'Background', 'Assessment', 'Recommendation'];
  return (
    <aside>
      <Brand light />
      <div className="pitch">
        <h2>
          {ui('From spoken notes', 'من ملاحظاتك الصوتية')}
          <br />
          {ui('to a clearer handoff.', 'إلى تسليم أوضح.')}
        </h2>
        <p>
          {ui(
            'Practice nursing handoffs in Arabic, English or both. Check every statement against your own words.',
            'تدرّب على التسليم التمريضي بالعربية أو الإنجليزية أو كلتيهما. راجع كل عبارة بالرجوع إلى ملاحظاتك.',
          )}
        </p>
      </div>
      <Wave id="auth-wave" />
      <div className="keys">
        {names.map((name, i) => (
          <div key={name}>
            <b className={'letter ' + name.toLowerCase()}>{'SBAR'[i]}</b>
            {ui(name, ['الوضع', 'الخلفية', 'التقييم', 'التوصية'][i])}
          </div>
        ))}
      </div>
    </aside>
  );
}
