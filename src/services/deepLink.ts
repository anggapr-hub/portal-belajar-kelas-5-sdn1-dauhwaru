import { AppView } from '../types';

export const MENU_SLUG_BY_VIEW: Record<AppView, string> = {
  beranda: '',
  belajar: 'ruang-belajar',
  evaluasi: 'evaluasi',
  gasing: 'gasing',
  guru: 'panel-guru',
  supervisi: 'supervisi',
};

const VIEW_ALIASES: Record<string, AppView> = {
  beranda: 'beranda',
  home: 'beranda',
  belajar: 'belajar',
  'ruang-belajar': 'belajar',
  ruangbelajar: 'belajar',
  materi: 'belajar',
  evaluasi: 'evaluasi',
  ujian: 'evaluasi',
  tes: 'evaluasi',
  gasing: 'gasing',
  'matematika-gasing': 'gasing',
  matematikagasing: 'gasing',
  guru: 'guru',
  'panel-guru': 'guru',
  panelguru: 'guru',
  admin: 'guru',
  supervisi: 'supervisi',
};

function normalizeToken(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^#\/?/, '')
    .replace(/^\/+/, '')
    .replace(/[\s_]+/g, '-');
}

export function resolveViewToken(raw: string | null | undefined): AppView | null {
  const token = normalizeToken(raw);
  if (!token) return null;
  return VIEW_ALIASES[token] ?? null;
}

export function resolveViewFromLocation(href?: string): AppView {
  try {
    const target = href ?? (typeof window !== 'undefined' ? window.location.href : '');
    if (!target) return 'beranda';
    const url = new URL(target, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');

    const menuView = resolveViewToken(url.searchParams.get('menu'));
    if (menuView) return menuView;

    const tabView = resolveViewToken(url.searchParams.get('tab'));
    if (tabView) return tabView;

    const hashView = resolveViewToken(url.hash);
    if (hashView) return hashView;
  } catch {
    // Abaikan jika URL tidak valid
  }
  return 'beranda';
}

function buildUrlObject(view: AppView, baseHref?: string): URL {
  const fallbackOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://localhost';
  const target = baseHref ?? (typeof window !== 'undefined' ? window.location.href : fallbackOrigin);
  const url = new URL(target, fallbackOrigin);

  url.searchParams.delete('tab');
  const slug = MENU_SLUG_BY_VIEW[view];
  if (slug) {
    url.searchParams.set('menu', slug);
  } else {
    url.searchParams.delete('menu');
  }

  if (resolveViewToken(url.hash)) {
    url.hash = '';
  }

  return url;
}

export function buildMenuUrl(view: AppView, baseHref?: string): string {
  return buildUrlObject(view, baseHref).toString();
}

export function syncBrowserUrl(view: AppView, mode: 'push' | 'replace' = 'push'): void {
  if (typeof window === 'undefined' || !window.history) return;
  try {
    const nextUrl = buildUrlObject(view, window.location.href);
    const nextRelative = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
    const currentRelative = `${window.location.pathname}${window.location.search}${window.location.hash}`;

    if (nextRelative === currentRelative) return;

    if (mode === 'replace') {
      window.history.replaceState({ view }, '', nextRelative);
    } else {
      window.history.pushState({ view }, '', nextRelative);
    }
  } catch {
    // Abaikan bila dibatasi sandbox
  }
}

export function getSupervisiKeyFromLocation(href?: string): string {
  try {
    const target = href ?? (typeof window !== 'undefined' ? window.location.href : '');
    if (!target) return '';
    const url = new URL(
      target,
      typeof window !== 'undefined' ? window.location.origin : 'https://localhost'
    );
    return String(url.searchParams.get('key') || '').trim();
  } catch {
    return '';
  }
}
