"use client";
/**
 * Client-side receipt clean-up: fixes EXIF orientation, downsizes huge photos,
 * auto-crops the bright paper area from the background and stretches contrast.
 * The ORIGINAL file is always uploaded and kept; this produces an extra copy
 * used for preview and OCR.
 */
export async function enhanceReceiptImage(file: File, maxSide = 2200): Promise<File | null> {
  if (!file.type.startsWith("image/") || file.type === "image/heic" || file.type === "image/heif") return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const crop = detectPaperBounds(img);
  const out = document.createElement("canvas");
  out.width = crop.w;
  out.height = crop.h;
  const octx = out.getContext("2d")!;
  octx.putImageData(stretchContrast(ctx.getImageData(crop.x, crop.y, crop.w, crop.h)), 0, 0);
  const blob: Blob | null = await new Promise((r) => out.toBlob(r, "image/jpeg", 0.88));
  if (!blob) return null;
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + "_enhanced.jpg", { type: "image/jpeg" });
}

function luminance(d: Uint8ClampedArray, i: number) {
  return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
}

/** Otsu threshold → rows/cols where most pixels are "paper bright"; falls back to full image. */
export function detectPaperBounds(img: ImageData) {
  const { width: w, height: h, data } = img;
  const hist = new Array(256).fill(0);
  for (let i = 0; i < data.length; i += 16) hist[Math.round(luminance(data, i))]++;
  const total = hist.reduce((a, b) => a + b, 0);
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, best = 0, threshold = 160;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > best) { best = between; threshold = t; }
  }
  const rowBright = new Array(h).fill(0);
  const colBright = new Array(w).fill(0);
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (luminance(data, (y * w + x) * 4) > threshold) { rowBright[y]++; colBright[x]++; }
    }
  }
  const rowMin = (w / 2) * 0.35, colMin = (h / 2) * 0.35;
  let top = rowBright.findIndex((v) => v > rowMin);
  let bottom = h - 1 - [...rowBright].reverse().findIndex((v) => v > rowMin);
  let left = colBright.findIndex((v) => v > colMin);
  let right = w - 1 - [...colBright].reverse().findIndex((v) => v > colMin);
  const full = { x: 0, y: 0, w, h };
  if (top < 0 || left < 0 || bottom <= top || right <= left) return full;
  const area = (bottom - top) * (right - left);
  if (area < w * h * 0.15 || area > w * h * 0.97) return full; // not confident → keep everything
  const m = Math.round(Math.min(w, h) * 0.02);
  top = Math.max(0, top - m); left = Math.max(0, left - m);
  bottom = Math.min(h - 1, bottom + m); right = Math.min(w - 1, right + m);
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

function stretchContrast(img: ImageData) {
  const d = img.data;
  const hist = new Array(256).fill(0);
  for (let i = 0; i < d.length; i += 4) hist[Math.round(luminance(d, i))]++;
  const n = d.length / 4;
  let acc = 0, lo = 0, hi = 255;
  for (let t = 0; t < 256; t++) { acc += hist[t]; if (acc > n * 0.01) { lo = t; break; } }
  acc = 0;
  for (let t = 255; t >= 0; t--) { acc += hist[t]; if (acc > n * 0.01) { hi = t; break; } }
  if (hi - lo < 30) return img;
  const k = 255 / (hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.max(0, Math.min(255, (d[i] - lo) * k));
    d[i + 1] = Math.max(0, Math.min(255, (d[i + 1] - lo) * k));
    d[i + 2] = Math.max(0, Math.min(255, (d[i + 2] - lo) * k));
  }
  return img;
}

/**
 * Storage saver for free-tier hosting: re-encodes large phone photos (JPEG/PNG/WebP over
 * `minBytes`) to a JPEG of at most `maxSide` px. Text on receipts stays fully legible.
 * Returns the original file unchanged for PDFs, HEIC, small images, or if the result isn't smaller.
 * Disable with NEXT_PUBLIC_COMPRESS_PHOTOS=false.
 */
export async function compressPhoto(file: File, maxSide = 2400, minBytes = 1_500_000): Promise<File> {
  if (process.env.NEXT_PUBLIC_COMPRESS_PHOTOS === "false") return file;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size <= minBytes) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}
