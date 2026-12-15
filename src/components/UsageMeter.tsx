import { useDisplay } from './Display';
import type { UsageSummary } from '../../shared/api';
import { formatMinutes } from '../lib/format';

function Bar({ used, limit, label }: { used: number; limit: number; label: string }) {
  const { ui } = useDisplay();

  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 100;
  const tone = pct >= 90 ? 'danger' : pct >= 70 ? 'warn' : 'ok';
  return (
    <div className="usage-bar">
      <div className="usage-label">
        <span>{label}</span>
        <span>
          {formatMinutes(used)} / {formatMinutes(limit)} {ui('min', 'دقيقة')}
        </span>
      </div>
      <div
        className={`meter ${tone}`}
        role="meter"
        aria-label={ui(`${label} usage`, `استهلاك ${label}`)}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
      >
        <div style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function UsageMeter({ usage, compact = false }: { usage: UsageSummary; compact?: boolean }) {
  const { ui } = useDisplay();

  if (compact) {
    return (
      <div
        className="usage-compact"
        title={`This month: ${formatMinutes(usage.monthSeconds)} of ${formatMinutes(usage.monthLimitSeconds)} minutes`}
      >
        <span className="muted">{ui('Today', 'اليوم')}</span>{' '}
        <strong>
          {formatMinutes(usage.daySeconds)}/{formatMinutes(usage.dayLimitSeconds)}
        </strong>{' '}
        <span className="muted">{ui('min', 'دقيقة')}</span>
      </div>
    );
  }
  return (
    <div className="usage">
      <Bar used={usage.daySeconds} limit={usage.dayLimitSeconds} label={ui('Today', 'اليوم')} />
      <Bar used={usage.monthSeconds} limit={usage.monthLimitSeconds} label={ui('This month', 'هذا الشهر')} />
      <p className="hint">
        {ui('Limits reset at midnight (', 'تتجدد الحدود عند منتصف الليل (')}
        {usage.timeZone}).
      </p>
    </div>
  );
}
