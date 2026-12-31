import { ImageResponse } from "next/og";

export const alt = "KeepCover: Keep your Medicaid. Prove your 80 hours in 30 seconds a week.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Text-only card, generated at build time: no photos to download.
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0b5642", color: "white", padding: "72px" }}>
        <div style={{ fontSize: 44, fontWeight: 800 }}>KeepCover</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05 }}>Keep your Medicaid.</div>
          <div style={{ fontSize: 56, lineHeight: 1.15 }}>Prove your 80 hours in 30 seconds a week.</div>
        </div>
        <div style={{ fontSize: 30, opacity: 0.9 }}>Free for members · English and Spanish · No Social Security number</div>
      </div>
    ),
    size,
  );
}
