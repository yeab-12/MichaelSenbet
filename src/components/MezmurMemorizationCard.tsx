import React, { useState } from 'react';
import { Play, Heart, CheckCircle2, Circle, ChevronDown, ChevronUp, BookOpen, Check } from 'lucide-react';
import { Mezmur } from '../types.ts';
import { useApp } from '../context/AppContext.tsx';
import { pickLang } from '../i18n/translations.ts';
import { computeMezmurProgress } from '../utils/mezmurVerses.ts';

interface MezmurOverallProgressBarProps {
  mezmurs: Mezmur[];
}

export const MezmurOverallProgressBar: React.FC<MezmurOverallProgressBarProps> = ({ mezmurs }) => {
  const { currentUser, mezmurMemorizations, t } = useApp();

  if (!currentUser || currentUser.role === 'PUBLIC' || mezmurs.length === 0) {
    return null;
  }

  let totalSongsMemorized = 0;
  let totalVersesAll = 0;
  let totalVersesMemorized = 0;

  mezmurs.forEach((m) => {
    const rec = mezmurMemorizations[m.id];
    const stats = computeMezmurProgress(
      m.lyricsGeEz,
      rec?.memorizedVerseIndices || [],
      rec?.songMemorized || false
    );
    if (stats.isFullyMemorized) {
      totalSongsMemorized += 1;
    }
    if (stats.totalVerses > 0) {
      totalVersesAll += stats.totalVerses;
      totalVersesMemorized += stats.memorizedCount;
    }
  });

  const overallPercent =
    totalVersesAll > 0
      ? Math.round((totalVersesMemorized / totalVersesAll) * 100)
      : Math.round((totalSongsMemorized / mezmurs.length) * 100);

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-[#0F182B] border border-slate-800 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-4 h-4 text-[#C9A646] shrink-0" />
          <span className="text-sm font-semibold text-white">{t.overallMemorization}</span>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-300">
          <span>
            {totalSongsMemorized} / {mezmurs.length} {t.songMemorized}
          </span>
          <span className="text-slate-600">·</span>
          <span>
            {totalVersesMemorized} / {totalVersesAll} {t.versesMemorizedOf}
          </span>
          <span className="text-slate-600">·</span>
          <span className="font-bold text-[#C9A646]">{overallPercent}%</span>
        </div>
      </div>

      <div
        role="progressbar"
        aria-valuenow={overallPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t.overallMemorization}
        className="w-full h-2 rounded-full bg-[#090F1C] border border-slate-800 overflow-hidden"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            overallPercent === 100 ? 'bg-emerald-500' : 'bg-[#C9A646]'
          }`}
          style={{ width: `${overallPercent}%` }}
        />
      </div>
    </div>
  );
};

interface MezmurMemorizationCardProps {
  mezmur: Mezmur;
  defaultExpanded?: boolean;
  onRequireLogin?: () => void;
}

export const MezmurMemorizationCard: React.FC<MezmurMemorizationCardProps> = ({
  mezmur,
  defaultExpanded = false,
  onRequireLogin,
}) => {
  const {
    currentUser,
    lang,
    t,
    playMezmur,
    favoriteMezmurIds,
    toggleFavoriteMezmur,
    mezmurMemorizations,
    toggleVerseMemorized,
    toggleSongMemorized,
  } = useApp();

  const [versesExpanded, setVersesExpanded] = useState(defaultExpanded);

  const isFav = favoriteMezmurIds.includes(mezmur.id);
  const record = mezmurMemorizations[mezmur.id];
  const progress = computeMezmurProgress(
    mezmur.lyricsGeEz,
    record?.memorizedVerseIndices || [],
    record?.songMemorized || false
  );

  const isSignedIn = Boolean(currentUser && currentUser.role !== 'PUBLIC');
  const titleText = pickLang(lang, mezmur.titleAm, mezmur.title, mezmur.titleOm);
  const artistText = pickLang(lang, mezmur.artistChoirAm, mezmur.artistChoir, mezmur.artistChoir);
  const memorizedSet = new Set(record?.memorizedVerseIndices || []);

  const handleToggleSong = () => {
    if (!isSignedIn) {
      toggleSongMemorized(mezmur.id, true);
      onRequireLogin?.();
      return;
    }
    toggleSongMemorized(mezmur.id, !progress.isFullyMemorized);
  };

  const handleToggleVerse = (idx: number) => {
    if (!isSignedIn) {
      toggleVerseMemorized(mezmur.id, idx);
      onRequireLogin?.();
      return;
    }
    toggleVerseMemorized(mezmur.id, idx);
  };

  return (
    <article
      className={`p-4 sm:p-5 rounded-2xl bg-[#0F182B] border transition-colors flex flex-col gap-3.5 ${
        progress.isFullyMemorized
          ? 'border-emerald-500/40 hover:border-emerald-400/60'
          : 'border-slate-800/90 hover:border-[#C9A646]/40'
      }`}
    >
      {/* Top Track Header */}
      <div className="flex items-center gap-3.5 group">
        <div className="relative w-16 h-16 rounded-xl overflow-hidden shrink-0 border border-slate-700">
          <img
            src={mezmur.coverImage}
            alt={titleText}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
            referrerPolicy="no-referrer"
          />
          <button
            type="button"
            onClick={() => playMezmur(mezmur)}
            className="absolute inset-0 bg-black/45 hover:bg-black/65 flex items-center justify-center text-[#C9A646] transition-colors cursor-pointer"
            title={t.play}
            aria-label={`${t.play}: ${titleText}`}
          >
            <Play className="w-6 h-6 fill-current translate-x-0.5" />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-semibold text-white truncate group-hover:text-amber-200 transition-colors">
            {titleText}
          </h4>
          <p className="text-xs text-slate-400 truncate mt-0.5">{artistText}</p>
          <div className="flex items-center gap-2 mt-1.5 text-[11px] text-amber-200/80">
            <span className="font-mono tabular-nums">{mezmur.duration}</span>
            <span>·</span>
            <span className="truncate">{mezmur.category}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => toggleFavoriteMezmur(mezmur.id)}
          className={`w-10 h-10 rounded-xl hover:bg-slate-800/80 flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
            isFav ? 'text-rose-400' : 'text-slate-400 hover:text-slate-200'
          }`}
          title={t.addToFavorites}
          aria-label={t.addToFavorites}
        >
          <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-400' : ''}`} />
        </button>
      </div>

      {/* Per-Track Memorization Progress Bar */}
      <div className="pt-2 border-t border-slate-800/80 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-400">{t.memorizationProgress}</span>
          <div className="flex items-center gap-2 font-mono tabular-nums">
            {progress.totalVerses > 0 && (
              <span className="text-slate-300">
                {progress.memorizedCount} / {progress.totalVerses} {t.versesMemorizedOf}
              </span>
            )}
            <span
              className={`font-bold ${
                progress.isFullyMemorized ? 'text-emerald-400' : 'text-[#C9A646]'
              }`}
            >
              {progress.percent}%
            </span>
          </div>
        </div>

        <div
          role="progressbar"
          aria-valuenow={progress.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${titleText} ${t.memorizationProgress}`}
          className="w-full h-2 rounded-full bg-[#090F1C] border border-slate-800 overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              progress.isFullyMemorized ? 'bg-emerald-500' : 'bg-[#C9A646]'
            }`}
            style={{ width: `${progress.percent}%` }}
          />
        </div>

        {/* Action Controls: Mark Song Memorized & Expand Verses */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleToggleSong}
            className={`flex-1 min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              progress.isFullyMemorized
                ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-900/60'
                : 'bg-[#121E36] text-amber-200 border border-slate-700/80 hover:border-[#C9A646]/60 hover:text-white'
            }`}
          >
            {progress.isFullyMemorized ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="truncate">{t.songMemorized}</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4 text-[#C9A646] shrink-0" />
                <span className="truncate">{t.markSongMemorized}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setVersesExpanded((prev) => !prev)}
            className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium bg-[#090F1C] text-slate-300 border border-slate-800 hover:border-slate-600 hover:text-white flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            aria-expanded={versesExpanded}
          >
            <span>{versesExpanded ? t.hideVerses : t.practiceVerses}</span>
            {versesExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Expandable Verse-by-Verse Checklist */}
      {versesExpanded && (
        <div className="pt-2 border-t border-slate-800/80 space-y-2">
          {!isSignedIn && (
            <p className="text-[11px] text-amber-200/85 bg-[#090F1C] border border-slate-800 rounded-xl px-3 py-2">
              {t.signInToMemorize}
            </p>
          )}

          {progress.verses.length === 0 ? (
            <p className="text-xs text-slate-400 bg-[#090F1C] border border-slate-800 rounded-xl p-3">
              {t.noLyricsForMemorization}
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {progress.verses.map((verseText, idx) => {
                const isVerseMemorized = progress.isFullyMemorized || memorizedSet.has(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleToggleVerse(idx)}
                    className={`w-full min-h-[44px] text-left p-3 rounded-xl border transition-colors flex items-start gap-3 cursor-pointer ${
                      isVerseMemorized
                        ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-100'
                        : 'bg-[#090F1C] border-slate-800 text-slate-200 hover:border-[#C9A646]/50'
                    }`}
                  >
                    <span className="mt-0.5 shrink-0">
                      {isVerseMemorized ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-500" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-slate-400">
                          {t.verseNumber} {idx + 1}
                        </span>
                        {isVerseMemorized && (
                          <span className="font-semibold text-emerald-400">{t.memorizedLabel}</span>
                        )}
                      </div>
                      <pre className="font-sans whitespace-pre-wrap text-xs leading-relaxed">
                        {verseText}
                      </pre>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </article>
  );
};
