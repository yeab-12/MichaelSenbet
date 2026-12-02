export interface MezmurProgressStats {
  verses: string[];
  totalVerses: number;
  memorizedCount: number;
  percent: number;
  isFullyMemorized: boolean;
}

/**
 * Splits Mezmur lyrics into memorizable verses/stanzas:
 * - Multi-stanza lyrics separated by blank lines are split by stanza.
 * - Single-stanza lyrics are split line-by-line so students can practice & check off individual lines.
 */
export function parseMezmurVerses(lyricsGeEz?: string): string[] {
  const normalized = (lyricsGeEz || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized
    .split(/\n\s*\n+/)
    .map((block) => block.trim())
    .filter(Boolean);

  if (blocks.length >= 2) {
    return blocks;
  }

  return normalized
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function computeMezmurProgress(
  lyricsGeEz: string | undefined,
  memorizedVerseIndices: number[] = [],
  songMemorized = false
): MezmurProgressStats {
  const verses = parseMezmurVerses(lyricsGeEz);
  const totalVerses = verses.length;

  if (totalVerses === 0) {
    return {
      verses: [],
      totalVerses: 0,
      memorizedCount: songMemorized ? 1 : 0,
      percent: songMemorized ? 100 : 0,
      isFullyMemorized: songMemorized,
    };
  }

  const validSet = new Set(
    memorizedVerseIndices.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < totalVerses)
  );
  const memorizedCount = songMemorized ? totalVerses : validSet.size;
  const percent = Math.round((memorizedCount / totalVerses) * 100);
  const isFullyMemorized = songMemorized || memorizedCount === totalVerses;

  return {
    verses,
    totalVerses,
    memorizedCount,
    percent,
    isFullyMemorized,
  };
}
