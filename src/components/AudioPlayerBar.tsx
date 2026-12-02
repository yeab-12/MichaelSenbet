import React from 'react';
import { useApp } from '../context/AppContext.tsx';
import { Play, Pause, Volume2, VolumeX, BookOpen, Heart, X, Music, CheckCircle2, Circle, Check } from 'lucide-react';
import { pickLang } from '../i18n/translations.ts';
import { computeMezmurProgress } from '../utils/mezmurVerses.ts';

export const AudioPlayerBar: React.FC = () => {
  const {
    currentUser,
    currentMezmur,
    isPlaying,
    audioProgress,
    audioCurrentTime,
    audioDuration,
    volume,
    lyricsModalOpen,
    setLyricsModalOpen,
    togglePlay,
    seekAudio,
    changeVolume,
    favoriteMezmurIds,
    toggleFavoriteMezmur,
    mezmurMemorizations,
    toggleVerseMemorized,
    toggleSongMemorized,
    lang,
    t,
  } = useApp();

  if (!currentMezmur) return null;

  const isFavorite = favoriteMezmurIds.includes(currentMezmur.id);
  const titleText = pickLang(lang, currentMezmur.titleAm, currentMezmur.title, currentMezmur.titleOm);
  const artistText = pickLang(lang, currentMezmur.artistChoirAm, currentMezmur.artistChoir, currentMezmur.artistChoir);
  const record = mezmurMemorizations[currentMezmur.id];
  const progress = computeMezmurProgress(
    currentMezmur.lyricsGeEz,
    record?.memorizedVerseIndices || [],
    record?.songMemorized || false
  );
  const memorizedSet = new Set(record?.memorizedVerseIndices || []);
  const isSignedIn = Boolean(currentUser && currentUser.role !== 'PUBLIC');

  return (
    <>
      <aside
        aria-label="Audio Player"
        className="fixed bottom-0 left-0 right-0 z-50 bg-[#0A101D]/95 backdrop-blur-md border-t border-[#C9A646]/30 px-4 py-2.5 shadow-2xl text-slate-100"
      >
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 w-full md:w-1/3 min-w-0">
            <img
              src={currentMezmur.coverImage}
              alt={titleText}
              className="w-12 h-12 rounded-lg object-cover border border-[#C9A646]/40 shadow-sm shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-semibold text-amber-100 truncate">{titleText}</h4>
              <p className="text-xs text-slate-400 truncate">{artistText}</p>
            </div>
            <button
              onClick={() => toggleFavoriteMezmur(currentMezmur.id)}
              className={`p-1.5 rounded-full transition-colors shrink-0 ${
                isFavorite ? 'text-rose-400' : 'text-slate-400 hover:text-slate-200'
              }`}
              title={t.addToFavorites}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-400' : ''}`} />
            </button>
          </div>

          <div className="flex flex-col items-center gap-1.5 w-full md:w-1/2">
            <div className="flex items-center gap-4">
              <button
                onClick={togglePlay}
                className="w-9 h-9 rounded-full bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] flex items-center justify-center transition-transform active:scale-95 shadow-md cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current translate-x-0.5" />}
              </button>
              <button
                onClick={() => setLyricsModalOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-amber-200/90 hover:text-white bg-slate-800/80 rounded-md border border-slate-700/60 hover:bg-slate-700 transition-colors cursor-pointer"
                title={t.viewLyrics}
              >
                <BookOpen className="w-3.5 h-3.5 text-[#C9A646]" />
                <span className="hidden sm:inline">{t.lyrics}</span>
                {isSignedIn && (
                  <span className="font-mono tabular-nums text-[11px] text-[#C9A646]">
                    {progress.percent}%
                  </span>
                )}
              </button>
            </div>

            <div className="w-full flex items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
              <span>{audioCurrentTime}</span>
              <input
                type="range"
                min="0"
                max="100"
                value={audioProgress}
                onChange={(e) => seekAudio(Number(e.target.value))}
                className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-[#C9A646]"
              />
              <span>{currentMezmur.duration || audioDuration}</span>
            </div>
          </div>

          <div className="hidden lg:flex items-center justify-end gap-2.5 w-1/4">
            <button
              onClick={() => changeVolume(volume === 0 ? 0.8 : 0)}
              className="text-slate-400 hover:text-slate-200"
            >
              {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
              className="w-20 h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-[#C9A646]"
            />
          </div>
        </div>
      </aside>

      {lyricsModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
        >
          <div className="bg-[#0F182B] border border-[#C9A646]/40 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative text-slate-100 max-h-[85vh] flex flex-col">
            <button
              onClick={() => setLyricsModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-full bg-slate-800/80 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 pb-4 border-b border-slate-700/60">
              <div className="w-10 h-10 rounded-full bg-[#C9A646]/20 flex items-center justify-center text-[#C9A646]">
                <Music className="w-5 h-5" />
              </div>
              <div className="min-w-0 pr-8">
                <h3 className="text-base font-bold text-amber-200 truncate">{titleText}</h3>
                <p className="text-xs text-slate-400 truncate">{artistText}</p>
              </div>
            </div>

            {/* Track Memorization Progress inside Lyrics Modal */}
            <div className="mt-4 p-3.5 rounded-xl bg-[#090F1C] border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">{t.memorizationProgress}</span>
                <span className="font-mono tabular-nums font-bold text-[#C9A646]">
                  {progress.totalVerses > 0
                    ? `${progress.memorizedCount} / ${progress.totalVerses} · ${progress.percent}%`
                    : `${progress.percent}%`}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={progress.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="w-full h-2 rounded-full bg-[#0F182B] border border-slate-800 overflow-hidden"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    progress.isFullyMemorized ? 'bg-emerald-500' : 'bg-[#C9A646]'
                  }`}
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <button
                type="button"
                onClick={() => toggleSongMemorized(currentMezmur.id, !progress.isFullyMemorized)}
                className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  progress.isFullyMemorized
                    ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40'
                    : 'bg-[#121E36] text-amber-200 border border-slate-700 hover:border-[#C9A646]/60'
                }`}
              >
                {progress.isFullyMemorized ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>{t.songMemorized}</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 text-[#C9A646]" />
                    <span>{t.markSongMemorized}</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-3 overflow-y-auto pr-1 space-y-2.5">
              {progress.verses.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#090F1C]/70 border border-slate-800 text-xs text-slate-400 text-center">
                  {t.noLyricsForMemorization}
                </div>
              ) : (
                progress.verses.map((verseText, idx) => {
                  const isVerseMemorized = progress.isFullyMemorized || memorizedSet.has(idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleVerseMemorized(currentMezmur.id, idx)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 cursor-pointer ${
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
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono font-semibold text-slate-400">
                            {t.verseNumber} {idx + 1}
                          </span>
                          {isVerseMemorized && (
                            <span className="font-semibold text-emerald-400">{t.memorizedLabel}</span>
                          )}
                        </div>
                        <pre className="font-sans whitespace-pre-wrap text-sm leading-relaxed">
                          {verseText}
                        </pre>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="mt-5 pt-3 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setLyricsModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold bg-[#C9A646] text-[#0C1425] rounded-lg hover:bg-[#D4AF37] transition-colors cursor-pointer"
              >
                {t.back}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
