import React, { useEffect, useState } from 'react';
import { CertificateTemplate, IssuedCertificate } from '../types.ts';
import { Language, pickLang } from '../i18n/translations.ts';
import { useApp } from '../context/AppContext.tsx';
import { downloadCertificatePdf } from '../utils/certificatePdf.ts';
import { X, Download, Copy, Check, ShieldAlert, Cross, Award } from 'lucide-react';

interface CertificatePreviewModalProps {
  certificate: IssuedCertificate;
  template: CertificateTemplate;
  onClose: () => void;
}

export const CertificatePreviewModal: React.FC<CertificatePreviewModalProps> = ({
  certificate,
  template,
  onClose,
}) => {
  const { lang, t, showToast } = useApp();
  const [certLang, setCertLang] = useState<Language>(lang);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const primary = template.primaryColor || '#8B1E1E';
  const accent = template.accentColor || '#C9A646';

  const schoolName =
    certLang === 'am'
      ? template.schoolNameAm
      : certLang === 'om'
      ? template.schoolNameOm
      : template.schoolNameEn;

  const secondarySchoolName =
    certLang === 'am' ? template.schoolNameEn : template.schoolNameAm;

  const headerTitle =
    certLang === 'am'
      ? template.headerTitleAm
      : certLang === 'om'
      ? template.headerTitleOm
      : template.headerTitleEn;

  const bodyStatement =
    certLang === 'am'
      ? template.bodyStatementAm
      : certLang === 'om'
      ? template.bodyStatementOm
      : template.bodyStatementEn;

  const courseTitle =
    certLang === 'am'
      ? certificate.courseTitleAm
      : certLang === 'om'
      ? certificate.courseTitleOm || certificate.courseTitle
      : certificate.courseTitle;

  const leftSignatory =
    certLang === 'am'
      ? template.signatoryLeftTitleAm
      : certLang === 'om'
      ? template.signatoryLeftTitleOm
      : template.signatoryLeftTitleEn;

  const rightSignatory =
    certLang === 'am'
      ? template.signatoryRightTitleAm
      : certLang === 'om'
      ? template.signatoryRightTitleOm
      : template.signatoryRightTitleEn;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(certificate.certificateCode);
      setCopied(true);
      showToast(t.copiedToClipboard, 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast(certificate.certificateCode, 'info');
    }
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadCertificatePdf(certificate, template, certLang);
      showToast(
        pickLang(lang, 'የምስክር ወረቀት PDF ወርዷል!', 'Certificate PDF downloaded!', 'Waraqaan ragaa PDF buufameera!'),
        'success'
      );
    } catch (err) {
      console.error('PDF generation failed', err);
      showToast('Failed to generate PDF', 'error');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.certificatesHeading}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-xs overflow-y-auto"
    >
      <div className="bg-[#0F182B] border border-[#C9A646]/40 rounded-3xl max-w-5xl w-full p-4 sm:p-6 space-y-5 shadow-2xl my-auto">
        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <Award className="w-5 h-5 text-[#C9A646] shrink-0" />
            <div>
              <h3 className="text-base font-bold text-white">{courseTitle}</h3>
              <p className="text-xs text-slate-400 font-mono tabular-nums">
                {certificate.certificateCode} · {certificate.studentName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Certificate Language Switcher */}
            <div className="flex items-center bg-[#090F1C] border border-slate-700 rounded-xl p-1 text-xs">
              {(
                [
                  { code: 'am', label: 'አማርኛ' },
                  { code: 'om', label: 'Afaan Oromoo' },
                  { code: 'en', label: 'English' },
                ] as const
              ).map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => setCertLang(item.code)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    certLang === item.code
                      ? 'bg-[#C9A646] text-[#0C1425]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCopyCode}
              className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-[#16243F] hover:bg-slate-700 text-amber-200 border border-[#C9A646]/30 flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{t.copyVerificationId}</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? '...' : t.downloadPdf}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Revoked Notice Banner */}
        {certificate.status === 'REVOKED' && (
          <div className="p-3.5 rounded-2xl bg-rose-950/70 border border-rose-500/50 text-xs text-rose-200 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold block">{t.certificateRevokedBadge}</strong>
              {certificate.revokeReason && (
                <span className="text-rose-200/90">{certificate.revokeReason}</span>
              )}
            </div>
          </div>
        )}

        {/* Orthodox Parchment Certificate Preview */}
        <div
          className="relative rounded-2xl p-3 sm:p-5 bg-[#FAF5E8] text-[#1B2234] shadow-inner overflow-hidden"
          style={{ border: `6px solid ${primary}` }}
        >
          <div
            className="relative p-5 sm:p-8 rounded-lg space-y-5 text-center"
            style={{ border: `2px solid ${accent}` }}
          >
            {/* Corner Orthodox Crosses */}
            <Cross className="w-5 h-5 absolute top-3 left-3 opacity-80" style={{ color: accent }} />
            <Cross className="w-5 h-5 absolute top-3 right-3 opacity-80" style={{ color: accent }} />
            <Cross className="w-5 h-5 absolute bottom-3 left-3 opacity-80" style={{ color: accent }} />
            <Cross className="w-5 h-5 absolute bottom-3 right-3 opacity-80" style={{ color: accent }} />

            {certificate.status === 'REVOKED' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
                <span className="text-4xl sm:text-6xl font-black tracking-widest text-rose-700/25 border-4 border-rose-700/40 px-6 py-2 -rotate-12">
                  REVOKED
                </span>
              </div>
            )}

            {/* Top Emblem */}
            <div
              className="w-14 h-14 mx-auto rounded-full bg-white flex items-center justify-center shadow-xs"
              style={{ border: `2px solid ${accent}` }}
            >
              <Cross className="w-7 h-7" style={{ color: primary }} />
            </div>

            <div className="space-y-1">
              <p className="text-sm sm:text-lg font-extrabold" style={{ color: primary }}>
                {schoolName}
              </p>
              <p className="text-xs text-slate-600 font-medium">{secondarySchoolName}</p>
            </div>

            <div className="w-48 h-0.5 mx-auto" style={{ backgroundColor: accent }} />

            <h2 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[#1B2234]">
              {headerTitle}
            </h2>

            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-600">
                {certLang === 'am'
                  ? 'ይህ የምስክር ወረቀት የሚሰጠው ለ'
                  : certLang === 'om'
                  ? 'Waraqaan ragaa kun kan kennamuuf'
                  : 'Presented To'}
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold" style={{ color: primary }}>
                {certificate.studentName}
              </p>
              {certificate.baptismalName && (
                <p className="text-xs sm:text-sm font-semibold text-[#7C5A10]">
                  {certLang === 'am'
                    ? 'የክርስትና ስም፡ '
                    : certLang === 'om'
                    ? 'Maqaa Qulqullummaa: '
                    : 'Baptismal Name: '}
                  {certificate.baptismalName}
                </p>
              )}
            </div>

            <p className="text-xs sm:text-sm text-slate-700 max-w-2xl mx-auto leading-relaxed">
              {bodyStatement}
            </p>

            <div
              className="max-w-xl mx-auto py-3 px-4 rounded-xl font-bold text-sm sm:text-lg text-[#1B2234]"
              style={{
                backgroundColor: 'rgba(201, 166, 70, 0.14)',
                border: `1.5px solid ${accent}`,
              }}
            >
              {courseTitle}
            </div>

            {/* Structured Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-amber-900/15 text-xs">
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-slate-600 font-semibold">
                  {t.gradeLabel}
                </span>
                <span className="font-mono tabular-nums font-bold text-[#1B2234]">
                  {certificate.gradeLabel}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-slate-600 font-semibold">
                  {t.completionDateLabel}
                </span>
                <span className="font-mono tabular-nums font-bold text-[#1B2234]">
                  {certificate.completionDate}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-slate-600 font-semibold">
                  {t.verificationIdLabel}
                </span>
                <span className="font-mono tabular-nums font-bold text-[#1B2234]">
                  {certificate.certificateCode}
                </span>
              </div>
            </div>

            {/* Signatories & Seal */}
            <div className="grid grid-cols-3 items-end gap-4 pt-6 text-[11px] sm:text-xs">
              <div className="space-y-1">
                <div className="border-t border-slate-700 pt-1.5 font-semibold text-slate-800">
                  {leftSignatory}
                </div>
              </div>
              <div className="flex flex-col items-center justify-center">
                <div
                  className="w-16 h-16 rounded-full flex flex-col items-center justify-center text-[9px] font-bold"
                  style={{
                    backgroundColor: 'rgba(201, 166, 70, 0.16)',
                    border: `2px solid ${accent}`,
                    color: primary,
                  }}
                >
                  <Cross className="w-5 h-5 mb-0.5" />
                  <span>SEAL</span>
                </div>
              </div>
              <div className="space-y-1">
                <div className="border-t border-slate-700 pt-1.5 font-semibold text-slate-800">
                  {rightSignatory}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
