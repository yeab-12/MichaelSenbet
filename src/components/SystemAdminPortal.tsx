import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Database,
  Download,
  Edit2,
  FileCode2,
  Globe,
  GraduationCap,
  HeartHandshake,
  Inbox,
  LayoutDashboard,
  Lock,
  Megaphone,
  Plus,
  RotateCcw,
  Search,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import {
  AiConfig,
  AiUsageLog,
  AiUserUsage,
  Announcement,
  AuditLog,
  ContactMessage,
  DailyVerse,
  DataRequestRecord,
  PlatformStats,
  RolePermissionMatrix,
  SchoolEvent,
  SchoolSettings,
  SiteContent,
  SiteFaqItem,
  SiteGalleryItem,
  User,
  UserRole,
} from '../types.ts';
import { pickLang } from '../i18n/translations.ts';
import { apiFetch, fileToBase64 } from '../utils/authFetch.ts';
import { formatDualDateText } from '../utils/ethiopianCalendar.ts';
import { PortalNavItem, PortalShell } from './PortalShell.tsx';
import { AdminCertificatesSection } from './AdminCertificatesSection.tsx';
import { GlobalSearchModal } from './student/GlobalSearchModal.tsx';

interface PendingRegistrationUser extends User {
  possibleDuplicates?: { id: string; name: string; email: string; status: string }[];
}

interface HealthObservability {
  status: string;
  timestamp: string;
  uptimeSeconds: number;
  storage?: {
    mode: string;
    projectId?: string;
    databaseId?: string;
    hydratedFromFirestore?: boolean;
    lastError?: string | null;
  };
  emailProvider?: string;
  maintenanceMode?: boolean;
  geminiConfigured?: boolean;
}

const VALID_PAGES = new Set([
  'overview',
  'pending',
  'users',
  'permissions',
  'announcements',
  'events',
  'cms',
  'inbox',
  'certificates',
  'ai',
  'audit',
  'backup',
]);

export const SystemAdminPortal: React.FC = () => {
  const { lang, t, showToast, refreshTimestamp, triggerRefresh, portalPage, setPortalPage } = useApp();

  const activePage = VALID_PAGES.has(portalPage) ? portalPage : 'overview';

  const [searchOpen, setSearchOpen] = useState(false);

  // Core data
  const [stats, setStats] = useState<
    (PlatformStats & { openContactMessages?: number; openDataRequests?: number }) | null
  >(null);
  const [health, setHealth] = useState<HealthObservability | null>(null);
  const [pendingUsers, setPendingUsers] = useState<PendingRegistrationUser[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [permissions, setPermissions] = useState<Record<UserRole, RolePermissionMatrix> | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [dailyVerses, setDailyVerses] = useState<DailyVerse[]>([]);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(null);
  const [siteContent, setSiteContent] = useState<SiteContent | null>(null);
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const [dataRequests, setDataRequests] = useState<DataRequestRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // AI governance state
  const [aiConfig, setAiConfig] = useState<AiConfig>({
    enabled: true,
    dailyLimitPerStudent: 25,
    monthlyGlobalLimit: 2000,
    allowQuizPrep: true,
    allowBibleExplanation: true,
    maxContextLessons: 12,
    retentionDays: 90,
    updatedAt: '',
    updatedBy: '',
  });
  const [aiMonthlyUsed, setAiMonthlyUsed] = useState(0);
  const [aiMonthlyMonth, setAiMonthlyMonth] = useState('');
  const [aiUsersUsage, setAiUsersUsage] = useState<AiUserUsage[]>([]);
  const [aiUsageLogs, setAiUsageLogs] = useState<AiUsageLog[]>([]);
  const [uncertainLogs, setUncertainLogs] = useState<AiUsageLog[]>([]);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  // Pending bulk & reject modal
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [rejectingUserId, setRejectingUserId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('መረጃው አልተሟላም (Incomplete information)');
  const [bulkRejectModalOpen, setBulkRejectModalOpen] = useState(false);

  // Users search/filter + promotion + modals
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [targetCohort, setTargetCohort] = useState('ክፍል ፲፩ (Grade 11)');

  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newBaptismalName, setNewBaptismalName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('StMichael@2026');
  const [newRole, setNewRole] = useState<UserRole>('STUDENT');
  const [newStatus, setNewStatus] = useState<'ACTIVE' | 'PENDING_APPROVAL'>('ACTIVE');
  const [newCohort, setNewCohort] = useState('ክፍል ፲ (Grade 10)');
  const [newPhone, setNewPhone] = useState('');
  const [newSpiritualFather, setNewSpiritualFather] = useState('');
  const [newCanViewPastoral, setNewCanViewPastoral] = useState(false);

  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editBaptismalName, setEditBaptismalName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('STUDENT');
  const [editStatus, setEditStatus] = useState<'ACTIVE' | 'PENDING_APPROVAL' | 'REJECTED'>('ACTIVE');
  const [editCohort, setEditCohort] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editSpiritualFather, setEditSpiritualFather] = useState('');
  const [editCanViewPastoral, setEditCanViewPastoral] = useState(false);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);

  // Announcements modal
  const [showAnnModal, setShowAnnModal] = useState(false);
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [annTitleAm, setAnnTitleAm] = useState('');
  const [annTitleEn, setAnnTitleEn] = useState('');
  const [annTitleOm, setAnnTitleOm] = useState('');
  const [annBodyAm, setAnnBodyAm] = useState('');
  const [annBodyEn, setAnnBodyEn] = useState('');
  const [annBodyOm, setAnnBodyOm] = useState('');
  const [annCategory, setAnnCategory] = useState<'EVENT' | 'EXAM' | 'GENERAL' | 'FEAST'>('GENERAL');
  const [annDate, setAnnDate] = useState(new Date().toISOString().split('T')[0]);
  const [annIsPinned, setAnnIsPinned] = useState(false);
  const [annPublishAt, setAnnPublishAt] = useState('');
  const [annExpiresAt, setAnnExpiresAt] = useState('');
  const [annTargetRoles, setAnnTargetRoles] = useState<UserRole[]>([]);
  const [annToDelete, setAnnToDelete] = useState<Announcement | null>(null);

  // Events & Daily Verse forms
  const [evTitleAm, setEvTitleAm] = useState('');
  const [evTitleEn, setEvTitleEn] = useState('');
  const [evTitleOm, setEvTitleOm] = useState('');
  const [evDescEn, setEvDescEn] = useState('');
  const [evDate, setEvDate] = useState(new Date().toISOString().split('T')[0]);
  const [evStart, setEvStart] = useState('09:00');
  const [evEnd, setEvEnd] = useState('11:30');
  const [evLocation, setEvLocation] = useState('ቅዱስ ሚካኤል አዳራሽ (Main Hall)');
  const [evCategory, setEvCategory] = useState<SchoolEvent['category']>('FEAST');
  const [evPublic, setEvPublic] = useState(true);

  const [dvRefAm, setDvRefAm] = useState('');
  const [dvRefEn, setDvRefEn] = useState('');
  const [dvRefOm, setDvRefOm] = useState('');
  const [dvTextAm, setDvTextAm] = useState('');
  const [dvTextEn, setDvTextEn] = useState('');
  const [dvTextOm, setDvTextOm] = useState('');
  const [dvDate, setDvDate] = useState(new Date().toISOString().split('T')[0]);

  // CMS & FAQ/Gallery drafts
  const [newFaqQAm, setNewFaqQAm] = useState('');
  const [newFaqQEn, setNewFaqQEn] = useState('');
  const [newFaqQOm, setNewFaqQOm] = useState('');
  const [newFaqAAm, setNewFaqAAm] = useState('');
  const [newFaqAEn, setNewFaqAEn] = useState('');
  const [newFaqAOm, setNewFaqAOm] = useState('');

  const [newGalTitleAm, setNewGalTitleAm] = useState('');
  const [newGalTitleEn, setNewGalTitleEn] = useState('');
  const [newGalTitleOm, setNewGalTitleOm] = useState('');
  const [newGalUrl, setNewGalUrl] = useState('');
  const [newGalCategory, setNewGalCategory] = useState('FEAST');
  const [uploadingAsset, setUploadingAsset] = useState(false);

  // Inbox notes
  const [msgNotes, setMsgNotes] = useState<Record<string, string>>({});
  const [drNotes, setDrNotes] = useState<Record<string, string>>({});

  // Audit logs filter
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('');

  // Backup / Restore
  const [restoreJsonText, setRestoreJsonText] = useState('');
  const [restoreConfirmPhrase, setRestoreConfirmPhrase] = useState('');
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    apiFetch('/api/v1/admin/diagnostics')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setHealth(d);
      })
      .catch(() => {});

    apiFetch('/api/v1/stats')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setStats(d.stats);
      })
      .catch(() => {});

    apiFetch('/api/v1/registrations/pending')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setPendingUsers(d.pending || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/users')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setAllUsers(d.users || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/admin/permissions')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setPermissions(d.permissions);
      })
      .catch(() => {});

    apiFetch('/api/v1/announcements')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setAnnouncements(d.announcements || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/events')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setEvents(d.events || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/daily-verses')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setDailyVerses(d.verses || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/school-settings')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.settings) setSchoolSettings(d.settings);
      })
      .catch(() => {});

    apiFetch('/api/v1/site-content')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.siteContent) setSiteContent(d.siteContent);
      })
      .catch(() => {});

    apiFetch('/api/v1/admin/contact-messages')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setContactMessages(d.messages || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/admin/data-requests')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setDataRequests(d.requests || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/audit-logs')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setAuditLogs(d.logs || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/ai/admin/settings')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          if (d.config) setAiConfig(d.config);
          setAiMonthlyUsed(d.monthlyUsed || 0);
          setAiMonthlyMonth(d.monthlyMonth || '');
          setAiUsersUsage(d.usersUsage || []);
          setAiUsageLogs(d.logs || []);
          setUncertainLogs(d.uncertainLogs || []);
        }
      })
      .catch(() => {});
  }, [refreshTimestamp]);

  const navItems: PortalNavItem[] = [
    { id: 'overview', label: pickLang(lang, 'አጠቃላይ እይታ', 'Overview', 'Waligalaa'), icon: <LayoutDashboard className="w-4 h-4" /> },
    {
      id: 'pending',
      label: t.pendingRegistrations,
      icon: <UserCheck className="w-4 h-4" />,
      badge: pendingUsers.length,
    },
    { id: 'users', label: t.userManagement, icon: <Users className="w-4 h-4" /> },
    { id: 'permissions', label: t.permissionsTab, icon: <Lock className="w-4 h-4" /> },
    { id: 'announcements', label: t.announcementsTab, icon: <Megaphone className="w-4 h-4" /> },
    { id: 'events', label: t.navEvents, icon: <Calendar className="w-4 h-4" /> },
    { id: 'cms', label: t.siteCmsTab, icon: <Globe className="w-4 h-4" /> },
    {
      id: 'inbox',
      label: t.contactInboxTab,
      icon: <Inbox className="w-4 h-4" />,
      badge:
        contactMessages.filter((m) => m.status === 'NEW').length +
        dataRequests.filter((d) => d.status === 'PENDING').length,
    },
    { id: 'certificates', label: t.adminCertificatesTab, icon: <Award className="w-4 h-4" /> },
    {
      id: 'ai',
      label: t.aiAdminTab,
      icon: <Sparkles className="w-4 h-4" />,
      badge: uncertainLogs.filter((l) => !l.reviewedByAdmin).length,
    },
    { id: 'audit', label: t.auditLogs, icon: <Activity className="w-4 h-4" /> },
    { id: 'backup', label: t.backupRestoreTab, icon: <Database className="w-4 h-4" /> },
  ];

  const handleUploadAsset = async (file: File, onUrl: (url: string) => void) => {
    setUploadingAsset(true);
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await apiFetch('/api/v1/files/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'image/png',
          dataBase64,
          visibility: 'PUBLIC',
        }),
      });
      const data = await res.json();
      if (data.success && data.file?.url) {
        onUrl(data.file.url);
        showToast(pickLang(lang, 'ፋይል ተሰቅሏል', 'Uploaded successfully', 'Ol kaa’ameera'), 'success');
      } else {
        showToast(data.message || 'Upload failed', 'error');
      }
    } catch {
      showToast('Upload error', 'error');
    } finally {
      setUploadingAsset(false);
    }
  };

  // Pending Approvals
  const handleApprove = async (id: string) => {
    const res = await apiFetch(`/api/v1/registrations/${id}/approve`, { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      const msg =
        data.emailConfigured === false
          ? pickLang(
              lang,
              'ምዝገባ ጸድቋል! (የኢሜይል አገልግሎት ስላልተዋቀረ የውስጥ ማሳወቂያ ተፈጥሯል)',
              'Student approved! (Email disabled — in-app notification created)',
              'Mirkanaa’eera! (Imeeliin hin ergamne — beeksisni keessaa uumameera)'
            )
          : pickLang(lang, 'ምዝገባ ጸድቋል!', 'Student approved!', 'Mirkanaa’eera!');
      showToast(msg, 'success');
      setSelectedPendingIds((p) => p.filter((x) => x !== id));
      triggerRefresh();
    } else {
      showToast(data.message || 'Approval failed', 'error');
    }
  };

  const handleReject = async () => {
    if (!rejectingUserId) return;
    const res = await apiFetch(`/api/v1/registrations/${rejectingUserId}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: rejectReason }),
    });
    const data = await res.json();
    if (data.success) {
      const msg =
        data.emailConfigured === false
          ? pickLang(
              lang,
              'ምዝገባ ውድቅ ተደርጓል (የኢሜይል አገልግሎት ስላልተዋቀረ ኢሜይል አልተላከም)',
              'Registration rejected (email delivery disabled)',
              'Kuffifameera (tajaajilli imeelii hin jiru)'
            )
          : pickLang(lang, 'ምዝገባ ውድቅ ተደርጓል', 'Registration rejected', 'Kuffifameera');
      showToast(msg, 'info');
      setRejectingUserId(null);
      triggerRefresh();
    } else {
      showToast(data.message || 'Failed', 'error');
    }
  };

  const handleBulkPending = async (action: 'APPROVE' | 'REJECT') => {
    if (selectedPendingIds.length === 0) return;
    const res = await apiFetch('/api/v1/registrations/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userIds: selectedPendingIds,
        action,
        reason: action === 'REJECT' ? rejectReason : undefined,
      }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(
        pickLang(
          lang,
          `${data.processed} ማመልከቻዎች ተስተናግደዋል`,
          `Processed ${data.processed} registrations`,
          `Galmeewwan ${data.processed} hojjetaman`
        ),
        'success'
      );
      setSelectedPendingIds([]);
      setBulkRejectModalOpen(false);
      triggerRefresh();
    } else {
      showToast(data.message || 'Bulk action failed', 'error');
    }
  };

  // Users CRUD & Cohort promotion
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/v1/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newName,
        baptismalName: newBaptismalName,
        email: newEmail,
        password: newPassword,
        role: newRole,
        status: newStatus,
        cohort: newCohort,
        phone: newPhone,
        spiritualFather: newSpiritualFather,
        canViewPastoralFields: newCanViewPastoral,
      }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(pickLang(lang, 'ተጠቃሚ ተፈጥሯል', 'User created!', 'Fayyadamaan uumameera'), 'success');
      setShowCreateUserModal(false);
      setNewName('');
      setNewBaptismalName('');
      setNewEmail('');
      setNewPhone('');
      setNewSpiritualFather('');
      setNewCanViewPastoral(false);
      triggerRefresh();
    } else {
      showToast(data.message || 'Create failed', 'error');
    }
  };

  const openEditUser = (u: User) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditBaptismalName(u.baptismalName || '');
    setEditRole(u.role);
    setEditStatus(u.status);
    setEditCohort(u.cohort || 'ክፍል ፲ (Grade 10)');
    setEditPhone(u.phone || '');
    setEditSpiritualFather(u.spiritualFather || '');
    setEditCanViewPastoral(Boolean(u.canViewPastoralFields));
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    const res = await apiFetch(`/api/v1/users/${editingUser.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: editName,
        baptismalName: editBaptismalName,
        role: editRole,
        status: editStatus,
        cohort: editCohort,
        phone: editPhone,
        spiritualFather: editSpiritualFather,
        canViewPastoralFields: editCanViewPastoral,
      }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(pickLang(lang, 'ተጠቃሚ ተሻሽሏል', 'User updated', 'Haaromsameera'), 'success');
      setEditingUser(null);
      triggerRefresh();
    } else {
      showToast(data.message || 'Update failed', 'error');
    }
  };

  const handleDeleteUser = async () => {
    if (!deletingUser) return;
    const res = await apiFetch(`/api/v1/users/${deletingUser.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast(pickLang(lang, 'ተጠቃሚ ተሰርዟል', 'User deleted', 'Haqameera'), 'info');
      setDeletingUser(null);
      triggerRefresh();
    } else {
      showToast(data.message || 'Delete failed', 'error');
    }
  };

  const handlePromoteSelected = async () => {
    if (selectedStudentIds.length === 0) return;
    const res = await apiFetch('/api/v1/admin/promote-students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentIds: selectedStudentIds, targetCohort }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(data.message || 'Promoted!', 'success');
      setSelectedStudentIds([]);
      triggerRefresh();
    } else {
      showToast(data.message || 'Promotion failed', 'error');
    }
  };

  // Permission Matrix
  const togglePermissionFlag = async (role: UserRole, key: keyof RolePermissionMatrix) => {
    if (!permissions) return;
    const current = permissions[role];
    const updated = { ...current, [key]: !current[key] };
    setPermissions({ ...permissions, [role]: updated });
    const res = await apiFetch(`/api/v1/admin/permissions/${role}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [key]: updated[key] }),
    });
    const data = await res.json();
    if (data.success) {
      setPermissions(data.permissions);
      showToast(pickLang(lang, 'ፈቃድ ተዘምኗል', 'Permission updated', 'Eeyyamni haaromsameera'), 'success');
    } else {
      showToast(data.message || 'Failed to save permission', 'error');
      triggerRefresh();
    }
  };

  // Announcements
  const openAnnouncementModal = (ann?: Announcement) => {
    if (ann) {
      setEditingAnn(ann);
      setAnnTitleAm(ann.titleAm);
      setAnnTitleEn(ann.title);
      setAnnTitleOm(ann.titleOm || '');
      setAnnBodyAm(ann.bodyAm);
      setAnnBodyEn(ann.body);
      setAnnBodyOm(ann.bodyOm || '');
      setAnnCategory(ann.category);
      setAnnDate(ann.date);
      setAnnIsPinned(Boolean(ann.isPinned));
      setAnnPublishAt(ann.publishAt || '');
      setAnnExpiresAt(ann.expiresAt || '');
      setAnnTargetRoles(ann.targetRoles || []);
    } else {
      setEditingAnn(null);
      setAnnTitleAm('');
      setAnnTitleEn('');
      setAnnTitleOm('');
      setAnnBodyAm('');
      setAnnBodyEn('');
      setAnnBodyOm('');
      setAnnCategory('GENERAL');
      setAnnDate(new Date().toISOString().split('T')[0]);
      setAnnIsPinned(false);
      setAnnPublishAt('');
      setAnnExpiresAt('');
      setAnnTargetRoles([]);
    }
    setShowAnnModal(true);
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: annTitleEn || annTitleAm,
      titleAm: annTitleAm,
      titleOm: annTitleOm || annTitleEn || annTitleAm,
      body: annBodyEn || annBodyAm,
      bodyAm: annBodyAm,
      bodyOm: annBodyOm || annBodyEn || annBodyAm,
      category: annCategory,
      date: annDate,
      isPinned: annIsPinned,
      publishAt: annPublishAt || undefined,
      expiresAt: annExpiresAt || undefined,
      targetRoles: annTargetRoles.length > 0 ? annTargetRoles : undefined,
    };
    const res = editingAnn
      ? await apiFetch(`/api/v1/announcements/${editingAnn.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await apiFetch('/api/v1/announcements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    const data = await res.json();
    if (data.success) {
      showToast(pickLang(lang, 'ማስታወቂያ ተቀምጧል', 'Announcement saved', 'Beeksisni ol kaa’ameera'), 'success');
      setShowAnnModal(false);
      triggerRefresh();
    } else {
      showToast(data.message || 'Save failed', 'error');
    }
  };

  const handleDeleteAnnouncement = async () => {
    if (!annToDelete) return;
    const res = await apiFetch(`/api/v1/announcements/${annToDelete.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast(pickLang(lang, 'ማስታወቂያ ተሰርዟል', 'Announcement deleted', 'Haqameera'), 'info');
      setAnnToDelete(null);
      triggerRefresh();
    }
  };

  // Events & Daily Verse
  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/v1/admin/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: evTitleEn || evTitleAm,
        titleAm: evTitleAm,
        titleOm: evTitleOm || evTitleEn || evTitleAm,
        description: evDescEn,
        descriptionAm: evDescEn,
        descriptionOm: evDescEn,
        eventDate: evDate,
        startTime: evStart,
        endTime: evEnd,
        location: evLocation,
        category: evCategory,
        isPublic: evPublic,
      }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(pickLang(lang, 'መርሃ ግብር ታክሏል', 'Event added', 'Sagantaan dabalameera'), 'success');
      setEvTitleAm('');
      setEvTitleEn('');
      setEvTitleOm('');
      setEvDescEn('');
      triggerRefresh();
    } else {
      showToast(data.message || 'Failed to add event', 'error');
    }
  };

  const handleDeleteEvent = async (id: string) => {
    const res = await apiFetch(`/api/v1/admin/events/${id}`, { method: 'DELETE' });
    if ((await res.json()).success) {
      showToast(pickLang(lang, 'መርሃ ግብር ተሰርዟል', 'Event removed', 'Haqameera'), 'info');
      triggerRefresh();
    }
  };

  const handleAddDailyVerse = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/v1/admin/daily-verses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        referenceAm: dvRefAm,
        reference: dvRefEn || dvRefAm,
        referenceOm: dvRefOm || dvRefEn || dvRefAm,
        textAm: dvTextAm,
        textEn: dvTextEn || dvTextAm,
        textOm: dvTextOm || dvTextEn || dvTextAm,
        activeDate: dvDate,
      }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(pickLang(lang, 'የዕለቱ ቃል ታትሟል', 'Daily verse published', 'Caqasni guyyaa maxxanfameera'), 'success');
      setDvRefAm('');
      setDvRefEn('');
      setDvRefOm('');
      setDvTextAm('');
      setDvTextEn('');
      setDvTextOm('');
      triggerRefresh();
    }
  };

  const handleDeleteDailyVerse = async (id: string) => {
    const res = await apiFetch(`/api/v1/admin/daily-verses/${id}`, { method: 'DELETE' });
    if ((await res.json()).success) triggerRefresh();
  };

  // School Settings & Site CMS
  const handleSaveSchoolSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolSettings) return;
    const res = await apiFetch('/api/v1/admin/school-settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(schoolSettings),
    });
    const data = await res.json();
    if (data.success) {
      setSchoolSettings(data.settings);
      showToast(pickLang(lang, 'ቅንብሮች ተቀምጠዋል', 'School settings saved', 'Qindaa’inni ol kaa’ameera'), 'success');
      triggerRefresh();
    } else {
      showToast(data.message || 'Save failed', 'error');
    }
  };

  const handleSaveSiteContent = async (updated?: SiteContent) => {
    const target = updated || siteContent;
    if (!target) return;
    const res = await apiFetch('/api/v1/admin/site-content', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(target),
    });
    const data = await res.json();
    if (data.success) {
      setSiteContent(data.siteContent);
      showToast(pickLang(lang, 'የድረ-ገጽ ይዘት ተቀምጧል', 'Site CMS updated', 'Qabiyyeen weebsaayitii haaromsameera'), 'success');
      triggerRefresh();
    } else {
      showToast(data.message || 'Save failed', 'error');
    }
  };

  const handleAddFaq = () => {
    if (!siteContent || (!newFaqQEn.trim() && !newFaqQAm.trim())) return;
    const nextFaq: SiteFaqItem = {
      id: `faq-${Date.now()}`,
      questionAm: newFaqQAm || newFaqQEn,
      questionEn: newFaqQEn || newFaqQAm,
      questionOm: newFaqQOm || newFaqQEn || newFaqQAm,
      answerAm: newFaqAAm || newFaqAEn,
      answerEn: newFaqAEn || newFaqAAm,
      answerOm: newFaqAOm || newFaqAEn || newFaqAAm,
      orderIndex: siteContent.faqs.length + 1,
    };
    const next = { ...siteContent, faqs: [...siteContent.faqs, nextFaq] };
    setSiteContent(next);
    setNewFaqQAm('');
    setNewFaqQEn('');
    setNewFaqQOm('');
    setNewFaqAAm('');
    setNewFaqAEn('');
    setNewFaqAOm('');
    handleSaveSiteContent(next);
  };

  const handleAddGalleryItem = () => {
    if (!siteContent || !newGalUrl.trim()) return;
    const nextItem: SiteGalleryItem = {
      id: `gal-${Date.now()}`,
      titleAm: newGalTitleAm || newGalTitleEn || 'Gallery Image',
      titleEn: newGalTitleEn || newGalTitleAm || 'Gallery Image',
      titleOm: newGalTitleOm || newGalTitleEn || 'Fakkii',
      imageUrl: newGalUrl.trim(),
      category: newGalCategory,
    };
    const next = { ...siteContent, gallery: [...siteContent.gallery, nextItem] };
    setSiteContent(next);
    setNewGalTitleAm('');
    setNewGalTitleEn('');
    setNewGalTitleOm('');
    setNewGalUrl('');
    handleSaveSiteContent(next);
  };

  // Contact & Data Requests
  const handleUpdateContact = async (id: string, status: ContactMessage['status']) => {
    const res = await apiFetch(`/api/v1/admin/contact-messages/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, adminNote: msgNotes[id] }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(pickLang(lang, 'ሁኔታ ተዘምኗል', 'Message updated', 'Ergaan haaromsameera'), 'success');
      triggerRefresh();
    }
  };

  const handleResolveDataRequest = async (id: string, status: 'COMPLETED' | 'REJECTED') => {
    const res = await apiFetch(`/api/v1/admin/data-requests/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, adminNote: drNotes[id] }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(pickLang(lang, 'የግላዊነት ጥያቄ ተዘግቷል', 'Privacy request updated', 'Gaaffiin haaromsameera'), 'success');
      triggerRefresh();
    }
  };

  // AI Governance
  const handleSaveAiConfig = async () => {
    const res = await apiFetch('/api/v1/ai/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(aiConfig),
    });
    const data = await res.json();
    if (data.success) {
      showToast(pickLang(lang, 'የAI ቅንብር ተቀምጧል', 'AI settings saved', 'Qindaa’inni AI ol kaa’ameera'), 'success');
      triggerRefresh();
    } else {
      showToast(data.message || 'Save failed', 'error');
    }
  };

  const handleResetAiQuota = async (userId?: string) => {
    const res = await apiFetch('/api/v1/ai/admin/usage/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userId ? { userId } : {}),
    });
    if ((await res.json()).success) {
      showToast(pickLang(lang, 'የAI ኮታ ተሰርዟል', 'AI quota reset', 'Qoodni AI haaromsameera'), 'success');
      triggerRefresh();
    }
  };

  const handleReviewUncertainAi = async (logId: string) => {
    const res = await apiFetch(`/api/v1/ai/admin/logs/${logId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: reviewNotes[logId] || 'Verified against curriculum by admin' }),
    });
    if ((await res.json()).success) {
      showToast(pickLang(lang, 'ተገምግሟል', 'Marked as reviewed', 'Mirkanaa’eera'), 'success');
      triggerRefresh();
    }
  };

  // Backup Restore
  const handleRestoreBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (restoreConfirmPhrase.trim() !== 'RESTORE_STMICHAEL_DATA') {
      showToast('Please enter confirmation phrase: RESTORE_STMICHAEL_DATA', 'error');
      return;
    }
    setRestoring(true);
    try {
      const parsed = JSON.parse(restoreJsonText);
      const res = await apiFetch('/api/v1/admin/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmPhrase: restoreConfirmPhrase.trim(),
          snapshot: parsed,
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Restored!', 'success');
        setRestoreConfirmPhrase('');
        triggerRefresh();
      } else {
        showToast(data.message || 'Restore failed', 'error');
      }
    } catch {
      showToast('Invalid JSON backup file', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const filteredUsers = allUsers.filter((u) => {
    if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.baptismalName || '').toLowerCase().includes(q) ||
      (u.studentCode || '').toLowerCase().includes(q)
    );
  });

  const filteredLogs = auditLogs.filter((l) => {
    if (auditActionFilter && !l.action.includes(auditActionFilter)) return false;
    if (!auditSearch.trim()) return true;
    const q = auditSearch.toLowerCase();
    return (
      l.actorName.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  });

  const activeStudentsForPromotion = allUsers.filter((u) => u.role === 'STUDENT' && u.status === 'ACTIVE');

  return (
    <PortalShell
      portalTitle={t.systemAdminDashboard}
      navItems={navItems}
      activePage={activePage}
      onSelectPage={setPortalPage}
      onOpenSearch={() => setSearchOpen(true)}
      mobileBottomIds={['overview', 'pending', 'users', 'cms']}
    >
      {/* SECTION 1: OVERVIEW & OBSERVABILITY */}
      {activePage === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.totalStudents}</div>
              <div className="text-3xl font-black text-slate-900 dark:text-white mt-1 font-mono tabular-nums">
                {stats?.totalStudents ?? 0}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.pendingCount}</div>
              <div className="text-3xl font-black text-amber-600 dark:text-amber-300 mt-1 font-mono tabular-nums">
                {stats?.pendingRegistrations ?? pendingUsers.length}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.contactInboxTab}</div>
              <div className="text-3xl font-black text-sky-600 dark:text-sky-300 mt-1 font-mono tabular-nums">
                {stats?.openContactMessages ?? contactMessages.filter((m) => m.status === 'NEW').length}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.totalCourses}</div>
              <div className="text-3xl font-black text-emerald-600 dark:text-emerald-300 mt-1 font-mono tabular-nums">
                {stats?.totalCourses ?? 0}
              </div>
            </div>
          </div>

          {/* Health & Service Observability */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Server className="w-5 h-5 text-[#C9A646]" />
                <span>{pickLang(lang, 'የስርዓት ጤናና የአገልግሎት ሁኔታ', 'System Health & Observability', 'Haala Fayyaa Sirnaa')}</span>
              </h2>
              <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                {health?.status?.toUpperCase() || 'OK'} · {health?.uptimeSeconds ?? 0}s
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-slate-500 dark:text-slate-400 font-semibold">Firestore Authoritative Storage</div>
                <div className="font-bold text-slate-900 dark:text-white font-mono">
                  {health?.storage?.mode || 'memory-fallback'}
                </div>
                {health?.storage?.projectId && (
                  <div className="text-[11px] text-slate-500 font-mono truncate">
                    Project: {health.storage.projectId}
                  </div>
                )}
                {health?.storage?.lastError && (
                  <div className="text-[11px] text-amber-600 dark:text-amber-300 truncate" title={health.storage.lastError}>
                    {health.storage.lastError}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-slate-500 dark:text-slate-400 font-semibold">Email & Gemini AI Status</div>
                <div className="font-bold text-slate-900 dark:text-white">
                  Email: <span className="font-mono">{health?.emailProvider || 'console'}</span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Gemini Key: {health?.geminiConfigured ? 'Configured' : 'Server fallback active'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-slate-500 dark:text-slate-400 font-semibold">Maintenance & Registration</div>
                <div className="font-bold text-slate-900 dark:text-white">
                  {schoolSettings?.maintenanceMode
                    ? pickLang(lang, 'የጥገና ሁኔታ ነቅቷል', 'Maintenance Mode ON', 'Haala Suphaa')
                    : pickLang(lang, 'መደበኛ አገልግሎት', 'Normal Operation', 'Hojii Idilee')}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Registration: {schoolSettings?.registrationOpen ? 'Open' : 'Closed'}
                </div>
              </div>
            </div>
          </div>

          {/* Recent Audit Logs Snapshot */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.auditLogs}</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(stats?.recentAuditLogs || auditLogs.slice(0, 6)).map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-[#9C761B] dark:text-[#C9A646] mr-2">
                      {log.action}
                    </span>
                    <span className="text-slate-700 dark:text-slate-300">{log.details}</span>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono shrink-0">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: PENDING REGISTRATIONS & DUPLICATE / MINOR GUARDIAN REVIEW */}
      {activePage === 'pending' && (
        <div className="space-y-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.pendingRegistrations}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pickLang(
                  lang,
                  'የወላጅ ፈቃድ እና የተደጋገመ መለያ ምልክቶችን ያረጋግጡ',
                  'Verify minor guardian consent and potential duplicate warnings before approval',
                  'Eeyyama maatii fi of-eeggannoo irra-deebii mirkaneessaa'
                )}
              </p>
            </div>
            {selectedPendingIds.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleBulkPending('APPROVE')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  {t.approve} ({selectedPendingIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBulkRejectModalOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                >
                  {t.reject} ({selectedPendingIds.length})
                </button>
              </div>
            )}
          </div>

          {pendingUsers.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
              {t.empty}
            </div>
          ) : (
            <div className="space-y-3">
              {pendingUsers.map((u) => {
                const checked = selectedPendingIds.includes(u.id);
                return (
                  <div
                    key={u.id}
                    className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedPendingIds((prev) =>
                            e.target.checked ? [...prev, u.id] : prev.filter((x) => x !== u.id)
                          )
                        }
                        className="mt-1 w-4 h-4 accent-[#C9A646]"
                      />
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">{u.name}</span>
                          {u.baptismalName && (
                            <span className="text-xs px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                              {u.baptismalName}
                            </span>
                          )}
                          {u.isMinor && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300">
                              Minor (&lt;18) · Consent: {u.guardianConsent ? 'Verified' : 'Missing'}
                            </span>
                          )}
                          {u.possibleDuplicates && u.possibleDuplicates.length > 0 && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Possible Duplicate ({u.possibleDuplicates.length})
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-3">
                          <span>{u.email}</span>
                          {u.phone && <span>· {u.phone}</span>}
                          {u.dateOfBirth && <span>· DOB: {u.dateOfBirth}</span>}
                          {u.guardianName && (
                            <span>
                              · Guardian: {u.guardianName} ({u.guardianPhone || u.guardianEmail})
                            </span>
                          )}
                        </div>
                        {u.possibleDuplicates && u.possibleDuplicates.length > 0 && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-300">
                            Matches: {u.possibleDuplicates.map((d) => `${d.name} (${d.email} - ${d.status})`).join(', ')}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleApprove(u.id)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{t.approve}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingUserId(u.id)}
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>{t.reject}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: USER MANAGEMENT & STUDENT PROMOTION */}
      {activePage === 'users' && (
        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={t.search}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              >
                <option value="ALL">{t.all}</option>
                {(['STUDENT', 'TEACHER', 'COURSE_ADMIN', 'MEZMUR_ADMIN', 'SYSTEM_ADMIN'] as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {t[`role_${r}`]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <a
                href="/api/v1/admin/export-students"
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.exportCsv}</span>
              </a>
              <button
                type="button"
                onClick={() => setShowCreateUserModal(true)}
                className="px-4 py-2 rounded-xl bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.createUser}</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-xs">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-[#0D1628] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">{t.secularName}</th>
                  <th className="py-3 px-4">{t.email}</th>
                  <th className="py-3 px-4">{t.roleLabel}</th>
                  <th className="py-3 px-4">{t.status}</th>
                  <th className="py-3 px-4">Pastoral Access</th>
                  <th className="py-3 px-4 text-right">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/60 dark:hover:bg-[#16233E]/60">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">{u.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {u.studentCode ? `${u.studentCode} · ` : ''}
                        {u.baptismalName || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">{u.email}</td>
                    <td className="py-3 px-4">{t[`role_${u.role}`]}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          u.status === 'ACTIVE'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : u.status === 'PENDING_APPROVAL'
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {u.canViewPastoralFields ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Authorized</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => openEditUser(u)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        aria-label={t.edit}
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingUser(u)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        aria-label={t.delete}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cohort Promotion Card */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-[#C9A646]" />
                  <span>{t.studentPromotion}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {pickLang(lang, 'ተማሪዎችን ወደ ቀጣዩ የክፍል ደረጃ በጅምላ ያሸጋግሩ', 'Promote active students to the next Sunday School cohort', 'Barattoota gara kutaa itti aanutti ol guddisaa')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={targetCohort}
                  onChange={(e) => setTargetCohort(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  disabled={selectedStudentIds.length === 0}
                  onClick={handlePromoteSelected}
                  className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  Promote ({selectedStudentIds.length})
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {activeStudentsForPromotion.map((s) => (
                <label
                  key={s.id}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-xs cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedStudentIds.includes(s.id)}
                    onChange={(e) =>
                      setSelectedStudentIds((prev) =>
                        e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)
                      )
                    }
                    className="accent-[#C9A646]"
                  />
                  <span className="truncate font-semibold text-slate-800 dark:text-white">{s.name}</span>
                  <span className="text-[11px] text-slate-500 ml-auto">{s.cohort || '—'}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: ROLE PERMISSION MATRIX */}
      {activePage === 'permissions' && permissions && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4 overflow-x-auto">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.permissionsTab}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {pickLang(
                lang,
                'የመንፈሳዊ አባት እና የጥምቀት መረጃ ታይነትን ጨምሮ የሚና ፈቃዶችን ያቀናብሩ',
                'Configure role-level permissions including pastoral safeguarding visibility',
                'Eeyyama gaheewwanii fi iccitii abbaa lubbuu too’adhaa'
              )}
            </p>
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-[#0D1628] text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-4">{t.roleLabel}</th>
                <th className="py-3 px-3 text-center">Pastoral Fields</th>
                <th className="py-3 px-3 text-center">Courses</th>
                <th className="py-3 px-3 text-center">Mezmurs</th>
                <th className="py-3 px-3 text-center">Users</th>
                <th className="py-3 px-3 text-center">Audit Logs</th>
                <th className="py-3 px-3 text-center">AI Governance</th>
                <th className="py-3 px-3 text-center">Certificates</th>
                <th className="py-3 px-3 text-center">Export Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(Object.keys(permissions) as UserRole[]).map((role) => {
                const matrix = permissions[role];
                const keys: (keyof RolePermissionMatrix)[] = [
                  'canViewPastoralFields',
                  'canManageCourses',
                  'canManageMezmurs',
                  'canManageUsers',
                  'canViewAuditLogs',
                  'canManageAi',
                  'canManageCertificates',
                  'canExportData',
                ];
                return (
                  <tr key={role}>
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                      {t[`role_${role}`]}
                    </td>
                    {keys.map((k) => (
                      <td key={k} className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(matrix[k])}
                          disabled={role === 'SYSTEM_ADMIN' && k === 'canManageUsers'}
                          onChange={() => togglePermissionFlag(role, k)}
                          className="w-4 h-4 accent-[#C9A646] cursor-pointer"
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* SECTION 5: TARGETED / PINNED / SCHEDULED ANNOUNCEMENTS */}
      {activePage === 'announcements' && (
        <div className="space-y-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.announcementsTab}</h2>
            <button
              type="button"
              onClick={() => openAnnouncementModal()}
              className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.createAnnouncement}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {announcements.map((a) => (
              <div
                key={a.id}
                className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                      {a.category}
                    </span>
                    {a.isPinned && (
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                        PINNED
                      </span>
                    )}
                    {a.targetRoles && a.targetRoles.length > 0 && (
                      <span className="text-[11px] text-slate-500">
                        {a.targetRoles.join(', ')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openAnnouncementModal(a)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnToDelete(a)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {pickLang(lang, a.titleAm, a.title, a.titleOm)}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {pickLang(lang, a.bodyAm, a.body, a.bodyOm)}
                </p>
                <div className="text-[11px] text-slate-400 font-mono">
                  {formatDualDateText(a.date, lang)} · {a.author}
                  {a.publishAt ? ` · Starts: ${a.publishAt}` : ''}
                  {a.expiresAt ? ` · Ends: ${a.expiresAt}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 6: EVENTS & DAILY VERSE MANAGER */}
      {activePage === 'events' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Events CRUD */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#C9A646]" />
              <span>{t.navEvents}</span>
            </h2>
            <form onSubmit={handleCreateEvent} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  required
                  value={evTitleAm}
                  onChange={(e) => setEvTitleAm(e.target.value)}
                  placeholder="ርዕስ (Amharic)"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <input
                  value={evTitleEn}
                  onChange={(e) => setEvTitleEn(e.target.value)}
                  placeholder="Title (English)"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <input
                  value={evTitleOm}
                  onChange={(e) => setEvTitleOm(e.target.value)}
                  placeholder="Mata-duree (Oromo)"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="date"
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <input
                  type="time"
                  value={evStart}
                  onChange={(e) => setEvStart(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <select
                  value={evCategory}
                  onChange={(e) => setEvCategory(e.target.value as SchoolEvent['category'])}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                >
                  <option value="FEAST">FEAST</option>
                  <option value="LITURGY">LITURGY</option>
                  <option value="ACADEMIC">ACADEMIC</option>
                  <option value="REHEARSAL">REHEARSAL</option>
                  <option value="COMMUNITY">COMMUNITY</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={evLocation}
                  onChange={(e) => setEvLocation(e.target.value)}
                  placeholder="Location"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input type="checkbox" checked={evPublic} onChange={(e) => setEvPublic(e.target.checked)} className="accent-[#C9A646]" />
                  <span>Public event</span>
                </label>
              </div>
              <textarea
                rows={2}
                value={evDescEn}
                onChange={(e) => setEvDescEn(e.target.value)}
                placeholder="Event description"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">
                {t.create}
              </button>
            </form>

            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              {events.map((ev) => (
                <div key={ev.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {pickLang(lang, ev.titleAm, ev.title, ev.titleOm)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatDualDateText(ev.eventDate, lang)} · {ev.startTime} · {ev.location}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteEvent(ev.id)}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Daily Verse CRUD */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[#C9A646]" />
              <span>{t.dailyVerseHeading}</span>
            </h2>
            <form onSubmit={handleAddDailyVerse} className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  value={dvRefAm}
                  onChange={(e) => setDvRefAm(e.target.value)}
                  placeholder="ምዕራፍ/ቁጥር (Am)"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <input
                  value={dvRefEn}
                  onChange={(e) => setDvRefEn(e.target.value)}
                  placeholder="Reference (En)"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <input
                  type="date"
                  value={dvDate}
                  onChange={(e) => setDvDate(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
              </div>
              <textarea
                rows={2}
                required
                value={dvTextAm}
                onChange={(e) => setDvTextAm(e.target.value)}
                placeholder="የዕለቱ ቃል (Amharic)"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
              <textarea
                rows={2}
                value={dvTextEn}
                onChange={(e) => setDvTextEn(e.target.value)}
                placeholder="Verse Text (English)"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
              <textarea
                rows={2}
                value={dvTextOm}
                onChange={(e) => setDvTextOm(e.target.value)}
                placeholder="Caqasa (Afaan Oromoo)"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">
                {t.create}
              </button>
            </form>

            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              {dailyVerses.map((v) => (
                <div key={v.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] flex items-start justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-[#9C761B] dark:text-[#C9A646]">
                      {pickLang(lang, v.referenceAm, v.reference, v.referenceOm)} ({v.activeDate})
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 mt-1">
                      {pickLang(lang, v.textAm, v.textEn, v.textOm)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteDailyVerse(v.id)}
                    className="p-1.5 text-rose-500 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 7: SCHOOL SETTINGS + SITE CMS (About, Privacy, Terms, FAQ, Gallery) */}
      {activePage === 'cms' && (
        <div className="space-y-6">
          {schoolSettings && (
            <form
              onSubmit={handleSaveSchoolSettings}
              className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Settings className="w-5 h-5 text-[#C9A646]" />
                  <span>{t.systemSettings}</span>
                </h2>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
                >
                  {t.save}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  value={schoolSettings.schoolNameAm}
                  onChange={(e) => setSchoolSettings({ ...schoolSettings, schoolNameAm: e.target.value })}
                  placeholder="School Name (AM)"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <input
                  value={schoolSettings.schoolNameEn}
                  onChange={(e) => setSchoolSettings({ ...schoolSettings, schoolNameEn: e.target.value })}
                  placeholder="School Name (EN)"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <input
                  value={schoolSettings.schoolNameOm}
                  onChange={(e) => setSchoolSettings({ ...schoolSettings, schoolNameOm: e.target.value })}
                  placeholder="School Name (OM)"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <input
                  value={schoolSettings.contactEmail}
                  onChange={(e) => setSchoolSettings({ ...schoolSettings, contactEmail: e.target.value })}
                  placeholder="Contact Email"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <input
                  value={schoolSettings.contactPhone}
                  onChange={(e) => setSchoolSettings({ ...schoolSettings, contactPhone: e.target.value })}
                  placeholder="Contact Phone"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
                <input
                  value={schoolSettings.studentIdFormat}
                  onChange={(e) => setSchoolSettings({ ...schoolSettings, studentIdFormat: e.target.value })}
                  placeholder="Student Code Format"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 font-mono"
                />
                <label className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 cursor-pointer">
                  <span>{uploadingAsset ? '...' : 'Upload Logo'}</span>
                  <Upload className="w-4 h-4 text-[#C9A646]" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadAsset(f, (url) => setSchoolSettings({ ...schoolSettings, logoUrl: url }));
                    }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={schoolSettings.registrationOpen}
                    onChange={(e) => setSchoolSettings({ ...schoolSettings, registrationOpen: e.target.checked })}
                    className="accent-[#C9A646]"
                  />
                  <span className="font-semibold">Registration Open</span>
                </label>
                <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={schoolSettings.maintenanceMode}
                    onChange={(e) => setSchoolSettings({ ...schoolSettings, maintenanceMode: e.target.checked })}
                    className="accent-rose-500"
                  />
                  <span className="font-semibold">Maintenance Mode</span>
                </label>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                  <span>Audit Retention (days)</span>
                  <input
                    type="number"
                    min={30}
                    value={schoolSettings.retentionDaysAuditLogs}
                    onChange={(e) =>
                      setSchoolSettings({ ...schoolSettings, retentionDaysAuditLogs: Number(e.target.value) })
                    }
                    className="w-20 px-2 py-1 rounded bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 font-mono"
                  />
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                  <span>AI Retention (days)</span>
                  <input
                    type="number"
                    min={7}
                    value={schoolSettings.retentionDaysAiHistory}
                    onChange={(e) =>
                      setSchoolSettings({ ...schoolSettings, retentionDaysAiHistory: Number(e.target.value) })
                    }
                    className="w-20 px-2 py-1 rounded bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 font-mono"
                  />
                </div>
              </div>
            </form>
          )}

          {siteContent && (
            <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.siteCmsTab}</h2>
                <button
                  type="button"
                  onClick={() => handleSaveSiteContent()}
                  className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
                >
                  {t.save}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold block mb-1">About (AM)</label>
                  <textarea
                    rows={3}
                    value={siteContent.aboutAm}
                    onChange={(e) => setSiteContent({ ...siteContent, aboutAm: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">About (EN)</label>
                  <textarea
                    rows={3}
                    value={siteContent.aboutEn}
                    onChange={(e) => setSiteContent({ ...siteContent, aboutEn: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">About (OM)</label>
                  <textarea
                    rows={3}
                    value={siteContent.aboutOm}
                    onChange={(e) => setSiteContent({ ...siteContent, aboutOm: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label className="font-semibold block mb-1">{t.navPrivacy} (AM / EN / OM)</label>
                  <textarea
                    rows={2}
                    value={siteContent.privacyAm}
                    onChange={(e) => setSiteContent({ ...siteContent, privacyAm: e.target.value })}
                    className="w-full p-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 mb-2"
                    placeholder="Privacy AM"
                  />
                  <textarea
                    rows={2}
                    value={siteContent.privacyEn}
                    onChange={(e) => setSiteContent({ ...siteContent, privacyEn: e.target.value })}
                    className="w-full p-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                    placeholder="Privacy EN"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">{t.navTerms} (AM / EN / OM)</label>
                  <textarea
                    rows={2}
                    value={siteContent.termsAm}
                    onChange={(e) => setSiteContent({ ...siteContent, termsAm: e.target.value })}
                    className="w-full p-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 mb-2"
                    placeholder="Terms AM"
                  />
                  <textarea
                    rows={2}
                    value={siteContent.termsEn}
                    onChange={(e) => setSiteContent({ ...siteContent, termsEn: e.target.value })}
                    className="w-full p-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                    placeholder="Terms EN"
                  />
                </div>
              </div>

              {/* FAQ Manager */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.navFaq}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={newFaqQAm}
                    onChange={(e) => setNewFaqQAm(e.target.value)}
                    placeholder="ጥያቄ (AM)"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                  />
                  <input
                    value={newFaqQEn}
                    onChange={(e) => setNewFaqQEn(e.target.value)}
                    placeholder="Question (EN)"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                  />
                  <input
                    value={newFaqAAm}
                    onChange={(e) => setNewFaqAAm(e.target.value)}
                    placeholder="መልስ (AM)"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                  />
                  <input
                    value={newFaqAEn}
                    onChange={(e) => setNewFaqAEn(e.target.value)}
                    placeholder="Answer (EN)"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddFaq}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white font-semibold cursor-pointer"
                >
                  + Add FAQ
                </button>
                <div className="space-y-2">
                  {siteContent.faqs.map((fq) => (
                    <div key={fq.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold">{pickLang(lang, fq.questionAm, fq.questionEn, fq.questionOm)}</div>
                        <div className="text-slate-500">{pickLang(lang, fq.answerAm, fq.answerEn, fq.answerOm)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...siteContent, faqs: siteContent.faqs.filter((x) => x.id !== fq.id) };
                          setSiteContent(next);
                          handleSaveSiteContent(next);
                        }}
                        className="p-1.5 text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Gallery Manager */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.navGallery}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    value={newGalTitleAm}
                    onChange={(e) => setNewGalTitleAm(e.target.value)}
                    placeholder="ርዕስ (AM)"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                  />
                  <input
                    value={newGalTitleEn}
                    onChange={(e) => setNewGalTitleEn(e.target.value)}
                    placeholder="Title (EN)"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                  />
                  <input
                    value={newGalUrl}
                    onChange={(e) => setNewGalUrl(e.target.value)}
                    placeholder="Image URL or upload"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                  />
                  <div className="flex gap-2">
                    <label className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-1 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>File</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadAsset(f, (url) => setNewGalUrl(url));
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleAddGalleryItem}
                      className="px-3 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {siteContent.gallery.map((g) => (
                    <div key={g.id} className="rounded-xl overflow-hidden bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
                      <img src={g.imageUrl} alt={g.titleEn} className="w-full h-24 object-cover" referrerPolicy="no-referrer" />
                      <div className="p-2 flex items-center justify-between gap-1">
                        <span className="truncate font-semibold">{pickLang(lang, g.titleAm, g.titleEn, g.titleOm)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...siteContent, gallery: siteContent.gallery.filter((x) => x.id !== g.id) };
                            setSiteContent(next);
                            handleSaveSiteContent(next);
                          }}
                          className="text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 8: CONTACT INBOX & PRIVACY DATA REQUESTS QUEUE */}
      {activePage === 'inbox' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Inbox className="w-5 h-5 text-[#C9A646]" />
              <span>{t.contactInboxTab}</span>
            </h2>
            {contactMessages.length === 0 ? (
              <p className="text-xs text-slate-500">{t.empty}</p>
            ) : (
              <div className="space-y-3">
                {contactMessages.map((m) => (
                  <div key={m.id} className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{m.subject}</span>
                      <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold">
                        {m.status}
                      </span>
                    </div>
                    <div className="text-slate-500">
                      {m.name} · {m.email} {m.phone ? `· ${m.phone}` : ''}
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{m.message}</p>
                    <div className="flex gap-2">
                      <input
                        value={msgNotes[m.id] ?? m.adminNote ?? ''}
                        onChange={(e) => setMsgNotes({ ...msgNotes, [m.id]: e.target.value })}
                        placeholder="Admin note"
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateContact(m.id, 'REPLIED')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                      >
                        Mark Replied
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateContact(m.id, 'ARCHIVED')}
                        className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                      >
                        Archive
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <HeartHandshake className="w-5 h-5 text-[#C9A646]" />
              <span>Privacy Data Requests</span>
            </h2>
            {dataRequests.length === 0 ? (
              <p className="text-xs text-slate-500">{t.empty}</p>
            ) : (
              <div className="space-y-3">
                {dataRequests.map((dr) => (
                  <div key={dr.id} className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        [{dr.type}] {dr.userName}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-bold">
                        {dr.status}
                      </span>
                    </div>
                    <div className="text-slate-500">{dr.userEmail}</div>
                    {dr.reason && <p className="text-slate-700 dark:text-slate-300">{dr.reason}</p>}
                    {dr.status === 'PENDING' && (
                      <div className="flex gap-2">
                        <input
                          value={drNotes[dr.id] ?? ''}
                          onChange={(e) => setDrNotes({ ...drNotes, [dr.id]: e.target.value })}
                          placeholder="Resolution note"
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700"
                        />
                        <button
                          type="button"
                          onClick={() => handleResolveDataRequest(dr.id, 'COMPLETED')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                        >
                          Complete
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveDataRequest(dr.id, 'REJECTED')}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 9: CERTIFICATES & ACHIEVEMENT RULES */}
      {activePage === 'certificates' && <AdminCertificatesSection />}

      {/* SECTION 10: AI GOVERNANCE & UNCERTAIN ANSWER REVIEW QUEUE */}
      {activePage === 'ai' && (
        <div className="space-y-6 text-xs">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#C9A646]" />
                <span>{t.aiAdminTitle}</span>
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleResetAiQuota()}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t.aiResetAllQuota}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveAiConfig}
                  className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
                >
                  {t.aiSaveSettings}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiConfig.enabled}
                  onChange={(e) => setAiConfig({ ...aiConfig, enabled: e.target.checked })}
                  className="accent-[#C9A646]"
                />
                <span className="font-semibold">{t.aiEnableMaster}</span>
              </label>
              <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiConfig.allowQuizPrep}
                  onChange={(e) => setAiConfig({ ...aiConfig, allowQuizPrep: e.target.checked })}
                  className="accent-[#C9A646]"
                />
                <span className="font-semibold">{t.aiEnableQuizPrep}</span>
              </label>
              <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiConfig.allowBibleExplanation}
                  onChange={(e) => setAiConfig({ ...aiConfig, allowBibleExplanation: e.target.checked })}
                  className="accent-[#C9A646]"
                />
                <span className="font-semibold">{t.aiEnableBibleSimple}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
                <span className="text-slate-500 block mb-1">{t.aiDailyLimitLabel}</span>
                <input
                  type="number"
                  value={aiConfig.dailyLimitPerStudent}
                  onChange={(e) => setAiConfig({ ...aiConfig, dailyLimitPerStudent: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 font-mono"
                />
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
                <span className="text-slate-500 block mb-1">{t.aiMonthlyLimitLabel}</span>
                <input
                  type="number"
                  value={aiConfig.monthlyGlobalLimit}
                  onChange={(e) => setAiConfig({ ...aiConfig, monthlyGlobalLimit: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 font-mono"
                />
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
                <span className="text-slate-500 block mb-1">{t.aiMonthlyUsageStats} ({aiMonthlyMonth})</span>
                <div className="text-xl font-black text-slate-900 dark:text-white font-mono">
                  {aiMonthlyUsed} / {aiConfig.monthlyGlobalLimit}
                </div>
              </div>
            </div>
          </div>

          {/* Uncertain AI Answer Review Queue */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-500" />
              <span>Uncertain AI Answer Review Queue ({uncertainLogs.filter((l) => !l.reviewedByAdmin).length} pending)</span>
            </h3>
            {uncertainLogs.length === 0 ? (
              <p className="text-slate-500">{t.empty}</p>
            ) : (
              <div className="space-y-3">
                {uncertainLogs.map((log) => (
                  <div key={log.id} className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {log.userName} ({log.lang.toUpperCase()} · {log.mode})
                      </span>
                      <span className={`px-2 py-0.5 rounded font-bold ${log.reviewedByAdmin ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'}`}>
                        {log.reviewedByAdmin ? 'Reviewed' : 'Needs Review'}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">Q: {log.promptPreview}</p>
                    {log.replyPreview && <p className="text-slate-500">A: {log.replyPreview}</p>}
                    {!log.reviewedByAdmin && (
                      <div className="flex gap-2">
                        <input
                          value={reviewNotes[log.id] ?? ''}
                          onChange={(e) => setReviewNotes({ ...reviewNotes, [log.id]: e.target.value })}
                          placeholder="Theological/curriculum review note"
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700"
                        />
                        <button
                          type="button"
                          onClick={() => handleReviewUncertainAi(log.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                        >
                          Mark Reviewed
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Per-student quota usage + logs */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.aiRecentQueries}</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {aiUsersUsage.map((u) => (
                <div key={u.userId} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">{u.userName}</span>
                    <span className="text-slate-500 ml-2">
                      Today: {u.dailyCount} · Total: {u.totalCount}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResetAiQuota(u.userId)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                  >
                    {t.aiResetUserQuota}
                  </button>
                </div>
              ))}
            </div>
            {aiUsageLogs.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                {aiUsageLogs.slice(0, 12).map((l) => (
                  <div key={l.id} className="text-[11px] text-slate-600 dark:text-slate-300 flex justify-between gap-2">
                    <span className="truncate">
                      <strong>{l.userName}</strong>: {l.promptPreview}
                    </span>
                    <span className="font-mono text-slate-400 shrink-0">{l.mode}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 11: AUDIT LOGS & EXPORT */}
      {activePage === 'audit' && (
        <div className="space-y-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder={t.search}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
              <select
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="">All Actions</option>
                <option value="SENSITIVE_">Sensitive Reads Only</option>
                <option value="LOGIN">Logins & Security</option>
                <option value="CERTIFICATE">Certificates</option>
                <option value="BACKUP">Backups</option>
              </select>
            </div>
            <a
              href="/api/v1/audit-logs/export"
              className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>{t.exportCsv}</span>
            </a>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-[#0D1628] text-slate-500">
                <tr>
                  <th className="py-3 px-4">{t.date}</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLogs.slice(0, 120).map((log) => (
                  <tr
                    key={log.id}
                    className={
                      log.sensitiveRead ? 'bg-amber-50/50 dark:bg-amber-950/20' : ''
                    }
                  >
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-semibold">{log.actorName}</td>
                    <td className="py-2.5 px-4 font-mono font-bold text-[#9C761B] dark:text-[#C9A646]">
                      {log.action}
                      {log.sensitiveRead && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px]">
                          SENSITIVE READ
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 12: BACKUP EXPORT & GUARDED RESTORE */}
      {activePage === 'backup' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Download className="w-5 h-5 text-[#C9A646]" />
              <span>Export Full Platform JSON Snapshot</span>
            </h2>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Download an authoritative JSON snapshot of all courses, modules, lessons, assessments, enrollments, mezmurs, certificates, users, and governance configurations for archival backup.
            </p>
            <a
              href="/api/v1/admin/backup"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold"
            >
              <FileCode2 className="w-4 h-4" />
              <span>Download JSON Backup</span>
            </a>
          </div>

          <form
            onSubmit={handleRestoreBackup}
            className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-rose-200 dark:border-rose-900/50 space-y-4"
          >
            <h2 className="text-base font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5" />
              <span>Disaster Recovery Restore</span>
            </h2>
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
              <Upload className="w-4 h-4 text-[#C9A646]" />
              <span>Load Backup JSON File</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  f.text().then((txt) => setRestoreJsonText(txt));
                }}
              />
            </label>
            <textarea
              required
              rows={5}
              value={restoreJsonText}
              onChange={(e) => setRestoreJsonText(e.target.value)}
              placeholder='Paste JSON snapshot {"data": {...}} here...'
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
            />
            <div>
              <label className="block font-semibold mb-1">
                Type <code className="font-mono text-rose-600">RESTORE_STMICHAEL_DATA</code> to confirm:
              </label>
              <input
                required
                value={restoreConfirmPhrase}
                onChange={(e) => setRestoreConfirmPhrase(e.target.value)}
                placeholder="RESTORE_STMICHAEL_DATA"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={restoring}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {restoring ? '...' : 'Restore Platform Snapshot'}
            </button>
          </form>
        </div>
      )}

      {/* MODALS */}
      {(rejectingUserId || bulkRejectModalOpen) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.reasonForRejection}</h3>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRejectingUserId(null);
                  setBulkRejectModalOpen(false);
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => (bulkRejectModalOpen ? handleBulkPending('REJECT') : handleReject())}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                {t.reject}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreateUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleCreateUser}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.createUser}</h3>
              <button type="button" onClick={() => setShowCreateUserModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t.secularName} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <input value={newBaptismalName} onChange={(e) => setNewBaptismalName(e.target.value)} placeholder={t.baptismalName} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <input required type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder={t.email} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <input required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder={t.password} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <select value={newRole} onChange={(e) => setNewRole(e.target.value as UserRole)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
                {(['STUDENT', 'TEACHER', 'COURSE_ADMIN', 'MEZMUR_ADMIN', 'SYSTEM_ADMIN'] as UserRole[]).map((r) => (
                  <option key={r} value={r}>{t[`role_${r}`]}</option>
                ))}
              </select>
              <select value={newStatus} onChange={(e) => setNewStatus(e.target.value as 'ACTIVE' | 'PENDING_APPROVAL')} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
                <option value="ACTIVE">ACTIVE</option>
                <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
              </select>
              <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder={t.phone} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <input value={newCohort} onChange={(e) => setNewCohort(e.target.value)} placeholder="Cohort / Grade" className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
            </div>
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 cursor-pointer">
              <input type="checkbox" checked={newCanViewPastoral} onChange={(e) => setNewCanViewPastoral(e.target.checked)} className="accent-[#C9A646]" />
              <span>Authorize access to student pastoral fields (Baptism Status & Spiritual Father)</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreateUserModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold">{t.cancel}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold">{t.create}</button>
            </div>
          </form>
        </div>
      )}

      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveUserEdit}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.edit}: {editingUser.name}</h3>
              <button type="button" onClick={() => setEditingUser(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input required value={editName} onChange={(e) => setEditName(e.target.value)} placeholder={t.secularName} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <input value={editBaptismalName} onChange={(e) => setEditBaptismalName(e.target.value)} placeholder={t.baptismalName} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <select value={editRole} onChange={(e) => setEditRole(e.target.value as UserRole)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
                {(['STUDENT', 'TEACHER', 'COURSE_ADMIN', 'MEZMUR_ADMIN', 'SYSTEM_ADMIN'] as UserRole[]).map((r) => (
                  <option key={r} value={r}>{t[`role_${r}`]}</option>
                ))}
              </select>
              <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as 'ACTIVE' | 'PENDING_APPROVAL' | 'REJECTED')} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
                <option value="ACTIVE">ACTIVE</option>
                <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
                <option value="REJECTED">REJECTED</option>
              </select>
              <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder={t.phone} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <input value={editCohort} onChange={(e) => setEditCohort(e.target.value)} placeholder="Cohort" className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
            </div>
            <input value={editSpiritualFather} onChange={(e) => setEditSpiritualFather(e.target.value)} placeholder={t.spiritualFather} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 cursor-pointer">
              <input type="checkbox" checked={editCanViewPastoral} onChange={(e) => setEditCanViewPastoral(e.target.checked)} className="accent-[#C9A646]" />
              <span>Authorize access to student pastoral fields (Baptism Status & Spiritual Father)</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold">{t.cancel}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold">{t.save}</button>
            </div>
          </form>
        </div>
      )}

      {deletingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.delete}: {deletingUser.name}</h3>
            <p className="text-xs text-slate-500">This removes the user account permanently and records an audit event.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeletingUser(null)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold">{t.cancel}</button>
              <button type="button" onClick={handleDeleteUser} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">{t.delete}</button>
            </div>
          </div>
        </div>
      )}

      {showAnnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveAnnouncement}
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-xs max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingAnn ? t.edit : t.createAnnouncement}
              </h3>
              <button type="button" onClick={() => setShowAnnModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input required value={annTitleAm} onChange={(e) => setAnnTitleAm(e.target.value)} placeholder="ርዕስ (Amharic)" className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <input value={annTitleEn} onChange={(e) => setAnnTitleEn(e.target.value)} placeholder="Title (English)" className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <input value={annTitleOm} onChange={(e) => setAnnTitleOm(e.target.value)} placeholder="Mata-duree (Oromo)" className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
            </div>
            <textarea required rows={2} value={annBodyAm} onChange={(e) => setAnnBodyAm(e.target.value)} placeholder="መልእክት (Amharic)" className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
            <textarea rows={2} value={annBodyEn} onChange={(e) => setAnnBodyEn(e.target.value)} placeholder="Body (English)" className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
            <textarea rows={2} value={annBodyOm} onChange={(e) => setAnnBodyOm(e.target.value)} placeholder="Ergaa (Oromo)" className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select value={annCategory} onChange={(e) => setAnnCategory(e.target.value as Announcement['category'])} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700">
                <option value="GENERAL">GENERAL</option>
                <option value="FEAST">FEAST</option>
                <option value="EXAM">EXAM</option>
                <option value="EVENT">EVENT</option>
              </select>
              <input type="date" value={annDate} onChange={(e) => setAnnDate(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <input type="date" value={annPublishAt} onChange={(e) => setAnnPublishAt(e.target.value)} title="Publish Start Date" className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
              <input type="date" value={annExpiresAt} onChange={(e) => setAnnExpiresAt(e.target.value)} title="Expires Date" className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={annIsPinned} onChange={(e) => setAnnIsPinned(e.target.checked)} className="accent-[#C9A646]" />
              <span>Pin to top of announcements</span>
            </label>
            <div>
              <span className="font-semibold block mb-1">Target Roles (leave empty for everyone):</span>
              <div className="flex flex-wrap gap-2">
                {(['PUBLIC', 'STUDENT', 'TEACHER', 'COURSE_ADMIN', 'MEZMUR_ADMIN'] as UserRole[]).map((r) => (
                  <label key={r} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={annTargetRoles.includes(r)}
                      onChange={(e) =>
                        setAnnTargetRoles((prev) =>
                          e.target.checked ? [...prev, r] : prev.filter((x) => x !== r)
                        )
                      }
                      className="accent-[#C9A646]"
                    />
                    <span>{t[`role_${r}`]}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAnnModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold">{t.cancel}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold">{t.save}</button>
            </div>
          </form>
        </div>
      )}

      {annToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.delete}</h3>
            <p className="text-xs text-slate-500">{annToDelete.titleAm}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAnnToDelete(null)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold">{t.cancel}</button>
              <button type="button" onClick={handleDeleteAnnouncement} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">{t.delete}</button>
            </div>
          </div>
        </div>
      )}

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigateCourse={() => setPortalPage('overview')}
        onNavigateMezmur={() => setPortalPage('overview')}
        onNavigateCalendar={() => setPortalPage('events')}
      />
    </PortalShell>
  );
};
