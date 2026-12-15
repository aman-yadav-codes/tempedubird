import type { SchemaNode } from "./types";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  stripHtmlForSchema,
  toAbsoluteImageUrl,
  toAbsoluteUrl,
} from "./site-config";

export interface JobPostingSchemaInput {
  job: Record<string, any>;
  employer?: Record<string, any> | null;
  canonicalUrl: string;
  origin?: string;
  defaultCurrency?: string;
}

function normalizeEmploymentType(raw: string | null | undefined): string {
  const val = String(raw || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (val.includes("PART")) return "PART_TIME";
  if (val.includes("CONTRACT")) return "CONTRACTOR";
  if (val.includes("TEMP")) return "TEMPORARY";
  if (val.includes("INTERN")) return "INTERN";
  if (val.includes("VOLUNTEER")) return "VOLUNTEER";
  return "FULL_TIME";
}

function parseSalaryRange(
  salaryRange: string | null | undefined,
  currency: string = "INR"
): SchemaNode | undefined {
  if (!salaryRange) return undefined;
  const nums = String(salaryRange).match(/\d[\d,]*/g);
  if (!nums || nums.length === 0) return undefined;

  const parsed = nums
    .map((n) => Number(n.replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (parsed.length === 0) return undefined;

  const lower = String(salaryRange).toLowerCase();
  const multiplier = lower.includes("lpa") || lower.includes("lakh") ? 100000 : lower.includes("k") ? 1000 : 1;
  const minVal = parsed[0] * multiplier;
  const maxVal = parsed.length > 1 ? parsed[1] * multiplier : undefined;

  const unitText = lower.includes("year") || lower.includes("annum") || lower.includes("lpa")
    ? "YEAR"
    : lower.includes("hour") || lower.includes("hr")
      ? "HOUR"
      : "MONTH";

  return {
    "@type": "MonetaryAmount",
    currency,
    value:
      maxVal && maxVal > minVal
        ? {
            "@type": "QuantitativeValue",
            minValue: minVal,
            maxValue: maxVal,
            unitText,
          }
        : {
            "@type": "QuantitativeValue",
            value: minVal,
            unitText,
          },
  };
}

export function buildJobPostingSchema(input: JobPostingSchemaInput): SchemaNode {
  const { job, employer, canonicalUrl } = input;
  const origin = input.origin || DEFAULT_PRODUCTION_SITE_URL;
  const absUrl = toAbsoluteUrl(canonicalUrl, origin) || origin;
  const currency = (input.defaultCurrency || "INR").toUpperCase();

  const datePosted =
    job.created_at && !isNaN(new Date(job.created_at).getTime())
      ? new Date(job.created_at).toISOString().split("T")[0]
      : undefined;

  const validThrough =
    job.deadline && !isNaN(new Date(job.deadline).getTime())
      ? new Date(job.deadline).toISOString().split("T")[0]
      : undefined;

  const isRemote =
    String(job.work_mode || "").toLowerCase().includes("remote") ||
    String(job.work_mode || "").toLowerCase().includes("work from home");

  const employerName =
    employer?.name || job.institution_name || job.company_name || "Employer";
  const employerLogo = toAbsoluteImageUrl(employer?.logo_url, origin);
  const employerSlug = employer?.slug || job.business_slug || job.institution_slug;

  const descriptionParts = [
    job.description,
    job.requirements ? `Requirements: ${job.requirements}` : null,
    job.benefits ? `Benefits: ${job.benefits}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");

  const city = employer?.city || job.location || "India";
  const state = employer?.state || undefined;

  return {
    "@type": "JobPosting",
    "@id": `${absUrl}#job`,
    title: String(job.title || job.name || "Job Opening").trim(),
    description: stripHtmlForSchema(descriptionParts, 2500),
    url: absUrl,
    ...(datePosted ? { datePosted } : {}),
    ...(validThrough ? { validThrough } : {}),
    employmentType: normalizeEmploymentType(job.employment_type),
    hiringOrganization: {
      "@type": "Organization",
      name: String(employerName).trim(),
      ...(employerSlug ? { sameAs: toAbsoluteUrl(`/business/${employerSlug}`, origin) } : {}),
      ...(employerLogo ? { logo: employerLogo } : {}),
    },
    ...(isRemote
      ? {
          jobLocationType: "TELECOMMUTE",
          applicantLocationRequirements: {
            "@type": "Country",
            name: "India",
          },
        }
      : {
          jobLocation: {
            "@type": "Place",
            address: {
              "@type": "PostalAddress",
              addressLocality: String(city).trim(),
              addressRegion: state,
              addressCountry: employer?.country_code || "IN",
            },
          },
        }),
    baseSalary: parseSalaryRange(job.salary_range, currency),
  };
}
