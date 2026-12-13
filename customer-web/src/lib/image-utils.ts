const MAX_SYNCED_IMAGE_CHARS = 155_000;

export function isValidSyncedImageUri(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 160_000) return false;
  return (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  );
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode the selected image file."));
    img.src = src;
  });
}

function renderCompressedJpeg(
  source: HTMLImageElement,
  maxDim: number,
  quality: number
): string {
  const w = source.naturalWidth || source.width || maxDim;
  const h = source.naturalHeight || source.height || maxDim;
  const largest = Math.max(w, h, 1);
  const scale = largest > maxDim ? maxDim / largest : 1;
  const targetW = Math.max(1, Math.round(w * scale));
  const targetH = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Browser image canvas is unavailable.");

  // White background keeps transparent PNG logos crisp in JPEG
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return canvas.toDataURL("image/jpeg", quality);
}

export async function compressImageFileToDataUrl(
  file: File,
  options?: { maxDimension?: number; maxChars?: number }
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (JPG, PNG, or WebP).");
  }
  const maxDimension = options?.maxDimension ?? 360;
  const maxChars = options?.maxChars ?? 140_000;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const passes: Array<[number, number]> = [
      [maxDimension, 0.78],
      [maxDimension, 0.62],
      [maxDimension, 0.48],
      [Math.min(maxDimension, 240), 0.56],
      [Math.min(maxDimension, 240), 0.42],
      [180, 0.36]
    ];

    let best = "";
    for (const [dim, quality] of passes) {
      best = renderCompressedJpeg(img, dim, quality);
      if (best.length <= maxChars) {
        return best;
      }
    }

    if (best && best.length <= MAX_SYNCED_IMAGE_CHARS) {
      return best;
    }
    throw new Error("Image is still too large after compression. Please pick a smaller image.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
