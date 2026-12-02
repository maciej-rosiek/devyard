interface Palette {
  page: string;
  bar: string;
  barText: string;
  rail: string;
  card: string;
  line: string;
  text: string;
  faint: string;
}

const LIGHT: Palette = {
  page: '#f5f6f8',
  bar: '#1f6feb',
  barText: '#ffffff',
  rail: '#fafafb',
  card: '#ffffff',
  line: '#e3e5e8',
  text: '#202124',
  faint: '#c9ccd1',
};

const DARK: Palette = {
  page: '#121212',
  bar: '#1e1e1e',
  barText: '#e8eaed',
  rail: '#181818',
  card: '#1e1e1e',
  line: '#2c2c2c',
  text: '#e8eaed',
  faint: '#3a3a3a',
};

const CHART_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#6250d6'];

function bars(x: number, y: number, seed: number): string {
  return Array.from({ length: 9 }, (_, index) => {
    const height = 40 + ((seed * 37 + index * 53) % 150);
    const color = CHART_COLORS[(index + seed) % CHART_COLORS.length] ?? '#2a78d6';
    return `<rect x="${x + index * 44}" y="${y + 200 - height}" width="28" height="${height}" rx="4" fill="${color}"/>`;
  }).join('');
}

function rows(x: number, y: number, palette: Palette): string {
  return Array.from({ length: 7 }, (_, index) => {
    const top = y + index * 38;
    const width = 160 + ((index * 71) % 180);
    return `<rect x="${x}" y="${top}" width="${width}" height="10" rx="5" fill="${palette.faint}"/><rect x="${x + 420}" y="${top}" width="80" height="10" rx="5" fill="${palette.faint}"/><line x1="${x}" x2="${x + 560}" y1="${top + 24}" y2="${top + 24}" stroke="${palette.line}"/>`;
  }).join('');
}

function screenshotSvg(name: string, seed: number): string {
  const palette = name.includes('dark') ? DARK : LIGHT;
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800">',
    `<rect width="1280" height="800" fill="${palette.page}"/>`,
    `<rect width="1280" height="56" fill="${palette.bar}"/>`,
    `<rect x="24" y="20" width="160" height="16" rx="8" fill="${palette.barText}" opacity="0.9"/>`,
    `<circle cx="1180" cy="28" r="12" fill="${palette.barText}" opacity="0.8"/><circle cx="1228" cy="28" r="12" fill="${palette.barText}" opacity="0.5"/>`,
    `<rect y="56" width="232" height="744" fill="${palette.rail}"/>`,
    ...Array.from(
      { length: 8 },
      (_, index) => `<rect x="24" y="${92 + index * 40}" width="${120 + ((index * 29) % 60)}" height="12" rx="6" fill="${palette.faint}"/>`,
    ),
    `<rect x="264" y="88" width="460" height="300" rx="10" fill="${palette.card}" stroke="${palette.line}"/>`,
    `<rect x="288" y="110" width="180" height="14" rx="7" fill="${palette.text}" opacity="0.7"/>`,
    bars(300, 160, seed),
    `<rect x="748" y="88" width="500" height="300" rx="10" fill="${palette.card}" stroke="${palette.line}"/>`,
    `<circle cx="998" cy="238" r="100" fill="none" stroke="${CHART_COLORS[seed % 5]}" stroke-width="36" stroke-dasharray="380 260"/>`,
    `<circle cx="998" cy="238" r="100" fill="none" stroke="${CHART_COLORS[(seed + 2) % 5]}" stroke-width="36" stroke-dasharray="0 380 200 60"/>`,
    `<rect x="264" y="412" width="984" height="360" rx="10" fill="${palette.card}" stroke="${palette.line}"/>`,
    rows(296, 450, palette),
    '</svg>',
  ].join('');
}

export function screenshotUrl(name: string, seed: number): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(screenshotSvg(name, seed))}`;
}
