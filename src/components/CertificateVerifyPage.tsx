import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { CertificateTemplate, IssuedCertificate } from '../types.ts';
import { pickLang } from '../i18n/translations.ts';
import { apiFetch } from '../utils/authFetch.ts';
import { CertificatePreviewModal } from './CertificatePreviewModal.tsx';
import { ShieldCheck, ShieldAlert, Search, SearchX, Award, FileText } from 'lucide-react';

interface CertificateVerifyPageProps {
  initialCode?: string;
}

interface VerifyResponseState {
  status: 'idle' | 'loading' | 'valid' | 'revoked' | 'not_found';
  certificate?: IssuedCertificate;
  template?: CertificateTemplate;
  errorMessage?: string;
}

export const CertificateVerifyPage: React.FC<CertificateVerifyPageProps> = ({ initialCode = '' }) => {
  const { lang, t } = useApp();
  const [codeInput, setCodeInput] = useState(initialCode);
  const [result, setResult] = useState<VerifyResponseState>({ status: 'idle' });
  const [previewOpen, setPreviewOpen] = useState(false);

  const runVerification = async (rawCode: string) => {
    const trimmed = rawCode.trim().toUpperCase();
    if (!trimmed) return;
    setCodeInput(trimmed);
    setResult({ status: 'loading' });
    try {
      const res = await apiFetch(`/api/v1/certificates/verify/${encodeURIComponent(trimmed)}`);
      const data = await res.json();
      if (!res.ok || !data.success || !data.certificate) {
        setResult({
          status: 'not_found',
          errorMessage: data.message || t.certificateNotFoundNotice,
        });
        return;
      }
      setResult({
        status: data.valid ? 'valid' : 'revoked',
        certificate: data.certificate,
        template: data.template,
      });
    } catch {
      setResult({
        status: 'not_found',
        errorMessage: t.certificateNotFoundNotice,
      });
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const queryCode = params.get('verify') || initialCode;
    if (queryCode) {
      runVerification(queryCode);
    }
  }, [initialCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runVerification(codeInput);
  };

  return (
    <section className="max-w-3xl mx-auto py-8 space-y-8">
      <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#0F182B] border border-slate-200 dark:border-[#C9A646]/35 shadow-xl space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#C9A646]/15 border border-[#C9A646]/40 text-[#9C761B] dark:text-[#C9A646] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.verifyCertificateTitle}</h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              {t.verifyCertificateSubtitle}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              type="text"
              required
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder={t.enterCertificateId}
              className="w-full min-h-[44px] bg-slate-50 dark:bg-[#121E36] border border-slate-200 dark:border-slate-700 rounded-xl pl-10 pr-4 py-2.5 text-sm font-mono text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#C9A646]"
            />
          </div>
          <button
            type="submit"
            disabled={result.status === 'loading'}
            className="min-h-[44px] px-6 py-2.5 rounded-xl font-bold text-sm bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] transition-colors cursor-pointer shrink-0 disabled:opacity-60"
          >
            {result.status === 'loading' ? '...' : t.verifyNow}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            {pickLang(lang, 'የናሙና መለያ ቁጥር፡', 'Sample verified ID:', 'Fakkeenya lakk. mirkaneessaa:')}
          </span>
          <button
            type="button"
            onClick={() => runVerification('STMS-2026-8410A2')}
            className="font-mono text-[#9C761B] dark:text-amber-300 hover:underline cursor-pointer"
          >
            STMS-2026-8410A2
          </button>
        </div>
      </div>

      {/* Verification States */}
      {result.status === 'valid' && result.certificate && (
        <div className="p-6 rounded-3xl bg-white dark:bg-[#0F182B] border border-emerald-500/60 space-y-5 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950 border border-emerald-500/50 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-emerald-700 dark:text-emerald-300">
                  {t.certificateValidBadge}
                </h2>
                <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {result.certificate.certificateCode}
                </p>
              </div>
            </div>

            {result.template && (
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <FileText className="w-4 h-4" />
                <span>{t.previewDownloadPdf}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#090F1C] border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">{t.secularName}</span>
              <strong className="text-sm text-slate-900 dark:text-white mt-0.5 block">
                {result.certificate.studentName}
              </strong>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#090F1C] border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">{t.baptismalName}</span>
              <strong className="text-sm text-[#9C761B] dark:text-amber-200 mt-0.5 block">
                {result.certificate.baptismalName || '—'}
              </strong>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#090F1C] border border-slate-200 dark:border-slate-800 sm:col-span-2">
              <span className="text-slate-500 dark:text-slate-400 block">{t.navCourses}</span>
              <strong className="text-sm text-slate-900 dark:text-white mt-0.5 block">
                {pickLang(
                  lang,
                  result.certificate.courseTitleAm,
                  result.certificate.courseTitle,
                  result.certificate.courseTitleOm
                )}
              </strong>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#090F1C] border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">{t.gradeLabel}</span>
              <strong className="text-sm font-mono tabular-nums text-[#9C761B] dark:text-[#C9A646] mt-0.5 block">
                {result.certificate.gradeLabel}
              </strong>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#090F1C] border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">{t.completionDateLabel}</span>
              <strong className="text-sm font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 block">
                {result.certificate.completionDate}
              </strong>
            </div>
          </div>
        </div>
      )}

      {result.status === 'revoked' && result.certificate && (
        <div className="p-6 rounded-3xl bg-white dark:bg-[#0F182B] border border-rose-500/60 space-y-4 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 dark:bg-rose-950 border border-rose-500/50 flex items-center justify-center text-rose-700 dark:text-rose-300 shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-rose-700 dark:text-rose-300">
                  {t.certificateRevokedBadge}
                </h2>
                <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {result.certificate.certificateCode} · {result.certificate.studentName}
                </p>
              </div>
            </div>

            {result.template && (
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-[#16243F] text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer self-start sm:self-auto"
              >
                {t.previewDownloadPdf}
              </button>
            )}
          </div>

          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-200 space-y-1">
            {result.certificate.revokedAt && (
              <p className="font-mono tabular-nums">
                {t.date}: {new Date(result.certificate.revokedAt).toLocaleDateString()}
              </p>
            )}
            {result.certificate.revokeReason && <p>{result.certificate.revokeReason}</p>}
          </div>
        </div>
      )}

      {result.status === 'not_found' && (
        <div className="p-6 rounded-3xl bg-white dark:bg-[#0F182B] border border-slate-200 dark:border-slate-700 text-center space-y-2">
          <SearchX className="w-8 h-8 text-amber-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">{t.certificateNotFoundNotice}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">{codeInput}</p>
        </div>
      )}

      {result.status === 'idle' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0F182B]/60 border border-slate-200 dark:border-slate-800 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          <Award className="w-5 h-5 text-[#C9A646] shrink-0" />
          <span>{t.verifyCertificateSubtitle}</span>
        </div>
      )}

      {previewOpen && result.certificate && result.template && (
        <CertificatePreviewModal
          certificate={result.certificate}
          template={result.template}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </section>
  );
};
