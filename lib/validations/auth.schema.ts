// lib/validations/auth.schema.ts
// Zod schemas for all authentication-related inputs.

import { z } from "zod";

export const WORLDWIDE_COUNTRY_CODES: Array<{ iso: string; name: string; dialCode: string }> = [
  { iso: "INTL", name: "Any / With +Code", dialCode: "" },
  { iso: "IN", name: "India", dialCode: "+91" },
  { iso: "US", name: "United States", dialCode: "+1" },
  { iso: "ZA", name: "South Africa", dialCode: "+27" },
  { iso: "GB", name: "United Kingdom", dialCode: "+44" },
  { iso: "AE", name: "United Arab Emirates", dialCode: "+971" },
  { iso: "AU", name: "Australia", dialCode: "+61" },
  { iso: "CA", name: "Canada", dialCode: "+1" },
  { iso: "SG", name: "Singapore", dialCode: "+65" },
  { iso: "DE", name: "Germany", dialCode: "+49" },
  { iso: "FR", name: "France", dialCode: "+33" },
  { iso: "SA", name: "Saudi Arabia", dialCode: "+966" },
  { iso: "NZ", name: "New Zealand", dialCode: "+64" },
  { iso: "NG", name: "Nigeria", dialCode: "+234" },
  { iso: "KE", name: "Kenya", dialCode: "+254" },
  { iso: "PK", name: "Pakistan", dialCode: "+92" },
  { iso: "BD", name: "Bangladesh", dialCode: "+880" },
  { iso: "NP", name: "Nepal", dialCode: "+977" },
  { iso: "LK", name: "Sri Lanka", dialCode: "+94" },
  { iso: "MY", name: "Malaysia", dialCode: "+60" },
  { iso: "ID", name: "Indonesia", dialCode: "+62" },
  { iso: "PH", name: "Philippines", dialCode: "+63" },
  { iso: "TH", name: "Thailand", dialCode: "+66" },
  { iso: "VN", name: "Vietnam", dialCode: "+84" },
  { iso: "JP", name: "Japan", dialCode: "+81" },
  { iso: "KR", name: "South Korea", dialCode: "+82" },
  { iso: "CN", name: "China", dialCode: "+86" },
  { iso: "IT", name: "Italy", dialCode: "+39" },
  { iso: "ES", name: "Spain", dialCode: "+34" },
  { iso: "NL", name: "Netherlands", dialCode: "+31" },
  { iso: "CH", name: "Switzerland", dialCode: "+41" },
  { iso: "SE", name: "Sweden", dialCode: "+46" },
  { iso: "NO", name: "Norway", dialCode: "+47" },
  { iso: "DK", name: "Denmark", dialCode: "+45" },
  { iso: "IE", name: "Ireland", dialCode: "+353" },
  { iso: "PT", name: "Portugal", dialCode: "+351" },
  { iso: "PL", name: "Poland", dialCode: "+48" },
  { iso: "TR", name: "Turkey", dialCode: "+90" },
  { iso: "EG", name: "Egypt", dialCode: "+20" },
  { iso: "BR", name: "Brazil", dialCode: "+55" },
  { iso: "MX", name: "Mexico", dialCode: "+52" },
  { iso: "AR", name: "Argentina", dialCode: "+54" },
  { iso: "RU", name: "Russia", dialCode: "+7" },
  { iso: "QA", name: "Qatar", dialCode: "+974" },
  { iso: "KW", name: "Kuwait", dialCode: "+965" },
  { iso: "OM", name: "Oman", dialCode: "+968" },
  { iso: "BH", name: "Bahrain", dialCode: "+973" },
  { iso: "IL", name: "Israel", dialCode: "+972" },
];

/**
 * Normalizes any worldwide phone input by keeping an optional leading '+'
 * and stripping spaces, dashes, parentheses, and dots.
 * When `dialCode` is provided and `rawPhone` doesn't start with '+',
 * strips a single national trunk leading '0' (when subscriber digits remain)
 * and prepends `dialCode`.
 */
export function normalizeWorldwidePhone(rawPhone: string, dialCode?: string): string {
  const trimmed = String(rawPhone || "").trim();
  if (!trimmed) return "";

  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";

  if (hasPlus) {
    return `+${digits}`;
  }

  const dialDigits = String(dialCode || "").replace(/\D/g, "");
  if (dialDigits) {
    const subscriber = digits.startsWith("0") && digits.length > 6 ? digits.replace(/^0+/, "") : digits;
    if (!subscriber) return "";
    return `+${dialDigits}${subscriber}`;
  }

  return digits;
}

export function isValidWorldwidePhone(normalizedPhone: string): boolean {
  if (!normalizedPhone || !/^\+?\d+$/.test(normalizedPhone)) return false;
  const digits = normalizedPhone.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 15;
}

// --- Login --------------------------------------------------------------------

export const loginSchema = z.object({
  email: z.string().min(1, "Email or phone number is required"),
  password: z.string().min(1, "Password is required"),
});

export type LoginInput = z.infer<typeof loginSchema>;

// --- Register -----------------------------------------------------------------

export const registerSchema = z
  .object({
    full_name: z
      .string()
      .max(100, "Full name too long")
      .optional()
      .nullable()
      .or(z.literal("")),
    email: z
      .union([z.string().email("Invalid email address"), z.literal(""), z.null()])
      .optional()
      .nullable(),
    phone: z
      .string()
      .trim()
      .refine(
        (val) => isValidWorldwidePhone(normalizeWorldwidePhone(val)),
        "Please enter a valid phone number (6 to 15 digits, optional +country code)"
      ),
    password: z
      .string()
      .min(6, "Password must be at least 6 characters")
      .max(100, "Password too long"),
    confirmPassword: z.string().optional().nullable().or(z.literal("")),
    role_id: z.coerce.number().int().positive().optional().nullable(),
    role_code: z.string().trim().min(1).max(80).optional().nullable(),
    referral_code: z.string().trim().optional().nullable(),
    designation_id: z.coerce.number().int().positive().optional().nullable(),
    is_teacher: z.boolean().optional(),
    teacher_type: z.enum(["individual_teacher", "institute_teacher"]).optional().nullable(),
    institution_id: z.coerce.number().int().positive().optional().nullable(),
    under_institution_id: z.coerce.number().int().positive().optional().nullable(),
  })
  .refine((data) => !data.confirmPassword || data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type RegisterInput = z.infer<typeof registerSchema>;
