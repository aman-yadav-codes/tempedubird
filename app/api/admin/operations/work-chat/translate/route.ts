import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isWorkChatAllowed } from "@/lib/auth/work-chat-access";

export const dynamic = "force-dynamic";

type TargetLang = "hi" | "en" | "de" | "fr" | "it";
const ALLOWED_TARGET_LANGS = new Set<TargetLang>(["hi", "en", "de", "fr", "it"]);

async function googleTranslateText(
  text: string,
  sourceLang: string,
  targetLang: TargetLang,
): Promise<{ translatedText: string; detectedSourceLang: string }> {
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", sourceLang);
  url.searchParams.set("tl", targetLang);
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", text);

  const res = await fetch(url.toString(), {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Translation service returned ${res.status}`);
  }

  const data = (await res.json()) as unknown[];
  const segments = Array.isArray(data?.[0]) ? (data[0] as unknown[]) : [];
  const translatedText = segments
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
    .join("")
    .trim();
  const detectedSourceLang = typeof data?.[2] === "string" ? data[2] : sourceLang;

  return {
    translatedText: translatedText || text,
    detectedSourceLang,
  };
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!isWorkChatAllowed(user)) {
      return NextResponse.json(
        { error: "Work Chat is only available in Business Mode" },
        { status: 403 },
      );
    }
    const body = await req.json();
    const rawText = typeof body?.text === "string" ? body.text.trim() : "";
    const rawLang = typeof body?.targetLang === "string" ? body.targetLang.trim().toLowerCase() : "";
    const targetLang = ALLOWED_TARGET_LANGS.has(rawLang as TargetLang) ? (rawLang as TargetLang) : null;

    if (!rawText) {
      return NextResponse.json({ error: "Text is required for translation" }, { status: 400 });
    }
    if (!targetLang) {
      return NextResponse.json(
        { error: "targetLang must be one of 'hi', 'en', 'de', 'fr', or 'it'" },
        { status: 400 },
      );
    }

    const clipped = rawText.slice(0, 5000);
    let result = await googleTranslateText(clipped, "auto", targetLang);

    // Hinglish (Romanized Hindi) is often detected as "hi" and echoed unchanged when tl=hi;
    // pivoting through English converts Romanized Hindi cleanly into Devanagari Hindi.
    const hasLatinLetters = /[a-zA-Z]/.test(clipped);
    if (
      targetLang === "hi" &&
      hasLatinLetters &&
      result.translatedText.toLowerCase() === clipped.toLowerCase()
    ) {
      const viaEnglish = await googleTranslateText(clipped, "auto", "en");
      if (viaEnglish.translatedText && viaEnglish.translatedText.toLowerCase() !== clipped.toLowerCase()) {
        const hindiFromEnglish = await googleTranslateText(viaEnglish.translatedText, "en", "hi");
        result = {
          translatedText: hindiFromEnglish.translatedText,
          detectedSourceLang: viaEnglish.detectedSourceLang,
        };
      }
    }

    return NextResponse.json({
      success: true,
      translatedText: result.translatedText,
      targetLang,
      detectedSourceLang: result.detectedSourceLang,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to translate message";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
