import { z } from "zod";
import { isValidWorldwidePhone, normalizeWorldwidePhone } from "./auth.schema";
import { capitalize } from "@/lib/utils/capitalize";

const emptyToNull = (value: unknown) => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }

  return value ?? null;
};

const nullableString = (max: number) =>
  z.preprocess(
    emptyToNull,
    z.string().max(max).nullable().optional()
  );

const capitalizedString = (max: number) =>
  z.string().trim().min(1).max(max).transform(capitalize);

const nullableCapitalizedString = (max: number) =>
  z.preprocess(
    emptyToNull,
    z.union([z.string().max(max).transform(capitalize), z.null()]).optional()
  );

const nullableUrl = z.preprocess(
  emptyToNull,
  z.union([z.string().max(2000), z.null()]).optional()
);

const nullableNumber = z.preprocess(
  emptyToNull,
  z.union([z.coerce.number().finite(), z.null()]).optional()
);

const optionalPositiveInt = z.preprocess(
  emptyToNull,
  z.union([z.coerce.number().int().positive(), z.null()]).optional()
);

const monthSchema = z.coerce.number().int().min(1).max(12);
const yearSchema = z.coerce.number().int().min(1900).max(2100);
const teacherTypeSchema = z.enum(["individual_teacher", "institute_teacher"]);
const userDocumentSchema = z.object({
  document_type: z.string().trim().min(1).max(100).transform((value) => value.toUpperCase()),
  document_number: z.preprocess(
    emptyToNull,
    z.union([z.string().max(100).transform((value) => value.toUpperCase()), z.null()]).optional()
  ),
  file_url: z.string().trim().min(1, "Document file is required"),
  public_id: nullableString(500),
  resource_type: nullableString(50),
  is_verified: z.boolean().default(false),
});

const salaryComponentSchema = z.object({
  label: z.string().trim().min(1, "Salary label is required").max(120).transform(capitalize),
  amount: z.coerce.number().finite().min(0, "Amount must be zero or more"),
  type: z.string().optional(),
});

const salaryAccountSchema = z.object({
  payment_mode: z.preprocess(emptyToNull, z.string().max(50).optional().nullable()),
  bank_name: z.preprocess(emptyToNull, z.string().max(120).optional().nullable()),
  account_holder_name: z.preprocess(emptyToNull, z.string().max(150).optional().nullable()),
  account_number: z.preprocess(emptyToNull, z.string().max(60).optional().nullable()),
  ifsc_code: z.preprocess(emptyToNull, z.string().max(30).optional().nullable()),
  branch_name: z.preprocess(emptyToNull, z.string().max(120).optional().nullable()),
  account_type: z.preprocess(emptyToNull, z.string().max(30).optional().nullable()),
  upi_id: z.preprocess(emptyToNull, z.string().max(100).optional().nullable()),
  pan_number: z.preprocess(emptyToNull, z.string().max(30).optional().nullable()),
  uan_number: z.preprocess(emptyToNull, z.string().max(50).optional().nullable()),
  esi_number: z.preprocess(emptyToNull, z.string().max(50).optional().nullable()),
}).optional().nullable();

const commissionRuleSchema = z.object({
  id: z.string().optional(),
  condition_trigger: z.string().trim().min(1).default("successful_enrollment"),
  condition_label: z.string().trim().optional().default(""),
  reward_type: z.enum(["PERCENTAGE", "FIXED_AMOUNT"]).default("PERCENTAGE"),
  rate: z.preprocess(emptyToNull, z.union([z.string(), z.number(), z.null()]).optional()),
  minimum_threshold: z.preprocess(emptyToNull, z.union([z.string(), z.number(), z.null()]).optional()),
  payout_frequency: z.string().trim().optional().default("MONTHLY"),
  notes: z.preprocess(emptyToNull, z.union([z.string().max(1000), z.null()]).optional()),
});

const commissionSchema = z.object({
  commission_type: z.string().trim().default("RULES_BASED"),
  commission_rate: z.preprocess(emptyToNull, z.union([z.string(), z.number(), z.null()]).optional()),
  commission_trigger: z.string().trim().optional().default("course_admission"),
  minimum_threshold: z.preprocess(emptyToNull, z.union([z.string(), z.number(), z.null()]).optional()),
  payout_frequency: z.string().trim().optional().default("MONTHLY"),
  notes: z.preprocess(emptyToNull, z.union([z.string().max(2000), z.null()]).optional()),
  rules: z.array(commissionRuleSchema).optional().default([]),
}).optional().nullable();

export const adminCreateUserSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(150, "Full name is too long")
    .transform(capitalize),
  email: z.preprocess(
    emptyToNull,
    z
      .union([
        z.string().trim().email("Invalid email address").max(150, "Email is too long").toLowerCase(),
        z.null(),
      ])
      .optional()
  ),
  phone: z.preprocess(
    emptyToNull,
    z
      .union([
        z
          .string()
          .trim()
          .transform((val) => normalizeWorldwidePhone(val))
          .refine(
            (val) => isValidWorldwidePhone(val),
            "Enter a valid phone number (6 to 15 digits, optional +country code)"
          ),
        z.null(),
      ])
      .optional()
  ),
  avatar_url: nullableUrl,
  role_id: optionalPositiveInt,
  is_active: z.boolean().default(true),
  is_verified: z.boolean().default(false),
  is_profile_complete: z.boolean().default(false),
  profile: z
    .object({
      about: nullableCapitalizedString(2000),
      is_teacher: z.boolean().default(false),
      teacher_type: z.preprocess(
        emptyToNull,
        teacherTypeSchema.nullable().optional()
      ),
      under_institution_id: optionalPositiveInt,
      institution_ids: z.array(z.coerce.number().int().positive()).default([]),
      designation_id: optionalPositiveInt,
      gender: z.preprocess(
        emptyToNull,
        z.union([z.string().max(20).transform((val) => val.toLowerCase()), z.null()]).optional()
      ),
      joining_date: z.preprocess(
        emptyToNull,
        z.union([z.string().max(50), z.null()]).optional()
      ),
      date_of_birth: z.preprocess(
        emptyToNull,
        z.union([z.string().max(50), z.null()]).optional()
      ),
      shift_timing: z.preprocess(
        emptyToNull,
        z.union([z.string().max(100), z.null()]).optional()
      ),
      employment_status: z.preprocess(
        emptyToNull,
        z.union([z.string().max(50).transform((val) => val.toUpperCase()), z.null()]).optional()
      ),
      hourly_charges: z.preprocess(
        (val) => {
          if (val === "" || val === null || val === undefined) return null;
          if (typeof val === "string") {
            const trimmed = val.trim();
            return trimmed === "" ? null : Number(trimmed);
          }
          return val;
        },
        z.union([z.number().nonnegative(), z.null()]).optional()
      ),
    })
    .default({ is_teacher: false, institution_ids: [] }),
  location: z
    .object({
      country: nullableString(150),
      state: nullableString(150),
      city: nullableString(150),
      area: nullableString(150),
      full_address: nullableString(2000),
      formatted_address: nullableString(2000),
      latitude: nullableNumber,
      longitude: nullableNumber,
      pincode: nullableString(20),
      place_id: nullableString(500),
    })
    .nullable()
    .optional(),
  experiences: z
    .array(
      z
        .object({
          job_title: nullableCapitalizedString(150),
          company_id: z.coerce.number().int().nullable().optional(),
          company_name: nullableCapitalizedString(150),
          from_month: z.preprocess(emptyToNull, z.union([monthSchema, z.null()]).optional()),
          from_year: z.preprocess(emptyToNull, z.union([yearSchema, z.null()]).optional()),
          to_month: z.preprocess(emptyToNull, z.union([monthSchema, z.null()]).optional()),
          to_year: z.preprocess(emptyToNull, z.union([yearSchema, z.null()]).optional()),
          is_current: z.boolean().default(false),
        })
        .refine((val) => Boolean(val.job_title || val.company_name), {
          message: "Please provide a job title or company name for each experience entry",
        })
    )
    .max(20)
    .default([]),
  education: z
    .array(
      z.object({
        qualification: capitalizedString(150),
        institution_id: z.coerce.number().int().nullable().optional(),
        institution_name: nullableCapitalizedString(200),
        from_year: z.preprocess(emptyToNull, z.union([yearSchema, z.null()]).optional()),
        to_year: z.preprocess(emptyToNull, z.union([yearSchema, z.null()]).optional()),
      })
    )
    .max(20)
    .default([]),
  certifications: z
    .array(
      z.object({
        name: capitalizedString(200),
        issued_authority: nullableCapitalizedString(200),
        duration: nullableString(100),
      })
    )
    .max(30)
    .default([]),
  documents: z.array(userDocumentSchema).max(50).default([]),
  salary_components: z.array(salaryComponentSchema.passthrough()).max(30).default([]),
  salary_account: salaryAccountSchema,
  salary_frequency: z.preprocess(emptyToNull, z.string().max(30).optional().nullable()),
  salary_notes: z.preprocess(emptyToNull, z.string().max(2000).optional().nullable()),
  commission: commissionSchema,
  teaching_categories: z
    .array(z.coerce.number().int().positive())
    .default([]),
  teaching_subjects: z
    .array(z.coerce.number().int().positive())
    .default([]),
}).superRefine((data, ctx) => {
  if (data.profile.is_teacher && !data.profile.teacher_type) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["profile", "teacher_type"],
      message: "Select a teacher type",
    });
  }
});

export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;
