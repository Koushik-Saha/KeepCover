"use client";

import { useRef, useState } from "react";
import { compressImage } from "@/lib/compress-image";

/**
 * File picker that shrinks photos in the browser, then submits its form.
 * Falls back to the original file if compression isn't possible.
 */
export function DocUpload({ label, workingLabel, name = "document", autoSubmit = false }: {
  label: string;
  workingLabel: string;
  name?: string;
  autoSubmit?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setWorking(true);
    const { blob, name: fileName } = await compressImage(file);
    if (blob !== file) {
      const dt = new DataTransfer();
      dt.items.add(new File([blob], fileName, { type: blob.type }));
      input.files = dt.files;
    }
    setWorking(false);
    setPicked(fileName);
    if (autoSubmit) input.form?.requestSubmit();
  }

  return (
    <label className="btn-secondary w-full cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-brand-700">
      <input ref={inputRef} type="file" name={name} accept="image/*,application/pdf" className="sr-only" onChange={onChange} />
      <span aria-hidden="true">📷</span> {working ? workingLabel : picked ?? label}
    </label>
  );
}
