import { useEffect, useState } from "react";

interface AvatarProps {
  src?: string | null;
  name?: string;
  size?: number;
  className?: string;
  ring?: boolean;
  storyRing?: "unseen" | "seen" | "none";
  showNewDot?: boolean;
  shape?: "circle" | "squircle";
}

/** Avatar that falls back to a coloured initial instead of a broken image, with optional Story/Instant ring. */
export default function Avatar({
  src,
  name = "A",
  size = 40,
  className = "",
  ring = false,
  storyRing = "none",
  showNewDot = false,
  shape = "circle",
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const initial = (name.trim()[0] || "A").toUpperCase();
  const hue = [...name].reduce((a, c) => (a + c.charCodeAt(0)) % 360, 0);
  const radius = shape === "squircle" ? "rounded-2xl" : "rounded-full";
  const innerRadius = shape === "squircle" ? "rounded-[13px]" : "rounded-full";

  const hasStoryRing = storyRing === "unseen" || storyRing === "seen";
  const avatarContent = (
    <div
      className={`relative h-full w-full overflow-hidden ${hasStoryRing ? innerRadius : radius} bg-graphite ${
        hasStoryRing ? "" : ring ? "ring-2 ring-volt/70" : "border border-line"
      }`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="eager"
          decoding="sync"
          draggable={false}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className="keep-white flex h-full w-full items-center justify-center font-bold text-white"
          style={{ background: `hsl(${hue} 45% 32%)`, fontSize: Math.max(11, size * 0.42) }}
        >
          {initial}
        </div>
      )}
    </div>
  );

  if (hasStoryRing) {
    const outerPad = size >= 72 ? "p-[3px]" : "p-[2.5px]";
    const innerPad = size >= 72 ? "p-[2px]" : "p-[1.5px]";
    const ringBg =
      storyRing === "unseen"
        ? "bg-gradient-to-tr from-[#2563EB] via-[#06B6D4] to-[#10B981]"
        : "bg-[var(--story-seen)]";
    return (
      <div
        className={`relative shrink-0 ${radius} ${ringBg} ${outerPad} shadow-xs ${className}`}
        style={{ width: size, height: size }}
      >
        <div className={`h-full w-full ${innerRadius} bg-carbon ${innerPad}`}>
          {avatarContent}
        </div>
        {showNewDot && storyRing === "unseen" && (
          <span
            aria-label="New"
            className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-carbon bg-[#06B6D4] shadow-xs"
          />
        )}
      </div>
    );
  }

  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
      {avatarContent}
    </div>
  );
}
