const paths = {
  report: 'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
  cash: 'M3 6h18v12H3zm0 4a4 4 0 0 0 4-4m10 0a4 4 0 0 0 4 4M3 14a4 4 0 0 1 4 4m10 0a4 4 0 0 1 4-4m-9-4a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  bank: 'm2 8 10-5 10 5H2zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20M4 18h16',
  card: 'M3 5h18v14H3zm0 5h18m-14 5h3',
  piggy: 'M5 10a7 7 0 0 1 5-4l4-3 1 4c2 0 4 1 5 4h2v5h-3l-1 3h-3l-1-2h-5l-1 2H5l-1-4c-2 0-2-2-1-3m11-2h.01',
  cart: 'M2 4h3l2 11h12l2-8H6m3 13h.01m9 0h.01M10 20a1 1 0 1 0-2 0 1 1 0 0 0 2 0zm9 0a1 1 0 1 0-2 0 1 1 0 0 0 2 0z',
  car: 'm5 11 2-5h10l2 5m-14 0h14l2 2v5H3v-5zm1 7v2m12-2v2M7 14h2m6 0h2',
  dining: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18m13-18v18m0-18c-4 3-5 7-5 10h5',
  health: 'M12 21S3 16 3 9a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 7-9 12-9 12z',
  salary: 'M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zm5 0V4h6v3m-12 6h18m-10 0v2h2v-2',
  plane: 'M21 3c1 1 0 3-1 4l-5 5 3 7-2 2-5-5-4 3 1 3-2 1-3-4-2-2 1-2 3 1 3-4-5-5 2-2 7 3 5-5c1-1 3-2 4-1z',
  gift: 'M4 11h16v10H4zM3 7h18v4H3zm9 0v14m0-14H8a2.5 2.5 0 1 1 2-4l2 4h4a2.5 2.5 0 1 0-2-4z',
  bag: 'M4 8h16l1 13H3zm4 2V7a4 4 0 1 1 8 0v3',
  book: 'M3 5c4-2 7-1 9 1 2-2 5-3 9-1v14c-4-2-7-1-9 1-2-2-5-3-9-1zm9 1v14',
  phone: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm3 15h2',
  music: 'M9 18V5l11-2v13M9 18a3 2 0 1 1-6 0 3 2 0 1 1 6 0zm11-2a3 2 0 1 1-6 0 3 2 0 1 1 6 0zM9 9l11-2',
  pet: 'M12 13c-2 0-3 2-5 4-1 2 1 4 3 3l2-1 2 1c2 1 4-1 3-3-2-2-3-4-5-4zM7 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0zm4-4a2 2 0 1 1-4 0 2 2 0 1 1 4 0zm6 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0zm4 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0z',
  sport: 'M3 9v6m18-6v6M6 6h3v12H6zm9 0h3v12h-3zM9 12h6M3 12h3m12 0h3',
  home: 'M3 10l9-7 9 7v10H3z M9 20v-6h6v6',
  movements: 'M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4',
  wallet: 'M20 7V5H6a3 3 0 0 0 0 6h15v9H6a3 3 0 0 1-3-3V8m18 6h-5v3h5',
  category: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0-5v2m0 14v2M3 12h2m14 0h2M5.7 5.7l1.5 1.5m9.6 9.6 1.5 1.5m0-12.6-1.5 1.5m-9.6 9.6-1.5 1.5',
  plus: 'M12 5v14M5 12h14',
  down: 'M12 4v15m-6-6 6 6 6-6',
  up: 'M12 20V5m-6 6 6-6 6 6',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  lock: 'M6 10h12v11H6z M8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  calendar: 'M4 5h16v15H4zM4 10h16M8 3v4m8-4v4m-8 7h2m4 0h2',
  share: 'M12 16V3m-5 5 5-5 5 5M5 13v7h14v-7',
  bell: 'M18 8a6 6 0 0 0-12 0c0 6-2 7-2 8h16c0-1-2-2-2-8m-8 11a2 2 0 0 0 4 0',
  search: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm4 10 5 5',
  close: 'm6 6 12 12M18 6 6 18',
  edit: 'm4 16 11-11 4 4L8 20H4zm9-9 4 4',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  logout: 'M11 5H4v14h7m-2-7h12m-4-4 4 4-4 4',
  chevron: 'm9 6 6 6-6 6',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" data-icon={name} width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

export function Brand({ inverse = false }: { inverse?: boolean }) {
  return <span className={inverse ? 'brand brand-inverse' : 'brand'}>
    <img src="/brand/app-icon.svg" width="42" height="42" alt="" />
    <span>Colchón</span>
  </span>;
}
