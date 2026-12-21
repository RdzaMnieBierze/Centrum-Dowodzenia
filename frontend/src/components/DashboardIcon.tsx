type Props = {
  name: string;
};

export function DashboardIcon({ name }: Props) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  if (name === 'dumbbell') {
    return <svg {...common}><path d="M4 9v6M7 7v10M10 12h4M17 7v10M20 9v6M7 12h-3M17 12h3" /></svg>;
  }
  if (name === 'sticky-note') {
    return <svg {...common}><path d="M6 3h12v13l-5 5H6V3Z" /><path d="M13 21v-5h5M9 8h6M9 12h4" /></svg>;
  }
  if (name === 'fridge') {
    return <svg {...common}><rect x="6" y="3" width="12" height="18" rx="2" /><path d="M6 10h12M9 6v2M9 13v3" /></svg>;
  }
  if (name === 'receipt') {
    return <svg {...common}><path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21V3Z" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>;
  }
  if (name === 'wrench') {
    return <svg {...common}><path d="m14.7 6.3 3-3a4.5 4.5 0 0 0-5.8 5.8L4.6 16.4a2.1 2.1 0 1 0 3 3l7.3-7.3a4.5 4.5 0 0 0 5.8-5.8l-3 3-2.1-1-1-2.1Z" /></svg>;
  }
  if (name === 'target') {
    return <span className="dashboard-target-icon" aria-hidden="true" />;
  }
  return <svg {...common}><path d="M5 10 5 5l4 2a7 7 0 0 1 6 0l4-2v5c0 5-3 8-7 8s-7-3-7-8Z" /><path d="M9 13h.01M15 13h.01M10 16c1.3.8 2.7.8 4 0" /></svg>;
}
