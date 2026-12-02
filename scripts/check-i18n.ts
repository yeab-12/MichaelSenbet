import { translations } from '../src/i18n/translations.ts';

const langs = ['am', 'en', 'om'] as const;
const baseKeys = Object.keys(translations.en).sort();
let hasErrors = false;

for (const lang of langs) {
  const dict = translations[lang] as Record<string, string>;
  const langKeys = Object.keys(dict).sort();

  const missing = baseKeys.filter((k) => !(k in dict));
  const extra = langKeys.filter((k) => !(k in translations.en));
  const empty = langKeys.filter((k) => typeof dict[k] !== 'string' || dict[k].trim().length === 0);

  if (missing.length > 0) {
    console.error(`[i18n] Missing keys in "${lang}" (${missing.length}): ${missing.join(', ')}`);
    hasErrors = true;
  }
  if (extra.length > 0) {
    console.error(`[i18n] Extra keys in "${lang}" (${extra.length}): ${extra.join(', ')}`);
    hasErrors = true;
  }
  if (empty.length > 0) {
    console.error(`[i18n] Empty translation strings in "${lang}" (${empty.length}): ${empty.join(', ')}`);
    hasErrors = true;
  }
}

if (hasErrors) {
  process.exit(1);
}

console.log(`[i18n] Passed! Verified ${baseKeys.length} translation keys across am, en, om.`);
