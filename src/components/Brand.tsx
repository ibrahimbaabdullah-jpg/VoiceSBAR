export const APP_NAME = 'VoiceSBAR';
export const APP_AUTHOR = 'Ibrahim Baabdullah';
export const APP_TAGLINE = 'Dictated SBAR handoffs';

export function Brand({ light = false }) {
  return (
    <span dir="ltr" className={'brand ' + (light ? 'light' : '')}>
      <svg width="40" height="40" viewBox="0 0 44 44" aria-hidden="true">
        <g fill="currentColor">
          <path d="M2 20C2 9.22 10.1 2 22 2s20 7.9 20 19-8.15 19-20 19a23 23 0 0 1-9.6-2.05L4.7 40.6a1.45 1.45 0 0 1-1.85-1.85L5 31.27A19 19 0 0 1 2 20Z" />
        </g>
        <path
          d="M10.4 19.8V23m5.8-8.25v12.8M22 10.1V32m5.8-16.5v11.2m5.8-7.9v4.4"
          stroke={light ? '#083b3f' : 'white'}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>
      <span>
        Voice<b>SBAR</b>
      </span>
    </span>
  );
}
export function Wave({ id }: { id: string }) {
  return (
    <svg aria-hidden="true" className="wave" viewBox="0 0 600 200" preserveAspectRatio="none">
      <defs>
        <linearGradient id={id}>
          <stop stopColor="#51ccd8" />
          <stop offset=".23" stopColor="#5effd0" />
          <stop offset=".49" stopColor="#53fbd2" />
          <stop offset=".76" stopColor="#53ffd5" />
          <stop offset="1" stopColor="#51bfd9" />
        </linearGradient>
      </defs>
      <g fill="none" stroke={'url(#' + id + ')'}>
        {Array.from({ length: 35 }, (_, i) => {
          const t = i / 34,
            z = Math.sin(t * Math.PI);
          return (
            <path
              key={i}
              strokeWidth={i === 0 ? 1.55 : 0.82}
              opacity={i === 0 ? 0.77 : 0.32 + 0.22 * z}
              d={`M-10 ${115 - 48 * t} C 45 ${121 - 79 * t} 65 ${27 + 153 * t} 124 ${47 + 80 * t} S 192 ${171 - 74 * t} 244 ${115 - 20 * t} Q 300 ${82 + 35 * t} 354 ${103 - 19 * t} C 416 ${148 - 92 * t} 439 ${25 + 91 * t} 502 ${58 + 84 * t} S 564 ${176 - 115 * t} 624 ${94 - 29 * t}`}
            />
          );
        })}
        {Array.from({ length: 23 }, (_, i) => {
          const t = i / 22;
          return (
            <path
              key={i}
              opacity={0.1 + 0.22 * t}
              strokeWidth=".62"
              d={`M -25 ${167 - 100 * t} C 76 ${138 + 14 * t} 107 ${64 - 64 * t} 177 ${117 - 30 * t} S 266 ${68 + 27 * t} 334 106 S 432 ${78 - 84 * t} 496 ${107 - 27 * t} S 587 ${60 + 148 * t} 610 ${46 + 72 * t}`}
            />
          );
        })}
      </g>
    </svg>
  );
}
