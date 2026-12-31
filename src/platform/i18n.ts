export type Locale = 'vi' | 'en';

export interface BiText {
  vi: string;
  en: string;
}

export function tr(text: BiText, locale: Locale): string {
  return locale === 'vi' ? text.vi : text.en;
}

export const PLATFORM_STRINGS = {
  brandTitle: {
    vi: 'IP Visualizer',
    en: 'IP Visualizer',
  },
  brandSubtitle: {
    vi: 'Silicon, Register & RTL Explorer',
    en: 'Silicon, Register & RTL Explorer',
  },
  plannedBadge: {
    vi: 'Sắp ra mắt',
    en: 'Planned',
  },
  readyBadge: {
    vi: 'Sẵn sàng',
    en: 'Ready',
  },
  plannedModalTitle: {
    vi: 'Khối IP đang trong lộ trình',
    en: 'IP Module on Roadmap',
  },
  plannedModalBody: {
    vi: 'Nền tảng được thiết kế theo kiến trúc Multi-IP dạng plugin. Để thêm khối mới, chỉ cần tạo thư mục tương ứng và đăng ký trong registry:',
    en: 'This platform uses a modular Multi-IP architecture. To add a new peripheral, create its folder and register it in the registry:',
  },
  close: {
    vi: 'Đóng',
    en: 'Close',
  },
  play: {
    vi: 'Chạy',
    en: 'Play',
  },
  pause: {
    vi: 'Tạm dừng',
    en: 'Pause',
  },
  reset: {
    vi: 'Về đầu',
    en: 'Reset',
  },
  speed: {
    vi: 'Tốc độ',
    en: 'Speed',
  },
  tick: {
    vi: 'Nhịp',
    en: 'Tick',
  },
  milestones: {
    vi: 'Mốc sự kiện',
    en: 'Milestones',
  },
  footerNote: {
    vi: 'Mô phỏng chạy 100% client-side trên trình duyệt · Build & Deploy tự động bằng GitHub Actions + GitHub Pages',
    en: '100% client-side simulation in the browser · Automatically built & deployed via GitHub Actions + GitHub Pages',
  },
  keyboardHint: {
    vi: 'Phím tắt: Space (Chạy/Dừng) · ←/→ (±1 tick) · Shift+←/→ (±1 bit)',
    en: 'Shortcuts: Space (Play/Pause) · ←/→ (±1 tick) · Shift+←/→ (±1 bit)',
  },
} satisfies Record<string, BiText>;
