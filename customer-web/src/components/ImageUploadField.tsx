"use client";

import React, { useRef, useState } from "react";
import { ImagePlus, Link2, Loader2, Trash2 } from "lucide-react";
import { BusinessAvatar, ProductThumb } from "@/components/BrandMark";
import { compressImageFileToDataUrl } from "@/lib/image-utils";

interface ImageUploadFieldProps {
  label: string;
  value: string;
  onChange: (nextUri: string) => void;
  previewName: string;
  variant?: "product" | "business";
  helperText?: string;
  onError?: (message: string) => void;
}

export function ImageUploadField({
  label,
  value,
  onChange,
  previewName,
  variant = "product",
  helperText = "Synced to Firebase so it appears across all devices and logins.",
  onError
}: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(
    value.startsWith("http://") || value.startsWith("https://")
  );

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setProcessing(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      onChange(dataUrl);
      setShowUrlInput(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not process image.";
      onError?.(msg);
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-brand-border bg-brand-bg/60 p-3 dark:border-brand-darkBorder dark:bg-brand-darkBg/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold">{label}</span>
        <button
          type="button"
          onClick={() => setShowUrlInput((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-emerald hover:underline"
        >
          <Link2 className="h-3 w-3" />
          {showUrlInput ? "Hide URL input" : "Use Image URL"}
        </button>
      </div>

      <div className="flex items-center gap-3">
        {variant === "business" ? (
          <BusinessAvatar logoUri={value} name={previewName || "IB"} sizeClass="h-14 w-14" />
        ) : (
          <ProductThumb imageUri={value} name={previewName || "Product"} sizeClass="h-14 w-14" />
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={processing}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-deep px-3 py-2 text-xs font-bold text-white hover:bg-brand-deepHover disabled:opacity-60 dark:bg-brand-emerald"
            >
              {processing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" />
              )}
              {processing ? "Compressing..." : value ? "Change Photo" : "Upload Photo"}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange("")}
                className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-2.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </button>
            )}
          </div>
          <p className="text-[11px] leading-snug text-brand-muted dark:text-brand-darkMuted">
            {helperText}
          </p>
        </div>
      </div>

      {showUrlInput && (
        <input
          type="url"
          value={value.startsWith("data:") ? "" : value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://example.com/photo.jpg"
          className="w-full rounded-xl border border-brand-border bg-white px-3 py-2 text-xs outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkSurface"
        />
      )}
    </div>
  );
}
