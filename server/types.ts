export type UserRole =
  | 'PUBLIC'
  | 'STUDENT'
  | 'TEACHER'
  | 'COURSE_ADMIN'
  | 'MEZMUR_ADMIN'
  | 'SYSTEM_ADMIN';

export type UserStatus = 'ACTIVE' | 'PENDING_APPROVAL' | 'REJECTED';

export type SupportedLang = 'am' | 'en' | 'om';

export interface NotificationPreferences {
  announcements: boolean;
  grades: boolean;
  attendance: boolean;
  mezmurRehearsals: boolean;
  emailAlerts: boolean;
}

export interface RolePermissionMatrix {
  canViewPastoralFields: boolean;
  canManageCourses: boolean;
  canManageMezmurs: boolean;
  canManageUsers: boolean;
  canViewAuditLogs: boolean;
  canManageAi: boolean;
  canManageCertificates: boolean;
  canExportData: boolean;
}

export interface UserRecord {
  id: string;
  firebaseUid?: string;
  studentCode?: string;
  name: string;
  baptismalName?: string;
  baptismStatus?: 'BAPTIZED' | 'CATECHUMEN' | 'UNKNOWN';
  email: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  spiritualFather?: string;
  phone?: string;
  dateOfBirth?: string;
  isMinor?: boolean;
  guardianName?: string;
  guardianPhone?: string;
  guardianEmail?: string;
  guardianConsent?: boolean;
  guardianConsentAt?: string;
  cohort?: string;
  gradeLevel?: string | number;
  assignedCohorts?: string[];
  profilePhotoUrl?: string;
  preferredLang?: SupportedLang;
  notificationPrefs?: NotificationPreferences;
  canViewPastoralFields?: boolean;
  rejectionReason?: string;
  failedLoginAttempts?: number;
  lockedUntil?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AcademicYear {
  id: string;
  name: string;
  nameAm: string;
  nameOm: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface AcademicTerm {
  id: string;
  academicYearId: string;
  name: string;
  nameAm: string;
  nameOm: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface GradingPolicy {
  quizWeightPercent: number;
  examWeightPercent: number;
  attendanceWeightPercent: number;
  passMarkPercent: number;
  allowStudentAnswerReview: boolean;
}

export interface Course {
  id: string;
  title: string;
  titleAm: string;
  titleOm?: string;
  description: string;
  descriptionAm: string;
  descriptionOm?: string;
  category: string;
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  teacherId: string;
  teacherName: string;
  assignedTeacherIds?: string[];
  academicYearId?: string;
  termId?: string;
  coverImage: string;
  isPublished: boolean;
  enrollmentMode?: 'OPEN' | 'APPROVAL_REQUIRED';
  capacity?: number;
  modulesCount: number;
  lessonsCount: number;
  durationWeeks: number;
  gradingPolicy?: GradingPolicy;
}

export interface CourseModule {
  id: string;
  courseId: string;
  title: string;
  titleAm: string;
  titleOm?: string;
  description?: string;
  orderIndex: number;
}

export interface LessonResourceFile {
  id: string;
  name: string;
  url: string;
  fileId?: string;
  mimeType: string;
  size?: number;
}

export interface Lesson {
  id: string;
  courseId: string;
  moduleId: string;
  moduleTitle: string;
  moduleTitleAm: string;
  moduleTitleOm?: string;
  title: string;
  titleAm: string;
  titleOm?: string;
  contentType: 'VIDEO' | 'DOCUMENT' | 'TEXT';
  videoUrl?: string;
  documentUrl?: string;
  documentFileId?: string;
  documentName?: string;
  resources?: LessonResourceFile[];
  contentBody?: string;
  durationMinutes: number;
  orderIndex: number;
}

export interface LessonProgressDetail {
  positionSeconds: number;
  scrollPercent: number;
  lastAccessedAt: string;
}

export interface Enrollment {
  id: string;
  studentId: string;
  courseId: string;
  status: 'ENROLLED' | 'COMPLETED' | 'WAITLISTED' | 'PENDING_JOIN';
  progressPercent: number;
  completedLessonIds: string[];
  lessonPositions?: Record<string, LessonProgressDetail>;
  enrolledAt: string;
}

export interface StudentLessonNote {
  id: string;
  studentId: string;
  courseId: string;
  lessonId: string;
  content: string;
  updatedAt: string;
}

export interface AssessmentQuestion {
  id: string;
  prompt: string;
  promptAm: string;
  promptOm?: string;
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'ESSAY';
  options?: string[];
  optionsAm?: string[];
  optionsOm?: string[];
  correctOptionIndex?: number;
  correctAnswerText?: string;
  rubric?: string;
  points: number;
  topicTag?: string;
}

export interface Assessment {
  id: string;
  courseId: string;
  title: string;
  titleAm: string;
  titleOm?: string;
  type: 'QUIZ' | 'EXAM';
  timeLimitMinutes: number;
  passingScore: number;
  shuffleQuestions?: boolean;
  maxAttempts?: number;
  availableFrom?: string;
  availableUntil?: string;
  allowStudentReview?: boolean;
  questions: AssessmentQuestion[];
}

export interface ExamDraft {
  id: string;
  studentId: string;
  assessmentId: string;
  answers: Record<string, string | number>;
  startedAt: string;
  updatedAt: string;
}

export interface ExamAttempt {
  id: string;
  studentId: string;
  studentName: string;
  assessmentId: string;
  assessmentTitle?: string;
  assessmentTitleAm?: string;
  courseId: string;
  academicYearId?: string;
  score: number;
  maxScore: number;
  passed: boolean;
  needsManualGrading?: boolean;
  gradesReleased?: boolean;
  submittedAt: string;
  answers: Record<string, string | number>;
  questionScores?: Record<string, number>;
  teacherFeedback?: string;
  gradedBy?: string;
  gradedAt?: string;
}

export interface AttendanceRecord {
  studentId: string;
  studentName: string;
  baptismalName: string;
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
  note?: string;
}

export interface AttendanceSession {
  id: string;
  courseId: string;
  courseTitle: string;
  teacherId: string;
  sessionDate: string;
  cohort: string;
  records: AttendanceRecord[];
}

export interface AttendanceExcuseRequest {
  id: string;
  studentId: string;
  studentName: string;
  courseId: string;
  courseTitle?: string;
  sessionDate: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Mezmur {
  id: string;
  title: string;
  titleAm: string;
  titleOm?: string;
  artistChoir: string;
  artistChoirAm: string;
  category: string;
  language: 'AMHARIC' | 'GEEZ' | 'OROMO' | 'TIGRINYA';
  audioUrl: string;
  audioFileId?: string;
  audioFileName?: string;
  duration: string;
  coverImage: string;
  lyricsGeEz: string;
  lyricsAm?: string;
  lyricsOm?: string;
  lyricsEn?: string;
  copyrightSource?: string;
  rehearsalNote?: string;
  isPublished: boolean;
  plays: number;
}

export interface MezmurMemorizationRecord {
  userId: string;
  mezmurId: string;
  memorizedVerseIndices: number[];
  songMemorized: boolean;
  updatedAt: string;
}

export interface MezmurCategory {
  id: string;
  name: string;
  nameAm: string;
  nameOm?: string;
  description?: string;
}

export interface Playlist {
  id: string;
  name: string;
  nameAm: string;
  nameOm?: string;
  description?: string;
  ownerId: string;
  isPublic: boolean;
  mezmurIds: string[];
}

export interface RehearsalSchedule {
  id: string;
  title: string;
  titleAm: string;
  titleOm: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  location: string;
  choirGroup: string;
  featuredMezmurIds?: string[];
  notes?: string;
  createdAt: string;
}

export interface MezmurSubmission {
  id: string;
  studentId: string;
  studentName: string;
  title: string;
  titleAm: string;
  titleOm?: string;
  language: 'AMHARIC' | 'GEEZ' | 'OROMO' | 'TIGRINYA';
  category: string;
  lyrics: string;
  sourceNote?: string;
  status: 'PENDING' | 'APPROVED' | 'PROMOTED' | 'REJECTED';
  reviewNote?: string;
  promotedMezmurId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  titleAm: string;
  titleOm?: string;
  body: string;
  bodyAm: string;
  bodyOm?: string;
  category: 'EVENT' | 'EXAM' | 'GENERAL' | 'FEAST';
  date: string;
  author: string;
  authorId?: string;
  courseId?: string;
  targetRoles?: UserRole[];
  targetCohorts?: string[];
  isPinned?: boolean;
  publishAt?: string;
  expiresAt?: string;
}

export interface SchoolEvent {
  id: string;
  title: string;
  titleAm: string;
  titleOm: string;
  description: string;
  descriptionAm: string;
  descriptionOm: string;
  eventDate: string;
  startTime: string;
  endTime?: string;
  location: string;
  category: 'LITURGY' | 'FEAST' | 'ACADEMIC' | 'REHEARSAL' | 'COMMUNITY';
  isPublic: boolean;
  createdBy: string;
}

export interface DailyVerse {
  id: string;
  reference: string;
  referenceAm: string;
  referenceOm: string;
  textEn: string;
  textAm: string;
  textOm: string;
  reflectionEn?: string;
  reflectionAm?: string;
  reflectionOm?: string;
  activeDate: string;
  updatedAt: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: 'NEW' | 'READ' | 'REPLIED' | 'ARCHIVED';
  adminNote?: string;
  createdAt: string;
}

export interface SiteFaqItem {
  id: string;
  questionAm: string;
  questionEn: string;
  questionOm: string;
  answerAm: string;
  answerEn: string;
  answerOm: string;
  orderIndex: number;
}

export interface SiteGalleryItem {
  id: string;
  titleAm: string;
  titleEn: string;
  titleOm: string;
  imageUrl: string;
  category: string;
  caption?: string;
}

export interface SiteContent {
  aboutAm: string;
  aboutEn: string;
  aboutOm: string;
  privacyAm: string;
  privacyEn: string;
  privacyOm: string;
  termsAm: string;
  termsEn: string;
  termsOm: string;
  faqs: SiteFaqItem[];
  gallery: SiteGalleryItem[];
  updatedAt: string;
}

export interface SchoolSettings {
  schoolNameAm: string;
  schoolNameEn: string;
  schoolNameOm: string;
  parishNameAm: string;
  parishNameEn: string;
  parishNameOm: string;
  logoUrl: string;
  registrationOpen: boolean;
  maintenanceMode: boolean;
  maintenanceMessage?: string;
  studentIdFormat: string;
  contactEmail: string;
  contactPhone: string;
  addressAm: string;
  addressEn: string;
  addressOm: string;
  retentionDaysAuditLogs: number;
  retentionDaysAiHistory: number;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  details: string;
  targetId?: string;
  sensitiveRead?: boolean;
  timestamp: string;
}

export interface StoredFileMeta {
  id: string;
  originalName: string;
  storedFileName: string;
  mimeType: string;
  size: number;
  visibility: 'PUBLIC' | 'AUTHENTICATED' | 'COURSE' | 'ADMIN';
  courseId?: string;
  uploadedBy: string;
  createdAt: string;
}

export interface SessionEntry {
  sidHash: string;
  userId: string;
  roleOverride?: UserRole;
  csrfToken: string;
  userAgent: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

export interface PasswordResetRecord {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  expiresAt: string;
  usedAt?: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: 'GRADE' | 'ATTENDANCE' | 'ANNOUNCEMENT' | 'REGISTRATION' | 'ACHIEVEMENT' | 'CERTIFICATE' | 'MEZMUR' | 'SYSTEM';
  titleAm: string;
  titleEn: string;
  titleOm: string;
  bodyAm: string;
  bodyEn: string;
  bodyOm: string;
  linkTab?: string;
  read: boolean;
  createdAt: string;
}

export interface DataRequestRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  type: 'EXPORT' | 'DELETION';
  reason?: string;
  status: 'PENDING' | 'COMPLETED' | 'REJECTED';
  adminNote?: string;
  createdAt: string;
  resolvedAt?: string;
}

export type AiMode = 'LESSON_QA' | 'BIBLE_SIMPLE' | 'QUIZ_PREP';

export interface AiConfig {
  enabled: boolean;
  dailyLimitPerStudent: number;
  monthlyGlobalLimit: number;
  allowQuizPrep: boolean;
  allowBibleExplanation: boolean;
  maxContextLessons: number;
  retentionDays: number;
  updatedAt: string;
  updatedBy: string;
}

export interface AiUserUsage {
  userId: string;
  userName: string;
  email: string;
  role: UserRole;
  dailyDate: string;
  dailyCount: number;
  totalCount: number;
  lastUsedAt: string;
}

export interface AiUsageLog {
  id: string;
  userId: string;
  userName: string;
  mode: AiMode;
  lang: SupportedLang;
  courseId?: string;
  lessonId?: string;
  promptPreview: string;
  replyPreview?: string;
  uncertain: boolean;
  reviewedByAdmin?: boolean;
  adminReviewNote?: string;
  feedback?: 'UP' | 'DOWN';
  timestamp: string;
}

export interface AiConversationMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  text: string;
  mode?: AiMode;
  lang: SupportedLang;
  courseId?: string;
  lessonId?: string;
  citedSources?: string[];
  citedLessons?: { id: string; courseId: string; title: string }[];
  uncertain?: boolean;
  feedback?: 'UP' | 'DOWN';
  timestamp: string;
}

export interface AiUsageState {
  monthlyMonth: string;
  monthlyCount: number;
  users: Record<string, AiUserUsage>;
  logs: AiUsageLog[];
}

export type AchievementCategory = 'COURSE' | 'MEZMUR' | 'ATTENDANCE' | 'STREAK';
export type AchievementTier = 'BRONZE' | 'SILVER' | 'GOLD';
export type AchievementBadgeIcon = 'GRADUATION' | 'MUSIC' | 'CALENDAR' | 'FLAME' | 'AWARD' | 'BOOK';

export interface AchievementRule {
  id: string;
  code: string;
  category: AchievementCategory;
  threshold: number;
  title: string;
  titleAm: string;
  titleOm: string;
  description: string;
  descriptionAm: string;
  descriptionOm: string;
  badgeIcon: AchievementBadgeIcon;
  tier: AchievementTier;
  isEnabled: boolean;
  updatedAt: string;
}

export interface StudentAchievement {
  id: string;
  studentId: string;
  ruleId: string;
  ruleCode: string;
  earnedAt: string;
}

export interface StudentLearningStreak {
  userId: string;
  currentStreak: number;
  longestStreak: number;
  activeDates: string[];
  lastActiveDate: string;
}

export interface CertificateTemplate {
  id: string;
  name: string;
  nameAm: string;
  nameOm: string;
  schoolNameAm: string;
  schoolNameEn: string;
  schoolNameOm: string;
  headerTitleAm: string;
  headerTitleEn: string;
  headerTitleOm: string;
  bodyStatementAm: string;
  bodyStatementEn: string;
  bodyStatementOm: string;
  signatoryLeftTitleAm: string;
  signatoryLeftTitleEn: string;
  signatoryLeftTitleOm: string;
  signatoryRightTitleAm: string;
  signatoryRightTitleEn: string;
  signatoryRightTitleOm: string;
  primaryColor: string;
  accentColor: string;
  isDefault: boolean;
  updatedAt: string;
}

export interface IssuedCertificate {
  id: string;
  certificateCode: string;
  studentId: string;
  studentName: string;
  baptismalName?: string;
  courseId: string;
  courseTitle: string;
  courseTitleAm: string;
  courseTitleOm?: string;
  templateId: string;
  gradeScorePercent: number;
  gradeLabel: string;
  completionDate: string;
  issuedAt: string;
  status: 'VALID' | 'REVOKED';
  revokedAt?: string;
  revokedBy?: string;
  revokeReason?: string;
}

export interface StoreData {
  users: UserRecord[];
  academicYears: AcademicYear[];
  academicTerms: AcademicTerm[];
  courses: Course[];
  modules: CourseModule[];
  lessons: Lesson[];
  enrollments: Enrollment[];
  lessonNotes: StudentLessonNote[];
  assessments: Assessment[];
  examDrafts: ExamDraft[];
  examAttempts: ExamAttempt[];
  attendanceSessions: AttendanceSession[];
  attendanceExcuses: AttendanceExcuseRequest[];
  mezmurs: Mezmur[];
  mezmurMemorizations: MezmurMemorizationRecord[];
  mezmurCategories: MezmurCategory[];
  playlists: Playlist[];
  rehearsalSchedules: RehearsalSchedule[];
  mezmurSubmissions: MezmurSubmission[];
  announcements: Announcement[];
  events: SchoolEvent[];
  dailyVerses: DailyVerse[];
  contactMessages: ContactMessage[];
  siteContent: SiteContent;
  schoolSettings: SchoolSettings;
  rolePermissions: Record<UserRole, RolePermissionMatrix>;
  auditLogs: AuditLog[];
  files: StoredFileMeta[];
  sessions: Record<string, SessionEntry>;
  passwordResets: PasswordResetRecord[];
  notifications: NotificationItem[];
  dataRequests: DataRequestRecord[];
  aiConfig: AiConfig;
  aiUsage: AiUsageState;
  aiConversations: AiConversationMessage[];
  achievementRules: AchievementRule[];
  studentAchievements: StudentAchievement[];
  learningStreaks: Record<string, StudentLearningStreak>;
  certificateTemplates: CertificateTemplate[];
  issuedCertificates: IssuedCertificate[];
}
