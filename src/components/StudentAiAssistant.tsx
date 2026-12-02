import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { AiChatMessage, AiMode, AiStatusResponse, Course, Lesson } from '../types.ts';
import { apiFetch } from '../utils/authFetch.ts';
import { Language, pickLang } from '../i18n/translations.ts';
import {
  Sparkles,
  Send,
  BookOpen,
  BookMarked,
  Award,
  AlertTriangle,
  ShieldCheck,
  Trash2,
  Loader2,
  Lock,
  X,
  Globe,
  ThumbsUp,
  ThumbsDown,
} from 'lucide-react';

interface StudentAiAssistantProps {
  courses: Course[];
  activeCourseLessons: Lesson[];
  initialCourseId?: string;
  initialLessonId?: string;
  initialMode?: AiMode;
  variant?: 'page' | 'drawer';
  onClose?: () => void;
  onOpenLesson?: (courseId: string, lessonId: string) => void;
}

export const StudentAiAssistant: React.FC<StudentAiAssistantProps> = ({
  courses,
  activeCourseLessons,
  initialCourseId = '',
  initialLessonId = '',
  initialMode = 'LESSON_QA',
  variant = 'page',
  onClose,
  onOpenLesson,
}) => {
  const { lang, t, showToast, refreshTimestamp } = useApp();

  const [chatLang, setChatLang] = useState<Language>(lang);
  const [mode, setMode] = useState<AiMode>(initialMode);
  const [selectedCourseId, setSelectedCourseId] = useState<string>(initialCourseId);
  const [selectedLessonId, setSelectedLessonId] = useState<string>(initialLessonId);
  const [contextLessons, setContextLessons] = useState<Lesson[]>(activeCourseLessons);

  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setChatLang(lang);
  }, [lang]);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialCourseId !== undefined) setSelectedCourseId(initialCourseId);
  }, [initialCourseId]);

  useEffect(() => {
    if (initialLessonId !== undefined) setSelectedLessonId(initialLessonId);
  }, [initialLessonId]);

  useEffect(() => {
    apiFetch('/api/v1/ai/status')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.status) {
          setAiStatus(data.status);
        }
      })
      .catch(() => {});

    apiFetch('/api/v1/ai/history')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      })
      .catch(() => {});
  }, [refreshTimestamp]);

  useEffect(() => {
    if (!selectedCourseId) {
      setContextLessons([]);
      setSelectedLessonId('');
      return;
    }
    apiFetch(`/api/v1/courses/${selectedCourseId}/lessons`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.lessons)) {
          setContextLessons(data.lessons);
          setSelectedLessonId((prev) =>
            data.lessons.some((l: Lesson) => l.id === prev) ? prev : ''
          );
        }
      })
      .catch(() => {});
  }, [selectedCourseId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleClearHistory = async () => {
    try {
      await apiFetch('/api/v1/ai/history', { method: 'DELETE' });
      setMessages([]);
      showToast(t.aiClearChat, 'info');
    } catch {
      showToast('Failed to clear history', 'error');
    }
  };

  const handleFeedback = async (messageId: string, rating: 'UP' | 'DOWN') => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, feedback: rating } : m))
    );
    try {
      await apiFetch(`/api/v1/ai/feedback/${encodeURIComponent(messageId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating }),
      });
    } catch {
      // ignore offline
    }
  };

  const suggestedPrompts: Record<AiMode, string[]> = {
    LESSON_QA: [
      pickLang(
        chatLang,
        'በዚህ ትምህርት ውስጥ ስለ ምሥጢረ ሥላሴ የተማርነው ዋና ነጥብ ምንድን ነው?',
        'What are the key teachings about the Mystery of the Holy Trinity in this lesson?',
        'Barnoota kana keessatti iccitii Sillaasee irratti qabxiin ijoon maali?'
      ),
      pickLang(
        chatLang,
        'ተዋሕዶ ማለት ምን ማለት እንደሆነ በአጭሩ አብራራልኝ።',
        'Briefly explain what Orthodox Tewahedo union means according to our curriculum.',
        'Hiika Tawaahidoo akka barnoota keenyaatti gabaabinaan naaf ibsi.'
      ),
    ],
    BIBLE_SIMPLE: [
      pickLang(
        chatLang,
        'የሐዋርያው ፊልጶስንና የኢትዮጵያዊውን ጃንደረባ ታሪክ በቀላል ቋንቋ አብራራልኝ።',
        'Explain the story of St. Philip and the Ethiopian Eunuch in simple language.',
        'Seenaa Ergamaa Filiphosii fi Janderebaa Itoophiyaa afaan salphaadhaan naaf ibsi.'
      ),
      pickLang(
        chatLang,
        'የጌታችን ጥምቀት በዮርዳኖስ እንዴት ምሥጢረ ሥላሴን እንደገለጠ በቀላሉ አስረዳኝ።',
        'Explain in simple words how the Baptism in Jordan revealed the Holy Trinity.',
        'Cuuphaan Gooftaa keenyaa laga Yordaanositti akkamiin Sillaasee akka mul\'ise salphaatti ibsi.'
      ),
    ],
    QUIZ_PREP: [
      pickLang(
        chatLang,
        'ለአጋማሽ ፈተና ዝግጅት 3 የልምምድ ጥያቄዎችን ከትምህርቱ አውጣልኝ።',
        'Create 3 practice review questions from our lessons to help me prepare for the quiz.',
        'Qormaataaf akka na gargaaru gaaffilee shaakalaa 3 barnoota keenyarraa naaf qopheessi.'
      ),
      pickLang(
        chatLang,
        'ሰባቱን የጸሎት ሰዓታት እና ትርጉማቸውን ለፈተና እንዳስታውስ ከልስልኝ።',
        'Help me review the Seven Canonical Hours of Prayer for our exam.',
        'Sa\'aatiiwwan kadhannaa torban qormaataaf akkan yaadadhu naaf irra deebi\'i.'
      ),
    ],
  };

  const handleSend = async (promptOverride?: string) => {
    const prompt = (promptOverride ?? input).trim();
    if (!prompt || isSending) return;
    if (aiStatus && !aiStatus.enabled) {
      showToast(t.aiDisabledNotice, 'error');
      return;
    }

    const userMessage: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: prompt,
      mode,
      timestamp: new Date().toISOString(),
    };

    const assistantId = `a-${Date.now()}`;
    const placeholderAssistant: AiChatMessage = {
      id: assistantId,
      role: 'assistant',
      text: '',
      mode,
      citedSources: [],
      citedLessons: [],
      uncertain: false,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMessage].slice(-8).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMessage, placeholderAssistant]);
    if (!promptOverride) setInput('');
    setIsSending(true);

    try {
      const res = await apiFetch('/api/v1/ai/chat-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: prompt,
          mode,
          lang: chatLang,
          courseId: selectedCourseId || undefined,
          lessonId: selectedLessonId || undefined,
          history: nextHistory,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
        const data = await res.json().catch(() => ({}));
        const errMsg = data.message || 'Unable to reach AI assistant right now.';
        showToast(errMsg, 'error');
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, text: errMsg } : m))
        );
        if (data.code === 'AI_DISABLED') {
          setAiStatus((prev) => (prev ? { ...prev, enabled: false } : prev));
        }
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let sseBuffer = '';

      const processEventBlock = (block: string) => {
        const lines = block.split('\n');
        let eventName = 'message';
        const dataLines: string[] = [];
        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trimStart());
          }
        }
        if (dataLines.length === 0) return;
        let payload: any = null;
        try {
          payload = JSON.parse(dataLines.join('\n'));
        } catch {
          return;
        }

        if (eventName === 'chunk' && typeof payload.delta === 'string') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, text: m.text + payload.delta } : m
            )
          );
        } else if (eventName === 'done') {
          if (payload.status) setAiStatus(payload.status);
          const finalId = payload.messageId || assistantId;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    id: finalId,
                    text: typeof payload.reply === 'string' && payload.reply ? payload.reply : m.text,
                    citedSources: Array.isArray(payload.citedSources) ? payload.citedSources : [],
                    citedLessons: Array.isArray(payload.citedLessons) ? payload.citedLessons : [],
                    uncertain: Boolean(payload.uncertain),
                  }
                : m
            )
          );
        } else if (eventName === 'error') {
          const errMsg = payload.message || 'AI streaming failed.';
          showToast(errMsg, 'error');
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, text: m.text || errMsg } : m
            )
          );
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const blocks = sseBuffer.split('\n\n');
        sseBuffer = blocks.pop() || '';
        for (const block of blocks) {
          if (block.trim()) processEventBlock(block);
        }
      }
      if (sseBuffer.trim()) {
        processEventBlock(sseBuffer);
      }
    } catch {
      showToast('Network error contacting AI assistant', 'error');
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId && !m.text
            ? { ...m, text: 'Network error contacting AI assistant.' }
            : m
        )
      );
    } finally {
      setIsSending(false);
    }
  };

  const isDisabled = aiStatus ? !aiStatus.enabled : false;
  const isModeBlocked =
    (mode === 'QUIZ_PREP' && aiStatus && !aiStatus.allowQuizPrep) ||
    (mode === 'BIBLE_SIMPLE' && aiStatus && !aiStatus.allowBibleExplanation);

  const isDrawer = variant === 'drawer';

  return (
    <section className={isDrawer ? 'flex flex-col h-full min-h-0' : 'space-y-5'}>
      {/* Header & Controls */}
      <div
        className={
          isDrawer
            ? 'p-4 sm:p-5 bg-[#0F182B] border-b border-slate-800 space-y-3 shrink-0 text-white'
            : 'p-6 rounded-2xl bg-white dark:bg-[#0F182B] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4'
        }
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2
              className={`${isDrawer ? 'text-base sm:text-lg text-white' : 'text-xl text-slate-900 dark:text-white'} font-bold flex items-center gap-2`}
            >
              <Sparkles className="w-5 h-5 text-[#C9A646] shrink-0" />
              <span className="truncate">{t.aiAssistantTitle}</span>
            </h2>
            <p className={`text-xs leading-relaxed ${isDrawer ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'}`}>
              {t.aiAssistantSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-[#121E36] text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-white border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer"
                title={t.aiClearChat}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className={isDrawer ? 'hidden sm:inline' : ''}>{t.aiClearChat}</span>
              </button>
            )}
            {isDrawer && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label={t.close}
                className="p-2 rounded-xl bg-[#121E36] text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Language & Quota Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#090F1C] rounded-xl border border-slate-200 dark:border-slate-800">
            <Globe className="w-3.5 h-3.5 text-[#C9A646] ml-1.5 mr-1 shrink-0" />
            {(
              [
                { id: 'am', label: 'አማርኛ' },
                { id: 'om', label: 'Afaan Oromoo' },
                { id: 'en', label: 'English' },
              ] as { id: Language; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setChatLang(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  chatLang === opt.id
                    ? 'bg-[#C9A646] text-[#0C1425]'
                    : isDrawer
                    ? 'text-slate-300 hover:text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {aiStatus && (
            <span className={`text-xs font-medium ${isDrawer ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'}`}>
              {t.aiRemainingQuota}:{' '}
              <strong className="font-mono tabular-nums text-[#B5892E] dark:text-[#C9A646]">
                {aiStatus.remainingToday} / {aiStatus.dailyLimitPerStudent}
              </strong>
            </span>
          )}
        </div>

        {!isDrawer && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-[#090F1C]/80 border border-emerald-200 dark:border-emerald-500/20 flex items-start gap-2.5 text-xs text-emerald-950 dark:text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{t.aiGroundedNotice}</p>
          </div>
        )}

        {isDisabled && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 flex items-center gap-3 text-xs text-rose-800 dark:text-rose-200">
            <Lock className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
            <span className="font-semibold">{t.aiDisabledNotice}</span>
          </div>
        )}

        {/* Mode & Curriculum Context Controls */}
        <div className={isDrawer ? 'space-y-2.5' : 'grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1'}>
          <div className={isDrawer ? 'flex flex-wrap gap-1.5' : 'lg:col-span-6 flex flex-wrap gap-2'}>
            {[
              { id: 'LESSON_QA' as AiMode, label: t.aiModeLessonQa, icon: BookOpen, allowed: true },
              {
                id: 'BIBLE_SIMPLE' as AiMode,
                label: t.aiModeBibleSimple,
                icon: BookMarked,
                allowed: aiStatus ? aiStatus.allowBibleExplanation : true,
              },
              {
                id: 'QUIZ_PREP' as AiMode,
                label: t.aiModeQuizPrep,
                icon: Award,
                allowed: aiStatus ? aiStatus.allowQuizPrep : true,
              },
            ].map((item) => {
              const Icon = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!item.allowed || isDisabled}
                  onClick={() => setMode(item.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                    !item.allowed || isDisabled
                      ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-[#090F1C] border-slate-200 dark:border-slate-800 text-slate-400'
                      : active
                      ? 'bg-[#C9A646] text-[#0C1425] border-[#C9A646] cursor-pointer'
                      : isDrawer
                      ? 'bg-[#121E36] text-slate-200 border-slate-700 hover:border-[#C9A646]/50 cursor-pointer'
                      : 'bg-slate-50 dark:bg-[#121E36] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#C9A646] cursor-pointer'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className={isDrawer ? 'grid grid-cols-1 sm:grid-cols-2 gap-2' : 'lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5'}>
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              disabled={isDisabled}
              aria-label={t.aiCourseContext}
              className={`rounded-xl px-3 py-2 text-xs border focus:outline-none focus:border-[#C9A646] ${
                isDrawer
                  ? 'bg-[#121E36] border-slate-700 text-white'
                  : 'bg-slate-50 dark:bg-[#121E36] border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
              }`}
            >
              <option value="">{t.aiAllApprovedCourses}</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {pickLang(chatLang, c.titleAm, c.title, c.titleOm)}
                </option>
              ))}
            </select>

            <select
              value={selectedLessonId}
              onChange={(e) => setSelectedLessonId(e.target.value)}
              disabled={isDisabled || !selectedCourseId}
              aria-label={t.aiLessonContext}
              className={`rounded-xl px-3 py-2 text-xs border focus:outline-none focus:border-[#C9A646] disabled:opacity-50 ${
                isDrawer
                  ? 'bg-[#121E36] border-slate-700 text-white'
                  : 'bg-slate-50 dark:bg-[#121E36] border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
              }`}
            >
              <option value="">{t.aiLessonContext}: {t.all}</option>
              {contextLessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {pickLang(chatLang, l.titleAm, l.title, l.titleOm)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Chat Workspace */}
      <div
        className={
          isDrawer
            ? 'flex-1 min-h-0 flex flex-col bg-[#090F1C]/90'
            : 'rounded-2xl bg-white dark:bg-[#0F182B] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col'
        }
      >
        <div
          className={
            isDrawer
              ? 'flex-1 min-h-0 p-4 sm:p-5 space-y-4 overflow-y-auto'
              : 'p-5 sm:p-6 space-y-4 min-h-[360px] max-h-[540px] overflow-y-auto bg-slate-50/70 dark:bg-[#090F1C]/60'
          }
        >
          {messages.length === 0 ? (
            <div className="py-6 text-center space-y-4 max-w-xl mx-auto">
              <div className="w-11 h-11 rounded-2xl bg-[#C9A646]/15 border border-[#C9A646]/30 text-[#C9A646] flex items-center justify-center mx-auto">
                <Sparkles className="w-5 h-5" />
              </div>
              <p className={`text-xs leading-relaxed ${isDrawer ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'}`}>
                {t.aiGroundedNotice}
              </p>
              <div className="grid grid-cols-1 gap-2 text-left">
                {suggestedPrompts[mode].map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isDisabled || Boolean(isModeBlocked)}
                    onClick={() => handleSend(prompt)}
                    className={`p-3.5 rounded-xl border text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      isDrawer
                        ? 'bg-[#121E36] hover:bg-[#16243F] border-slate-700 hover:border-[#C9A646]/50 text-amber-100'
                        : 'bg-white dark:bg-[#121E36] hover:bg-amber-50 dark:hover:bg-[#16243F] border-slate-200 dark:border-slate-700 hover:border-[#C9A646] text-slate-800 dark:text-amber-100'
                    }`}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl p-3.5 sm:p-4 space-y-2.5 text-xs sm:text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#C9A646] text-[#0C1425] font-medium'
                      : isDrawer
                      ? 'bg-[#121E36] border border-slate-700/80 text-slate-100'
                      : 'bg-white dark:bg-[#121E36] border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 shadow-xs'
                  }`}
                >
                  {msg.role === 'assistant' && !msg.text && isSending ? (
                    <div className="flex items-center gap-2 text-xs text-[#B5892E] dark:text-amber-200">
                      <Loader2 className="w-4 h-4 animate-spin text-[#C9A646]" />
                      <span>{t.aiThinking}</span>
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap">{msg.text}</div>
                  )}

                  {msg.role === 'assistant' && msg.uncertain && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-500/40 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>{t.aiUncertainBanner}</span>
                    </div>
                  )}

                  {msg.role === 'assistant' && ((msg.citedLessons && msg.citedLessons.length > 0) || (msg.citedSources && msg.citedSources.length > 0)) && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700/60 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400 font-semibold">{t.aiCitedSources}:</span>
                      {msg.citedLessons && msg.citedLessons.length > 0 ? (
                        msg.citedLessons.map((cl) => (
                          <button
                            key={cl.id}
                            type="button"
                            onClick={() => onOpenLesson?.(cl.courseId, cl.id)}
                            className="underline text-[#9C761B] dark:text-[#C9A646] hover:opacity-80 cursor-pointer"
                          >
                            {cl.title}
                          </button>
                        ))
                      ) : (
                        <span className="text-slate-600 dark:text-slate-300">{msg.citedSources?.join(' · ')}</span>
                      )}
                    </div>
                  )}

                  {msg.role === 'assistant' && msg.text && (
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleFeedback(msg.id, 'UP')}
                        aria-label="Helpful"
                        className={`p-1 rounded-lg transition cursor-pointer ${
                          msg.feedback === 'UP'
                            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFeedback(msg.id, 'DOWN')}
                        aria-label="Needs improvement"
                        className={`p-1 rounded-lg transition cursor-pointer ${
                          msg.feedback === 'DOWN'
                            ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                            : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                        }`}
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className={`p-4 border-t flex items-end gap-2.5 shrink-0 ${
            isDrawer
              ? 'bg-[#0F182B] border-slate-800'
              : 'bg-white dark:bg-[#0F182B] border-slate-200 dark:border-slate-800'
          }`}
        >
          <textarea
            rows={2}
            maxLength={1500}
            disabled={isDisabled || isSending || Boolean(isModeBlocked)}
            placeholder={t.aiAskPlaceholder}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            className={`flex-1 rounded-xl p-3 text-xs sm:text-sm border focus:outline-none focus:border-[#C9A646] resize-none disabled:opacity-50 ${
              isDrawer
                ? 'bg-[#121E36] border-slate-700 text-white placeholder-slate-400'
                : 'bg-slate-50 dark:bg-[#121E36] border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400'
            }`}
          />
          <button
            type="submit"
            disabled={isDisabled || isSending || !input.trim() || Boolean(isModeBlocked)}
            className="px-4 sm:px-5 py-3 rounded-xl text-xs font-bold bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 min-h-[44px]"
          >
            <Send className="w-4 h-4" />
            <span>{t.aiSend}</span>
          </button>
        </form>
      </div>
    </section>
  );
};
