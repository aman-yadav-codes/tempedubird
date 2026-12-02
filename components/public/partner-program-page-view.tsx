import Link from "next/link";
import { ArrowRight, CheckCircle2, Globe, Sparkles, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SeoBreadcrumbs } from "@/components/ui/seo-breadcrumbs";

export interface PartnerTrack {
  badge: string;
  title: string;
  subtitle: string;
  highlights: string[];
  ctaLabel?: string;
}

export interface PartnerBenefit {
  title: string;
  description: string;
}

export interface PartnerStep {
  step: string;
  title: string;
  description: string;
}

export interface PartnerProgramConfig {
  breadcrumbLabel: string;
  badgeText: string;
  heroTitle: string;
  heroSubtitle: string;
  ctaHref: string;
  ctaLabel: string;
  secondaryCtaHref?: string;
  secondaryCtaLabel?: string;
  sectionTitle: string;
  sectionSubtitle: string;
  tracks: PartnerTrack[];
  benefitsTitle: string;
  benefits: PartnerBenefit[];
  stepsTitle: string;
  steps: PartnerStep[];
  bottomTitle: string;
  bottomDescription: string;
}

export function PartnerProgramPageView({ config }: { config: PartnerProgramConfig }) {
  return (
    <div className="min-h-screen bg-background pb-20">
      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950/90 text-white py-14 sm:py-20 border-b border-white/10">
        <div className="container mx-auto px-4 max-w-6xl space-y-6">
          <div className="opacity-90 [&_a]:text-slate-300 [&_span]:text-white [&_svg]:text-slate-400">
            <SeoBreadcrumbs items={[{ label: config.breadcrumbLabel }]} />
          </div>

          <div className="max-w-3xl space-y-4">
            <Badge className="bg-amber-500/20 text-amber-300 border-amber-400/30 font-bold text-xs gap-1.5 px-3 py-1">
              <Sparkles className="size-3.5" />
              <span>{config.badgeText}</span>
            </Badge>
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
              {config.heroTitle}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {config.heroSubtitle}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link href={config.ctaHref}>
                <Button size="lg" className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm rounded-xl gap-2 cursor-pointer">
                  <span>{config.ctaLabel}</span>
                  <ArrowRight className="size-4" />
                </Button>
              </Link>
              {config.secondaryCtaHref && config.secondaryCtaLabel && (
                <Link href={config.secondaryCtaHref}>
                  <Button
                    size="lg"
                    variant="outline"
                    className="bg-white/10 hover:bg-white/20 text-white border-white/25 font-bold text-xs sm:text-sm rounded-xl cursor-pointer"
                  >
                    {config.secondaryCtaLabel}
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-6xl space-y-16 pt-12">
        {/* Program Tracks / Tiers */}
        <section className="space-y-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
              {config.sectionTitle}
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              {config.sectionSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {config.tracks.map((track) => (
              <div
                key={track.title}
                className="rounded-2xl border bg-card p-6 shadow-xs flex flex-col justify-between space-y-5 hover:border-primary/50 transition-all"
              >
                <div className="space-y-3">
                  <Badge variant="secondary" className="text-[11px] font-bold">
                    {track.badge}
                  </Badge>
                  <h3 className="text-lg font-extrabold text-foreground">{track.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{track.subtitle}</p>
                  <ul className="space-y-2 pt-2 text-xs text-foreground/90">
                    {track.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link href={config.ctaHref} className="pt-3 border-t block">
                  <Button variant="outline" size="sm" className="w-full h-9 rounded-xl font-bold text-xs gap-1.5 cursor-pointer">
                    <span>{track.ctaLabel || config.ctaLabel}</span>
                    <ArrowRight className="size-3.5" />
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* Key Benefits */}
        <section className="rounded-3xl border bg-muted/30 p-6 sm:p-8 space-y-6">
          <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
            {config.benefitsTitle}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {config.benefits.map((b) => (
              <div key={b.title} className="rounded-2xl border bg-card p-5 space-y-2 shadow-2xs">
                <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <ShieldCheck className="size-4" />
                </div>
                <h3 className="text-sm font-bold text-foreground">{b.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{b.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Onboarding Process */}
        <section className="space-y-6">
          <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
            {config.stepsTitle}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {config.steps.map((s) => (
              <div key={s.step} className="rounded-2xl border bg-card p-5 space-y-2.5">
                <span className="inline-flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-black">
                  {s.step}
                </span>
                <h3 className="text-sm font-bold text-foreground">{s.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{s.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="rounded-3xl border bg-gradient-to-r from-slate-900 to-slate-800 text-white p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400">
              <Globe className="size-4" />
              <span>Multi-Country Ecosystem</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black">{config.bottomTitle}</h3>
            <p className="text-xs sm:text-sm text-slate-300">{config.bottomDescription}</p>
          </div>
          <Link href={config.ctaHref} className="shrink-0">
            <Button size="lg" className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl gap-2 cursor-pointer">
              <span>{config.ctaLabel}</span>
              <ArrowRight className="size-4" />
            </Button>
          </Link>
        </section>
      </div>
    </div>
  );
}
