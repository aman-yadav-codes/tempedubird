"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Heart,
  Home,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EMOTIONAL_STORY_PILLARS, REASON_CHAPTERS } from "@/lib/content/reasons-143";
import { cn } from "@/lib/utils";

const PILLAR_ICONS = [Heart, Users, Clock, Sun, ShieldCheck, Sparkles];

export function Reasons143PageView() {
  const [activeChapterId, setActiveChapterId] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [showAllReasons, setShowAllReasons] = useState(false);

  const numberedChapters = useMemo(() => {
    let running = 1;
    return REASON_CHAPTERS.map((chapter) => {
      const items = chapter.reasons.map((text) => ({
        number: running++,
        text,
      }));
      return { ...chapter, items };
    });
  }, []);

  const filteredChapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    return numberedChapters
      .filter((ch) => activeChapterId === "all" || ch.id === activeChapterId)
      .map((ch) => ({
        ...ch,
        items: q
          ? ch.items.filter(
              (item) =>
                item.text.toLowerCase().includes(q) ||
                String(item.number) === q
            )
          : ch.items,
      }))
      .filter((ch) => ch.items.length > 0);
  }, [numberedChapters, activeChapterId, query]);

  const totalMatchingReasons = useMemo(
    () => filteredChapters.reduce((sum, ch) => sum + ch.items.length, 0),
    [filteredChapters]
  );

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Emotional Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-sky-50/90 via-rose-50/25 to-white border-b border-slate-100 py-14 sm:py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <div className="flex items-center justify-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0066EE] transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to Home</span>
            </Link>
          </div>

          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-50 border border-rose-200/80 text-rose-700 text-xs font-extrabold shadow-2xs">
            <Heart className="size-3.5 fill-rose-500 text-rose-500" />
            <span>143 Means &ldquo;I Love You &amp; I Miss You&rdquo; &middot; A Tribute to Local Shops</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-950 leading-[1.12]">
            <span className="text-[#0066EE]">143</span> Reasons to Love Your{" "}
            <span className="text-rose-600">Neighbourhood Businesses</span>
          </h1>

          <p className="text-base sm:text-lg text-slate-700 max-w-3xl mx-auto leading-relaxed font-medium">
            Behind every shutter that lifts at 6 AM in your lane is not a warehouse or an
            algorithm. It is a father hoping to pay school fees, a mother packing warmth into every
            parcel, a shopkeeper who remembers your name, and a street that stays bright because
            they never stopped showing up for you.
          </p>

          <div className="max-w-2xl mx-auto p-5 sm:p-6 rounded-2xl bg-white/90 border border-amber-200/80 shadow-sm text-left space-y-2">
            <p className="text-xs font-black uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
              <Home className="size-3.5" />
              <span>Why &ldquo;143&rdquo; &amp; Panda?</span>
            </p>
            <p className="text-sm text-slate-700 leading-relaxed">
              In everyday life, <strong>143</strong> stands for <strong>I Love You</strong> and{" "}
              <strong>I Miss You</strong>. Too often, we only realise how much our corner grocer,
              tailor, chemist, baker, and mechanic meant to our family on the sad day their
              shutter pulls down forever. <strong className="text-[#0066EE]">143Panda</strong>{" "}
              exists so you never have to miss them — bringing every trusted business in your
              neighbourhood right to your fingertips.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link href="/explore">
              <Button
                size="lg"
                className="h-11 px-6 rounded-xl bg-[#0066EE] hover:bg-[#0052CC] text-white font-extrabold text-sm gap-2 shadow-md shadow-blue-600/20 cursor-pointer"
              >
                <Store className="size-4" />
                <span>Support Local Shops Near You</span>
              </Button>
            </Link>
            <Link href="/contact">
              <Button
                variant="outline"
                size="lg"
                className="h-11 px-6 rounded-xl border-slate-200 hover:border-[#0066EE] hover:bg-sky-50/50 text-slate-800 font-bold text-sm gap-2 cursor-pointer"
              >
                <span>Bring Your Shop to 143Panda</span>
                <ArrowRight className="size-4" />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* 6 Deep Emotional Story Pillars */}
      <section className="py-12 sm:py-16 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <Badge className="bg-sky-50 text-[#0066EE] border border-sky-200 font-bold text-xs px-3 py-1">
            More Than a Transaction
          </Badge>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
            What Happens Every Time You Choose Your Neighbour Shopkeeper
          </h2>
          <p className="text-sm text-slate-600">
            Big discounts fade in a day. The warmth of a living, caring neighbourhood lasts a
            lifetime.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {EMOTIONAL_STORY_PILLARS.map((pillar, idx) => {
            const IconComp = PILLAR_ICONS[idx % PILLAR_ICONS.length];
            return (
              <Card
                key={pillar.id}
                className={cn(
                  "p-6 rounded-2xl border bg-white shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-4",
                  pillar.borderTint
                )}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={cn(
                        "size-11 rounded-2xl flex items-center justify-center",
                        pillar.accentBg,
                        pillar.accentText
                      )}
                    >
                      <IconComp className="size-5" />
                    </div>
                    <span
                      className={cn(
                        "text-[11px] font-extrabold px-2.5 py-1 rounded-full",
                        pillar.accentBg,
                        pillar.accentText
                      )}
                    >
                      {pillar.badge}
                    </span>
                  </div>

                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
                    {pillar.title}
                  </h3>

                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {pillar.story}
                  </p>
                </div>

                <blockquote
                  className={cn(
                    "p-3 rounded-xl text-xs font-semibold italic border-l-4 bg-slate-50/80 text-slate-800",
                    pillar.id === "families"
                      ? "border-l-rose-500"
                      : pillar.id === "memory"
                      ? "border-l-amber-500"
                      : pillar.id === "midnight"
                      ? "border-l-[#0066EE]"
                      : pillar.id === "streets"
                      ? "border-l-emerald-500"
                      : pillar.id === "trust"
                      ? "border-l-indigo-500"
                      : "border-l-orange-500"
                  )}
                >
                  &ldquo;{pillar.quote}&rdquo;
                </blockquote>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Interactive All 143 Reasons Explorer */}
      <section className="py-12 sm:py-16 bg-slate-50/70 border-y border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-rose-600 uppercase tracking-wider">
                <Heart className="size-3.5 fill-rose-500" />
                <span>Every Single One of Them Real</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
                Read All 143 Reasons ({totalMatchingReasons})
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Filter by chapter or search to see how small neighbourhood stores touch every corner
                of our lives.
              </p>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (!showAllReasons && e.target.value.trim()) setShowAllReasons(true);
                }}
                placeholder="Search reasons (e.g. night, family, trust)..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0066EE]/20 focus:border-[#0066EE]"
              />
            </div>
          </div>

          {/* Chapter Filter Tabs */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveChapterId("all")}
              className={cn(
                "px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer",
                activeChapterId === "all"
                  ? "bg-[#0066EE] text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-700 hover:border-sky-300"
              )}
            >
              All Chapters (143)
            </button>
            {REASON_CHAPTERS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setActiveChapterId(ch.id);
                  setShowAllReasons(true);
                }}
                className={cn(
                  "px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer",
                  activeChapterId === ch.id
                    ? "bg-[#0066EE] text-white shadow-xs"
                    : "bg-white border border-slate-200 text-slate-700 hover:border-sky-300"
                )}
              >
                {ch.title} ({ch.reasons.length})
              </button>
            ))}
          </div>

          {/* Chapters List */}
          <div className="space-y-6">
            {(showAllReasons || activeChapterId !== "all" || query.trim()
              ? filteredChapters
              : filteredChapters.slice(0, 2)
            ).map((chapter) => (
              <div
                key={chapter.id}
                className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-7 shadow-2xs space-y-4"
              >
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-lg font-black text-slate-900">{chapter.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{chapter.subtitle}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {chapter.items.map((item) => (
                    <div
                      key={item.number}
                      className="flex items-start gap-3 p-3 rounded-xl bg-slate-50/70 hover:bg-sky-50/60 border border-slate-100 transition-colors"
                    >
                      <span className="shrink-0 min-w-[2.1rem] h-7 px-2 rounded-lg bg-[#0066EE]/10 text-[#0066EE] text-xs font-black flex items-center justify-center">
                        #{item.number}
                      </span>
                      <p className="text-xs sm:text-sm text-slate-800 leading-relaxed pt-0.5 font-medium">
                        {item.text}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {filteredChapters.length === 0 && (
              <div className="py-12 text-center bg-white rounded-2xl border border-dashed border-slate-200 space-y-2">
                <p className="text-sm font-bold text-slate-800">No reasons matched &ldquo;{query}&rdquo;.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setActiveChapterId("all");
                  }}
                  className="text-xs font-bold cursor-pointer"
                >
                  Show All 143 Reasons
                </Button>
              </div>
            )}
          </div>

          {!showAllReasons && activeChapterId === "all" && !query.trim() && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                size="lg"
                onClick={() => setShowAllReasons(true)}
                className="h-11 px-8 rounded-xl bg-[#0066EE] hover:bg-[#0052CC] text-white font-extrabold text-sm gap-2 shadow-sm cursor-pointer"
              >
                <Heart className="size-4 fill-white" />
                <span>Read Remaining Reasons (#49 &ndash; #143)</span>
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* Heartfelt Closing Promise */}
      <section className="py-14 sm:py-20 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
        <div className="p-7 sm:p-10 rounded-3xl bg-gradient-to-br from-[#0B162C] via-[#102247] to-[#0044AA] text-white shadow-xl space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-amber-300 text-xs font-bold">
            <Sparkles className="size-3.5" />
            <span>A Quiet Promise From 143Panda</span>
          </div>

          <h2 className="text-2xl sm:text-3xl font-black leading-tight">
            Next Time You Need Something &mdash; Before Looking Far Away, Look Down Your Own Lane.
          </h2>

          <p className="text-sm sm:text-base text-sky-100 max-w-2xl mx-auto leading-relaxed">
            Someone nearby woke up early today, swept their doorstep, arranged their shelves with
            hope, and is waiting to serve your family with honesty and heart. One order from you
            doesn&rsquo;t just buy a product or service &mdash; it tells a neighbour:
            <span className="text-amber-300 font-bold"> &ldquo;We see you. We love you. Keep your lights on.&rdquo;</span>
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link href="/explore">
              <Button
                size="lg"
                className="h-11 px-7 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm gap-2 cursor-pointer"
              >
                <span>Discover Businesses Near You</span>
                <ArrowRight className="size-4" />
              </Button>
            </Link>
            <Link href="/">
              <Button
                variant="outline"
                size="lg"
                className="h-11 px-6 rounded-xl border-white/25 bg-white/10 hover:bg-white/20 text-white font-bold text-sm cursor-pointer"
              >
                Back to Search
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
