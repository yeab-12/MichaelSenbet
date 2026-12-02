import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import {
  AchievementBadgeIcon,
  AchievementCategory,
  AchievementRule,
  AchievementTier,
  CertificateTemplate,
  IssuedCertificate,
} from '../types.ts';
import { pickLang } from '../i18n/translations.ts';
import { apiFetch } from '../utils/authFetch.ts';
import { CertificatePreviewModal } from './CertificatePreviewModal.tsx';
import {
  Award,
  CheckCircle2,
  Download,
  Edit2,
  FileText,
  Palette,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';

interface AdminStudentStatRow {
  studentId: string;
  name: string;
  baptismalName: string;
  cohort: string;
  earnedBadgesCount: number;
  validCertificatesCount: number;
  revokedCertificatesCount: number;
  completedCourses: number;
  memorizedMezmurs: number;
  attendanceMilestones: number;
  currentStreak: number;
  longestStreak: number;
}

export const AdminCertificatesSection: React.FC = () => {
  const { lang, t, showToast, refreshTimestamp, triggerRefresh } = useApp();

  const [subTab, setSubTab] = useState<'issued' | 'templates' | 'rules'>('issued');

  // Data
  const [certificates, setCertificates] = useState<IssuedCertificate[]>([]);
  const [templates, setTemplates] = useState<CertificateTemplate[]>([]);
  const [rules, setRules] = useState<AchievementRule[]>([]);
  const [studentStats, setStudentStats] = useState<AdminStudentStatRow[]>([]);

  // Search & Filter for Certificates
  const [certSearch, setCertSearch] = useState('');
  const [certStatusFilter, setCertStatusFilter] = useState<'ALL' | 'VALID' | 'REVOKED'>('ALL');
  const [previewTarget, setPreviewTarget] = useState<{
    cert: IssuedCertificate;
    template: CertificateTemplate;
  } | null>(null);

  // Revoke Modal
  const [revokingCert, setRevokingCert] = useState<IssuedCertificate | null>(null);
  const [revokeReason, setRevokeReason] = useState(
    'Administrative review / Academic correction'
  );

  // Template Create/Edit Modal
  const [showTplModal, setShowTplModal] = useState(false);
  const [editingTpl, setEditingTpl] = useState<CertificateTemplate | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplNameAm, setTplNameAm] = useState('');
  const [tplNameOm, setTplNameOm] = useState('');
  const [tplSchoolAm, setTplSchoolAm] = useState('አሌና ገና ደብረ ምሕረት ቅዱስ ሚካኤል ሰንበት ትምህርት ቤት');
  const [tplSchoolEn, setTplSchoolEn] = useState('Alena Gena Debre Mihret St. Michael Sunday School');
  const [tplSchoolOm, setTplSchoolOm] = useState(
    "Mana Barumsa Sanbata Qulqulluu Mikaa'el Alana Gena Debre Mihret"
  );
  const [tplHeaderAm, setTplHeaderAm] = useState('የኮርስ ማጠናቀቂያ የምስክር ወረቀት');
  const [tplHeaderEn, setTplHeaderEn] = useState('Certificate of Completion');
  const [tplHeaderOm, setTplHeaderOm] = useState('Waraqaa Ragaa Xumura Barnootaa');
  const [tplBodyAm, setTplBodyAm] = useState(
    'ተማሪው የተመደበውን መንፈሳዊ ኮርስ ትምህርቶችና ምዘና በብቃት ማጠናቀቃቸውን ያረጋግጣል።'
  );
  const [tplBodyEn, setTplBodyEn] = useState(
    'This certifies successful completion of all lessons and assessments for the prescribed Orthodox Tewahedo Sunday School course.'
  );
  const [tplBodyOm, setTplBodyOm] = useState(
    'Barataan kun barnootaa fi qormaata koorsee Mana Barumsa Sanbataa Ortodoksii Tawaahidoo milkaa\'inaan xumuruu isaanii ni mirkaneessa.'
  );
  const [tplSigLeftAm, setTplSigLeftAm] = useState('የሰንበት ት/ቤት ዋና አስተዳዳሪ');
  const [tplSigLeftEn, setTplSigLeftEn] = useState('Sunday School Administrator');
  const [tplSigLeftOm, setTplSigLeftOm] = useState('Bulchaa Mana Barumsa Sanbataa');
  const [tplSigRightAm, setTplSigRightAm] = useState('የትምህርት ክፍል ኃላፊ');
  const [tplSigRightEn, setTplSigRightEn] = useState('Head of Curriculum');
  const [tplSigRightOm, setTplSigRightOm] = useState('Hogganaa Kutaa Barnootaa');
  const [tplPrimaryColor, setTplPrimaryColor] = useState('#8B1E1E');
  const [tplAccentColor, setTplAccentColor] = useState('#C9A646');
  const [tplIsDefault, setTplIsDefault] = useState(false);
  const [deletingTpl, setDeletingTpl] = useState<CertificateTemplate | null>(null);

  // Rule Create/Edit Modal
  const [showRuleModal, setShowRuleModal] = useState(false);
  const [editingRule, setEditingRule] = useState<AchievementRule | null>(null);
  const [ruleCode, setRuleCode] = useState('');
  const [ruleCategory, setRuleCategory] = useState<AchievementCategory>('COURSE');
  const [ruleThreshold, setRuleThreshold] = useState(1);
  const [ruleTier, setRuleTier] = useState<AchievementTier>('BRONZE');
  const [ruleIcon, setRuleIcon] = useState<AchievementBadgeIcon>('AWARD');
  const [ruleTitleAm, setRuleTitleAm] = useState('');
  const [ruleTitleEn, setRuleTitleEn] = useState('');
  const [ruleTitleOm, setRuleTitleOm] = useState('');
  const [ruleDescAm, setRuleDescAm] = useState('');
  const [ruleDescEn, setRuleDescEn] = useState('');
  const [ruleDescOm, setRuleDescOm] = useState('');
  const [ruleEnabled, setRuleEnabled] = useState(true);
  const [deletingRule, setDeletingRule] = useState<AchievementRule | null>(null);

  useEffect(() => {
    apiFetch('/api/v1/admin/certificates')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setCertificates(data.certificates || []);
          setTemplates(data.templates || []);
        }
      })
      .catch(() => {});

    apiFetch('/api/v1/admin/achievement-rules')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setRules(data.rules || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/admin/achievements/stats')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setStudentStats(data.studentStats || []);
      })
      .catch(() => {});
  }, [refreshTimestamp]);

  const handleExportCertificatesCsv = async () => {
    try {
      const res = await apiFetch('/api/v1/admin/certificates/export');
      if (!res.ok) {
        showToast('Failed to export certificates CSV', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'st_michael_certificates.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(
        pickLang(lang, 'የምስክር ወረቀቶች CSV ወርዷል!', 'Certificates CSV exported!', 'CSVn waraqaa ragaa baafameera!'),
        'success'
      );
    } catch {
      showToast('Export failed', 'error');
    }
  };

  const handleConfirmRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokingCert) return;
    try {
      const res = await apiFetch(`/api/v1/admin/certificates/${revokingCert.id}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: revokeReason }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(
          pickLang(lang, 'የምስክር ወረቀቱ ተሰርዟል', 'Certificate revoked', 'Waraqaan ragaa haqameera'),
          'info'
        );
        setRevokingCert(null);
        triggerRefresh();
      } else {
        showToast(data.message || 'Revoke failed', 'error');
      }
    } catch {
      showToast('Revoke failed', 'error');
    }
  };

  const handleRestoreCert = async (certId: string) => {
    try {
      const res = await apiFetch(`/api/v1/admin/certificates/${certId}/restore`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        showToast(
          pickLang(lang, 'የምስክር ወረቀቱ ዳግም ጸድቋል!', 'Certificate restored!', 'Waraqaan ragaa deebifameera!'),
          'success'
        );
        triggerRefresh();
      }
    } catch {
      showToast('Restore failed', 'error');
    }
  };

  // Template Modal Handlers
  const openCreateTpl = () => {
    setEditingTpl(null);
    setTplName('');
    setTplNameAm('');
    setTplNameOm('');
    setTplPrimaryColor('#8B1E1E');
    setTplAccentColor('#C9A646');
    setTplIsDefault(false);
    setShowTplModal(true);
  };

  const openEditTpl = (tpl: CertificateTemplate) => {
    setEditingTpl(tpl);
    setTplName(tpl.name);
    setTplNameAm(tpl.nameAm);
    setTplNameOm(tpl.nameOm);
    setTplSchoolAm(tpl.schoolNameAm);
    setTplSchoolEn(tpl.schoolNameEn);
    setTplSchoolOm(tpl.schoolNameOm);
    setTplHeaderAm(tpl.headerTitleAm);
    setTplHeaderEn(tpl.headerTitleEn);
    setTplHeaderOm(tpl.headerTitleOm);
    setTplBodyAm(tpl.bodyStatementAm);
    setTplBodyEn(tpl.bodyStatementEn);
    setTplBodyOm(tpl.bodyStatementOm);
    setTplSigLeftAm(tpl.signatoryLeftTitleAm);
    setTplSigLeftEn(tpl.signatoryLeftTitleEn);
    setTplSigLeftOm(tpl.signatoryLeftTitleOm);
    setTplSigRightAm(tpl.signatoryRightTitleAm);
    setTplSigRightEn(tpl.signatoryRightTitleEn);
    setTplSigRightOm(tpl.signatoryRightTitleOm);
    setTplPrimaryColor(tpl.primaryColor);
    setTplAccentColor(tpl.accentColor);
    setTplIsDefault(tpl.isDefault);
    setShowTplModal(true);
  };

  const handleSaveTpl = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: tplName || tplNameAm,
      nameAm: tplNameAm || tplName,
      nameOm: tplNameOm || tplName || tplNameAm,
      schoolNameAm: tplSchoolAm,
      schoolNameEn: tplSchoolEn,
      schoolNameOm: tplSchoolOm,
      headerTitleAm: tplHeaderAm,
      headerTitleEn: tplHeaderEn,
      headerTitleOm: tplHeaderOm,
      bodyStatementAm: tplBodyAm,
      bodyStatementEn: tplBodyEn,
      bodyStatementOm: tplBodyOm,
      signatoryLeftTitleAm: tplSigLeftAm,
      signatoryLeftTitleEn: tplSigLeftEn,
      signatoryLeftTitleOm: tplSigLeftOm,
      signatoryRightTitleAm: tplSigRightAm,
      signatoryRightTitleEn: tplSigRightEn,
      signatoryRightTitleOm: tplSigRightOm,
      primaryColor: tplPrimaryColor,
      accentColor: tplAccentColor,
      isDefault: tplIsDefault,
    };

    try {
      const url = editingTpl
        ? `/api/v1/admin/certificate-templates/${editingTpl.id}`
        : '/api/v1/admin/certificate-templates';
      const res = await apiFetch(url, {
        method: editingTpl ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        showToast(editingTpl ? 'Template updated!' : 'Template created!', 'success');
        setShowTplModal(false);
        triggerRefresh();
      } else {
        showToast(data.message || 'Save failed', 'error');
      }
    } catch {
      showToast('Failed to save template', 'error');
    }
  };

  const handleSetDefaultTpl = async (tplId: string) => {
    try {
      const res = await apiFetch(`/api/v1/admin/certificate-templates/${tplId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isDefault: true }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Default template updated!', 'success');
        triggerRefresh();
      }
    } catch {
      showToast('Update failed', 'error');
    }
  };

  const handleDeleteTpl = async () => {
    if (!deletingTpl) return;
    try {
      const res = await apiFetch(`/api/v1/admin/certificate-templates/${deletingTpl.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        showToast('Template deleted', 'info');
        setDeletingTpl(null);
        triggerRefresh();
      } else {
        showToast(data.message || 'Delete failed', 'error');
      }
    } catch {
      showToast('Delete failed', 'error');
    }
  };

  // Rule Modal Handlers
  const openCreateRule = () => {
    setEditingRule(null);
    setRuleCode('');
    setRuleCategory('COURSE');
    setRuleThreshold(1);
    setRuleTier('BRONZE');
    setRuleIcon('AWARD');
    setRuleTitleAm('');
    setRuleTitleEn('');
    setRuleTitleOm('');
    setRuleDescAm('');
    setRuleDescEn('');
    setRuleDescOm('');
    setRuleEnabled(true);
    setShowRuleModal(true);
  };

  const openEditRule = (rule: AchievementRule) => {
    setEditingRule(rule);
    setRuleCode(rule.code);
    setRuleCategory(rule.category);
    setRuleThreshold(rule.threshold);
    setRuleTier(rule.tier);
    setRuleIcon(rule.badgeIcon);
    setRuleTitleAm(rule.titleAm);
    setRuleTitleEn(rule.title);
    setRuleTitleOm(rule.titleOm);
    setRuleDescAm(rule.descriptionAm);
    setRuleDescEn(rule.description);
    setRuleDescOm(rule.descriptionOm);
    setRuleEnabled(rule.isEnabled);
    setShowRuleModal(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      code: ruleCode || undefined,
      category: ruleCategory,
      threshold: Number(ruleThreshold) || 1,
      tier: ruleTier,
      badgeIcon: ruleIcon,
      title: ruleTitleEn || ruleTitleAm,
      titleAm: ruleTitleAm || ruleTitleEn,
      titleOm: ruleTitleOm || ruleTitleEn || ruleTitleAm,
      description: ruleDescEn || ruleDescAm,
      descriptionAm: ruleDescAm || ruleDescEn,
      descriptionOm: ruleDescOm || ruleDescEn || ruleDescAm,
      isEnabled: ruleEnabled,
    };

    try {
      const url = editingRule
        ? `/api/v1/admin/achievement-rules/${editingRule.id}`
        : '/api/v1/admin/achievement-rules';
      const res = await apiFetch(url, {
        method: editingRule ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        showToast(editingRule ? 'Achievement rule updated!' : 'Achievement rule created!', 'success');
        setShowRuleModal(false);
        triggerRefresh();
      } else {
        showToast(data.message || 'Failed to save rule', 'error');
      }
    } catch {
      showToast('Failed to save rule', 'error');
    }
  };

  const handleToggleRuleEnabled = async (rule: AchievementRule) => {
    try {
      const res = await apiFetch(`/api/v1/admin/achievement-rules/${rule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isEnabled: !rule.isEnabled }),
      });
      const data = await res.json();
      if (data.success) triggerRefresh();
    } catch {
      showToast('Failed to update rule', 'error');
    }
  };

  const handleDeleteRule = async () => {
    if (!deletingRule) return;
    try {
      const res = await apiFetch(`/api/v1/admin/achievement-rules/${deletingRule.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        showToast('Achievement rule deleted', 'info');
        setDeletingRule(null);
        triggerRefresh();
      } else {
        showToast(data.message || 'Delete failed', 'error');
      }
    } catch {
      showToast('Delete failed', 'error');
    }
  };

  const filteredCertificates = certificates.filter((c) => {
    const q = certSearch.toLowerCase();
    const matchesSearch =
      c.certificateCode.toLowerCase().includes(q) ||
      c.studentName.toLowerCase().includes(q) ||
      (c.baptismalName || '').toLowerCase().includes(q) ||
      c.courseTitle.toLowerCase().includes(q) ||
      c.courseTitleAm.toLowerCase().includes(q);
    const matchesStatus = certStatusFilter === 'ALL' || c.status === certStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const findTemplateForCert = (cert: IssuedCertificate): CertificateTemplate | null => {
    return (
      templates.find((tpl) => tpl.id === cert.templateId) ||
      templates.find((tpl) => tpl.isDefault) ||
      templates[0] ||
      null
    );
  };

  return (
    <section className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-6 shadow-sm">
      {/* Header + Sub-tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-[#9C761B] dark:text-[#C9A646]" />
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.adminCertificatesTab}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#090F1C] rounded-xl border border-slate-200 dark:border-slate-800">
          {(
            [
              { id: 'issued', label: t.issuedCertificatesSubtab },
              { id: 'templates', label: t.certificateTemplatesSubtab },
              { id: 'rules', label: t.achievementRulesSubtab },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                subTab === item.id
                  ? 'bg-[#C9A646] text-[#0C1425]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* SUBTAB 1: ISSUED CERTIFICATES REGISTRY */}
      {subTab === 'issued' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  placeholder={t.search}
                  value={certSearch}
                  onChange={(e) => setCertSearch(e.target.value)}
                  className="w-full min-h-[40px] bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#C9A646]"
                />
              </div>

              <select
                value={certStatusFilter}
                onChange={(e) => setCertStatusFilter(e.target.value as any)}
                className="min-h-[40px] bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#C9A646]"
              >
                <option value="ALL">{t.all}</option>
                <option value="VALID">{t.certStatusValid}</option>
                <option value="REVOKED">{t.certStatusRevoked}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportCertificatesCsv}
              className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-[#0C1425] dark:bg-[#16243F] hover:bg-slate-800 text-white dark:text-amber-200 border border-[#C9A646]/30 flex items-center gap-1.5 cursor-pointer self-start md:self-auto"
            >
              <Download className="w-4 h-4" />
              <span>{t.exportCertificatesCsv}</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#121E36] text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3.5 font-semibold">{t.verificationIdLabel}</th>
                  <th className="p-3.5 font-semibold">{t.secularName}</th>
                  <th className="p-3.5 font-semibold">{t.navCourses}</th>
                  <th className="p-3.5 font-semibold">{t.gradeLabel}</th>
                  <th className="p-3.5 font-semibold">{t.status}</th>
                  <th className="p-3.5 font-semibold text-right">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredCertificates.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500 dark:text-slate-400">
                      {t.empty}
                    </td>
                  </tr>
                ) : (
                  filteredCertificates.map((cert) => {
                    const tpl = findTemplateForCert(cert);
                    return (
                      <tr key={cert.id} className="hover:bg-slate-50 dark:hover:bg-[#121E36]/30">
                        <td className="p-3.5 font-mono tabular-nums text-[#9C761B] dark:text-amber-300 font-semibold">
                          {cert.certificateCode}
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-normal">
                            {cert.completionDate}
                          </span>
                        </td>
                        <td className="p-3.5">
                          <span className="font-bold text-slate-900 dark:text-white block">{cert.studentName}</span>
                          {cert.baptismalName && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">{cert.baptismalName}</span>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-700 dark:text-slate-200">
                          {pickLang(lang, cert.courseTitleAm, cert.courseTitle, cert.courseTitleOm)}
                        </td>
                        <td className="p-3.5 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {cert.gradeLabel}
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded border text-[11px] font-semibold ${
                              cert.status === 'VALID'
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                                : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-500/40'
                            }`}
                          >
                            {cert.status === 'VALID' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <ShieldAlert className="w-3 h-3" />
                            )}
                            <span>
                              {cert.status === 'VALID' ? t.certStatusValid : t.certStatusRevoked}
                            </span>
                          </span>
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            {tpl && (
                              <button
                                type="button"
                                onClick={() => setPreviewTarget({ cert, template: tpl })}
                                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#16243F] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-amber-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1 cursor-pointer"
                                title={t.previewDownloadPdf}
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>PDF</span>
                              </button>
                            )}
                            {cert.status === 'VALID' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setRevokingCert(cert);
                                  setRevokeReason('Administrative review / Academic correction');
                                }}
                                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 border border-rose-500/40 cursor-pointer"
                              >
                                {t.revokeCertificate}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRestoreCert(cert.id)}
                                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>{t.restoreCertificate}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 2: CERTIFICATE TEMPLATES CRUD */}
      {subTab === 'templates' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openCreateTpl}
              className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.createTemplate}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="p-5 rounded-2xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Palette className="w-4 h-4 text-[#9C761B] dark:text-[#C9A646]" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {pickLang(lang, tpl.nameAm, tpl.name, tpl.nameOm)}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {pickLang(lang, tpl.headerTitleAm, tpl.headerTitleEn, tpl.headerTitleOm)}
                    </p>
                  </div>
                  {tpl.isDefault && (
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded bg-[#C9A646]/20 text-[#9C761B] dark:text-[#C9A646] border border-[#C9A646]/40 shrink-0">
                      {t.defaultTemplateTag}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs font-mono text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-4 h-4 rounded border border-slate-300 dark:border-white/20"
                      style={{ backgroundColor: tpl.primaryColor }}
                    />
                    {tpl.primaryColor}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-4 h-4 rounded border border-slate-300 dark:border-white/20"
                      style={{ backgroundColor: tpl.accentColor }}
                    />
                    {tpl.accentColor}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  {!tpl.isDefault ? (
                    <button
                      type="button"
                      onClick={() => handleSetDefaultTpl(tpl.id)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#0C1425] dark:bg-[#16243F] hover:bg-[#C9A646] text-white dark:text-amber-200 hover:text-[#0C1425] border border-[#C9A646]/30 cursor-pointer"
                    >
                      {t.setDefaultTemplate}
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500">{t.defaultTemplateTag}</span>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditTpl(tpl)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-amber-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>{t.edit}</span>
                    </button>
                    {!tpl.isDefault && templates.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setDeletingTpl(tpl)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900 text-rose-600 dark:text-rose-300 cursor-pointer"
                        aria-label={t.delete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUBTAB 3: ACHIEVEMENT RULES CRUD & STUDENT LEADERBOARD */}
      {subTab === 'rules' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t.achievementRulesSubtab} ({rules.length})
              </h3>
              <button
                type="button"
                onClick={openCreateRule}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.createRule}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {rules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-mono text-[#9C761B] dark:text-amber-300">
                        {rule.code} · {rule.category} · {rule.tier}
                      </p>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                        {pickLang(lang, rule.titleAm, rule.title, rule.titleOm)}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {pickLang(lang, rule.descriptionAm, rule.description, rule.descriptionOm)}
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-bold px-2.5 py-1 rounded bg-white dark:bg-[#121E36] border border-slate-200 dark:border-slate-700 text-[#9C761B] dark:text-amber-200 shrink-0">
                      ≥ {rule.threshold}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleToggleRuleEnabled(rule)}
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                        rule.isEnabled
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {rule.isEnabled ? t.active : 'Disabled'}
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditRule(rule)}
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-amber-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>{t.edit}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingRule(rule)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900 text-rose-600 dark:text-rose-300 cursor-pointer"
                        aria-label={t.delete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Student Achievement & Completion Leaderboard */}
          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.studentLeaderboard}</h3>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#121E36] text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3.5 font-semibold">{t.secularName}</th>
                    <th className="p-3.5 font-semibold">{t.earnedBadges}</th>
                    <th className="p-3.5 font-semibold">{t.certStatusValid}</th>
                    <th className="p-3.5 font-semibold">{t.completedCoursesCount}</th>
                    <th className="p-3.5 font-semibold">{t.memorizedSongsCount}</th>
                    <th className="p-3.5 font-semibold">{t.attendanceMilestonesCount}</th>
                    <th className="p-3.5 font-semibold">{t.learningStreakLabel}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {studentStats.map((row) => (
                    <tr key={row.studentId} className="hover:bg-slate-50 dark:hover:bg-[#121E36]/30">
                      <td className="p-3.5">
                        <span className="font-bold text-slate-900 dark:text-white block">{row.name}</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.baptismalName || '—'} · {row.cohort}
                        </span>
                      </td>
                      <td className="p-3.5 font-mono tabular-nums font-bold text-[#9C761B] dark:text-[#C9A646]">
                        {row.earnedBadgesCount}
                      </td>
                      <td className="p-3.5 font-mono tabular-nums text-emerald-600 dark:text-emerald-300">
                        {row.validCertificatesCount}
                      </td>
                      <td className="p-3.5 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {row.completedCourses}
                      </td>
                      <td className="p-3.5 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {row.memorizedMezmurs}
                      </td>
                      <td className="p-3.5 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {row.attendanceMilestones}
                      </td>
                      <td className="p-3.5 font-mono tabular-nums text-[#9C761B] dark:text-amber-300">
                        {row.currentStreak} / {row.longestStreak} {t.daysUnit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* REVOKE CERTIFICATE MODAL */}
      {revokingCert && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
        >
          <form
            onSubmit={handleConfirmRevoke}
            className="bg-[#0F182B] border border-rose-500/40 rounded-3xl max-w-md w-full p-6 space-y-4 text-xs text-slate-100 shadow-2xl"
          >
            <h3 className="text-base font-bold text-rose-300">{t.revokeCertificate}</h3>
            <p className="font-mono text-slate-300">
              {revokingCert.certificateCode} · {revokingCert.studentName}
            </p>
            <div>
              <label className="block text-slate-300 font-medium mb-1">
                {t.revokeReasonPrompt}
              </label>
              <textarea
                rows={3}
                required
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                className="w-full bg-[#121E36] border border-slate-700 rounded-xl p-3 text-white focus:outline-none focus:border-rose-400"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRevokingCert(null)}
                className="min-h-[40px] px-4 py-2 text-slate-400 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 py-2 rounded-xl font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                {t.revokeCertificate}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TEMPLATE CREATE / EDIT MODAL */}
      {showTplModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
        >
          <div className="bg-[#0F182B] border border-[#C9A646]/40 rounded-3xl max-w-2xl w-full p-6 space-y-4 text-xs text-slate-100 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                {editingTpl ? t.edit : t.createTemplate}
              </h3>
              <button
                type="button"
                onClick={() => setShowTplModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTpl} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Template Name (EN) *"
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                />
                <input
                  type="text"
                  required
                  placeholder="Template Name (AM) *"
                  value={tplNameAm}
                  onChange={(e) => setTplNameAm(e.target.value)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                />
                <input
                  type="text"
                  placeholder="Template Name (OM)"
                  value={tplNameOm}
                  onChange={(e) => setTplNameOm(e.target.value)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Header Title (AM)"
                  value={tplHeaderAm}
                  onChange={(e) => setTplHeaderAm(e.target.value)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                />
                <input
                  type="text"
                  required
                  placeholder="Header Title (EN)"
                  value={tplHeaderEn}
                  onChange={(e) => setTplHeaderEn(e.target.value)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                />
                <input
                  type="text"
                  placeholder="Header Title (OM)"
                  value={tplHeaderOm}
                  onChange={(e) => setTplHeaderOm(e.target.value)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                />
              </div>

              <textarea
                rows={2}
                placeholder="Body Statement (AM)"
                value={tplBodyAm}
                onChange={(e) => setTplBodyAm(e.target.value)}
                className="w-full bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
              />
              <textarea
                rows={2}
                placeholder="Body Statement (EN)"
                value={tplBodyEn}
                onChange={(e) => setTplBodyEn(e.target.value)}
                className="w-full bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
              />
              <textarea
                rows={2}
                placeholder="Body Statement (OM)"
                value={tplBodyOm}
                onChange={(e) => setTplBodyOm(e.target.value)}
                className="w-full bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-center">
                <label className="flex items-center gap-2 bg-[#121E36] border border-slate-700 rounded-xl p-2.5">
                  <input
                    type="color"
                    value={tplPrimaryColor}
                    onChange={(e) => setTplPrimaryColor(e.target.value)}
                    className="w-7 h-7 bg-transparent border-0 cursor-pointer"
                  />
                  <span>Primary Color</span>
                </label>
                <label className="flex items-center gap-2 bg-[#121E36] border border-slate-700 rounded-xl p-2.5">
                  <input
                    type="color"
                    value={tplAccentColor}
                    onChange={(e) => setTplAccentColor(e.target.value)}
                    className="w-7 h-7 bg-transparent border-0 cursor-pointer"
                  />
                  <span>Accent Color</span>
                </label>
                <label className="flex items-center gap-2 bg-[#121E36] border border-slate-700 rounded-xl p-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tplIsDefault}
                    onChange={(e) => setTplIsDefault(e.target.checked)}
                    className="accent-[#C9A646]"
                  />
                  <span>{t.setDefaultTemplate}</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowTplModal(false)}
                  className="min-h-[40px] px-4 py-2 text-slate-400 cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 rounded-xl font-bold bg-[#C9A646] text-[#0C1425] cursor-pointer"
                >
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingTpl && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
        >
          <div className="bg-[#0F182B] border border-rose-500/40 rounded-3xl max-w-sm w-full p-6 space-y-4 text-xs text-slate-100">
            <h3 className="text-base font-bold text-rose-300">{t.delete}?</h3>
            <p>{deletingTpl.name}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingTpl(null)}
                className="min-h-[40px] px-4 py-2 text-slate-400 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleDeleteTpl}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 text-white font-bold cursor-pointer"
              >
                {t.delete}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ACHIEVEMENT RULE CREATE / EDIT MODAL */}
      {showRuleModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
        >
          <div className="bg-[#0F182B] border border-[#C9A646]/40 rounded-3xl max-w-xl w-full p-6 space-y-4 text-xs text-slate-100 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                {editingRule ? t.edit : t.createRule}
              </h3>
              <button
                type="button"
                onClick={() => setShowRuleModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRule} className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  placeholder="Rule Code"
                  value={ruleCode}
                  onChange={(e) => setRuleCode(e.target.value)}
                  disabled={Boolean(editingRule)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white font-mono disabled:opacity-60"
                />
                <select
                  value={ruleCategory}
                  onChange={(e) => setRuleCategory(e.target.value as AchievementCategory)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                >
                  <option value="COURSE">COURSE</option>
                  <option value="MEZMUR">MEZMUR</option>
                  <option value="ATTENDANCE">ATTENDANCE</option>
                  <option value="STREAK">STREAK</option>
                </select>
                <input
                  type="number"
                  min={1}
                  required
                  placeholder={t.thresholdLabel}
                  value={ruleThreshold}
                  onChange={(e) => setRuleThreshold(Number(e.target.value))}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white font-mono"
                />
                <select
                  value={ruleTier}
                  onChange={(e) => setRuleTier(e.target.value as AchievementTier)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                >
                  <option value="BRONZE">BRONZE</option>
                  <option value="SILVER">SILVER</option>
                  <option value="GOLD">GOLD</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={ruleIcon}
                  onChange={(e) => setRuleIcon(e.target.value as AchievementBadgeIcon)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                >
                  <option value="AWARD">AWARD</option>
                  <option value="GRADUATION">GRADUATION</option>
                  <option value="MUSIC">MUSIC</option>
                  <option value="CALENDAR">CALENDAR</option>
                  <option value="FLAME">FLAME</option>
                  <option value="BOOK">BOOK</option>
                </select>
                <label className="flex items-center gap-2 bg-[#121E36] border border-slate-700 rounded-xl p-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ruleEnabled}
                    onChange={(e) => setRuleEnabled(e.target.checked)}
                    className="accent-[#C9A646]"
                  />
                  <span>{t.active}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Title (AM) *"
                  value={ruleTitleAm}
                  onChange={(e) => setRuleTitleAm(e.target.value)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                />
                <input
                  type="text"
                  required
                  placeholder="Title (EN) *"
                  value={ruleTitleEn}
                  onChange={(e) => setRuleTitleEn(e.target.value)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                />
                <input
                  type="text"
                  placeholder="Title (OM)"
                  value={ruleTitleOm}
                  onChange={(e) => setRuleTitleOm(e.target.value)}
                  className="bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
                />
              </div>

              <input
                type="text"
                placeholder="Description (AM)"
                value={ruleDescAm}
                onChange={(e) => setRuleDescAm(e.target.value)}
                className="w-full bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
              />
              <input
                type="text"
                placeholder="Description (EN)"
                value={ruleDescEn}
                onChange={(e) => setRuleDescEn(e.target.value)}
                className="w-full bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
              />
              <input
                type="text"
                placeholder="Description (OM)"
                value={ruleDescOm}
                onChange={(e) => setRuleDescOm(e.target.value)}
                className="w-full bg-[#121E36] border border-slate-700 rounded-xl p-2.5 text-white"
              />

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRuleModal(false)}
                  className="min-h-[40px] px-4 py-2 text-slate-400 cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 rounded-xl font-bold bg-[#C9A646] text-[#0C1425] cursor-pointer"
                >
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingRule && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
        >
          <div className="bg-[#0F182B] border border-rose-500/40 rounded-3xl max-w-sm w-full p-6 space-y-4 text-xs text-slate-100">
            <h3 className="text-base font-bold text-rose-300">{t.delete}?</h3>
            <p>
              {deletingRule.title} ({deletingRule.code})
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingRule(null)}
                className="min-h-[40px] px-4 py-2 text-slate-400 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleDeleteRule}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 text-white font-bold cursor-pointer"
              >
                {t.delete}
              </button>
            </div>
          </div>
        </div>
      )}

      {previewTarget && (
        <CertificatePreviewModal
          certificate={previewTarget.cert}
          template={previewTarget.template}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </section>
  );
};
