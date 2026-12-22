import { ImageResponse } from "next/og";

/** Renders the MentorOS app icon as a PNG of the given size. */
export function renderIcon(size: number, maskable = false) {
  const inset = maskable ? size * 0.1 : 0;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: maskable ? "#4f46e5" : "transparent" }}>
        <div
          style={{
            margin: inset,
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "linear-gradient(135deg, #6366f1 0%, #4338ca 100%)",
            borderRadius: maskable ? 0 : size * 0.22,
            color: "white",
            fontSize: size * 0.52,
            fontWeight: 700,
            fontFamily: "sans-serif",
          }}
        >
          M
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
