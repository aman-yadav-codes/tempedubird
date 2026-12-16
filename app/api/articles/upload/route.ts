import { randomBytes } from "crypto";
import fs from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import {
  isMediaSupportedByOpeninary,
  isOpeninaryConfigured,
  uploadToOpeninary,
} from "@/lib/uploads/openinary";

const MAX_ARTICLE_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
};

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Please sign in to upload article images." }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Image file is required." }, { status: 400 });
    }

    const expectedExt = ALLOWED_MIME_TO_EXT[file.type];
    if (!expectedExt) {
      return NextResponse.json(
        { error: "Unsupported file format. Only JPG, PNG, WebP, GIF, and AVIF images are allowed." },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_ARTICLE_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Image must be smaller than 5 MB." },
        { status: 400 }
      );
    }

    // Validate image magic bytes to block disguised script/HTML uploads
    const arrayBuffer = await file.arrayBuffer();
    const bytes = Buffer.from(arrayBuffer);
    const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng =
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47;
    const isGif = bytes.length >= 6 && bytes.slice(0, 4).toString("ascii") === "GIF8";
    const isWebp =
      bytes.length >= 12 &&
      bytes.slice(0, 4).toString("ascii") === "RIFF" &&
      bytes.slice(8, 12).toString("ascii") === "WEBP";
    const isAvif =
      bytes.length >= 12 && bytes.slice(4, 12).toString("ascii").includes("ftypavif");

    if (!isJpeg && !isPng && !isGif && !isWebp && !isAvif) {
      return NextResponse.json(
        { error: "Invalid image header. Please upload a valid raster image file." },
        { status: 400 }
      );
    }

    const safeFileName = `article_${user.id}_${Date.now()}_${randomBytes(4).toString("hex")}${expectedExt}`;

    if (isOpeninaryConfigured() && isMediaSupportedByOpeninary(safeFileName, file.type)) {
      const uploaded = await uploadToOpeninary({
        file: bytes,
        filename: safeFileName,
        contentType: file.type,
      });
      if (uploaded?.url) {
        return NextResponse.json({
          url: uploaded.url,
          fileName: safeFileName,
        });
      }
    }

    const uploadDir = path.join(process.cwd(), "public", "uploads", "articles");
    await fs.mkdir(uploadDir, { recursive: true });
    await fs.writeFile(path.join(uploadDir, safeFileName), bytes);

    return NextResponse.json({
      url: `/uploads/articles/${safeFileName}`,
      fileName: safeFileName,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upload failed";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
