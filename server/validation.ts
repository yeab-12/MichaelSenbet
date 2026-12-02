import { z } from 'zod';
import type express from 'express';
import { isSafeUrl } from './security.ts';

export function validateBody<T extends z.ZodTypeAny>(schema: T) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const pathStr = firstIssue?.path?.join('.') || 'body';
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: `Invalid input (${pathStr}): ${firstIssue?.message || 'Validation failed'}`,
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    (req as any).validatedBody = parsed.data;
    next();
  };
}

const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must include at least one letter')
  .regex(/[0-9]/, 'Password must include at least one number');

const safeOptionalUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || isSafeUrl(v), 'URL must use http(s) or a valid relative path');

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(160),
  baptismalName: z.string().trim().max(160).optional(),
  email: z.string().trim().email().max(200),
  password: strongPasswordSchema,
  phone: z.string().trim().max(40).optional(),
  spiritualFather: z.string().trim().max(160).optional(),
  baptismStatus: z.enum(['BAPTIZED', 'CATECHUMEN', 'UNKNOWN']).optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be YYYY-MM-DD').optional(),
  guardianName: z.string().trim().max(160).optional(),
  guardianPhone: z.string().trim().max(40).optional(),
  guardianEmail: z.string().trim().email().max(200).optional().or(z.literal('')),
  guardianConsent: z.boolean().optional(),
  cohort: z.string().trim().max(120).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(128),
});

export const googleLoginSchema = z.object({
  idToken: z.string().trim().min(20, 'Valid Firebase ID token is required').max(4096),
  name: z.string().trim().max(160).optional(),
});

export const switchRoleSchema = z.object({
  role: z.enum(['PUBLIC', 'STUDENT', 'TEACHER', 'COURSE_ADMIN', 'MEZMUR_ADMIN', 'SYSTEM_ADMIN']),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(200),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email().max(200),
  token: z.string().trim().min(6).max(128),
  newPassword: strongPasswordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: strongPasswordSchema,
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  baptismalName: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(40).optional(),
  spiritualFather: z.string().trim().max(160).optional(),
  baptismStatus: z.enum(['BAPTIZED', 'CATECHUMEN', 'UNKNOWN']).optional(),
  profilePhotoUrl: safeOptionalUrlSchema.optional(),
  preferredLang: z.enum(['am', 'en', 'om']).optional(),
  notificationPrefs: z
    .object({
      announcements: z.boolean(),
      grades: z.boolean(),
      attendance: z.boolean(),
      mezmurRehearsals: z.boolean(),
      emailAlerts: z.boolean(),
    })
    .optional(),
});

export const adminCreateUserSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(200),
  password: strongPasswordSchema.optional(),
  baptismalName: z.string().trim().max(160).optional(),
  baptismStatus: z.enum(['BAPTIZED', 'CATECHUMEN', 'UNKNOWN']).optional(),
  role: z.enum(['PUBLIC', 'STUDENT', 'TEACHER', 'COURSE_ADMIN', 'MEZMUR_ADMIN', 'SYSTEM_ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'PENDING_APPROVAL', 'REJECTED']).optional(),
  spiritualFather: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(40).optional(),
  cohort: z.string().trim().max(120).optional(),
  gradeLevel: z.string().trim().max(80).optional(),
  canViewPastoralFields: z.boolean().optional(),
});

export const adminUpdateUserSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  baptismalName: z.string().trim().max(160).optional(),
  baptismStatus: z.enum(['BAPTIZED', 'CATECHUMEN', 'UNKNOWN']).optional(),
  role: z.enum(['PUBLIC', 'STUDENT', 'TEACHER', 'COURSE_ADMIN', 'MEZMUR_ADMIN', 'SYSTEM_ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'PENDING_APPROVAL', 'REJECTED']).optional(),
  spiritualFather: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(40).optional(),
  cohort: z.string().trim().max(120).optional(),
  gradeLevel: z.string().trim().max(80).optional(),
  canViewPastoralFields: z.boolean().optional(),
});

export const fileUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(3).max(120),
  dataBase64: z.string().min(4),
  visibility: z.enum(['PUBLIC', 'AUTHENTICATED', 'COURSE', 'ADMIN']).optional(),
  courseId: z.string().trim().max(128).optional(),
});

export const aiChatSchema = z.object({
  message: z.string().trim().min(1).max(1500),
  mode: z.enum(['LESSON_QA', 'BIBLE_SIMPLE', 'QUIZ_PREP']).optional(),
  lang: z.enum(['am', 'en', 'om']).optional(),
  courseId: z.string().trim().max(128).optional(),
  lessonId: z.string().trim().max(128).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(1000),
      })
    )
    .max(12)
    .optional(),
});

export const aiFeedbackSchema = z.object({
  feedback: z.enum(['UP', 'DOWN']),
});

export const contactMessageSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(40).optional(),
  subject: z.string().trim().min(2).max(200),
  message: z.string().trim().min(5).max(3000),
});

export const dataRequestSchema = z.object({
  type: z.enum(['EXPORT', 'DELETION']),
  reason: z.string().trim().max(1000).optional(),
});
