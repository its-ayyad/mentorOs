import { renderIcon } from "@/lib/icon";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// iOS uses this for the home-screen icon; it must be opaque and square.
export default function AppleIcon() {
  return renderIcon(180, true);
}
