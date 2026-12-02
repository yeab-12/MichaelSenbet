import fs from 'fs';
import path from 'path';
import { translations } from '../src/i18n/translations.ts';

const outPath = process.argv[2] || path.resolve(process.cwd(), 'translations-export.csv');
const keys = Object.keys(translations.en).sort();

const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;

const rows = [
  ['key', 'am', 'en', 'om'].join(','),
  ...keys.map((k) =>
    [
      esc(k),
      esc((translations.am as Record<string, string>)[k] || ''),
      esc((translations.en as Record<string, string>)[k] || ''),
      esc((translations.om as Record<string, string>)[k] || ''),
    ].join(',')
  ),
];

fs.writeFileSync(outPath, rows.join('\n'), 'utf-8');
console.log(`Exported ${keys.length} trilingual keys to ${outPath}`);
