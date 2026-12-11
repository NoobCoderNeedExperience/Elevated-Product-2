// Small inline icons. Each status shape differs, so state never depends on color alone.
type P = { size?: number };

export function IconOk({ size = 14 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="8" fill="#34c759" />
      <path d="m4.6 8.2 2.2 2.2 4.6-4.7" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconWarn({ size = 14 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2 1 21h22z" fill="#ff8d28" />
      <path d="M12 9v5.5" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="12" cy="17.6" r="1.4" fill="#fff" />
    </svg>
  );
}

export function IconDanger({ size = 14 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.2 2h7.6L22 8.2v7.6L15.8 22H8.2L2 15.8V8.2z" fill="#ff383c" />
      <path d="M12 7v6" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="12" cy="16.6" r="1.5" fill="#fff" />
    </svg>
  );
}

export function IconClock({ size = 14 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 4.5V8l2.4 1.6" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function IconSlash({ size = 14 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="m3.2 12.8 9.6-9.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function IconGauge({ size = 14 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 11a6 6 0 1 1 12 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M8 11l3-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function BrandMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
      <rect x="1" y="1" width="24" height="24" rx="7" fill="#0066cc" />
      <path d="M6 15c2.5-3 4.5-3 7 0s4.5 3 7 0" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="9" cy="9.5" r="1.6" fill="#fff" />
    </svg>
  );
}

const tab = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

export const TAB_ICONS: Record<string, React.ReactElement> = {
  '/': (
    <svg {...tab}>
      <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
    </svg>
  ),
  '/analytics': (
    <svg {...tab}>
      <path d="M3 17l5-6 4 3 6-8 3 3" />
      <path d="M3 21h18" />
    </svg>
  ),
  '/alerts': (
    <svg {...tab}>
      <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </svg>
  ),
  '/settings': (
    <svg {...tab}>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  ),
};
