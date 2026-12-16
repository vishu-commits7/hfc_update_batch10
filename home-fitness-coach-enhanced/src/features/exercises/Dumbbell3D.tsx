import { motion, useReducedMotion } from "motion/react";

/**
 * Lightweight animated metallic dumbbell illustration (replaces three.js
 * ~509 KB WebGL bundle with crisp SVG shading and subtle GPU-composited motion).
 */
export default function Dumbbell3D({
  size = 96,
  accent = "#2D8A68",
  className = "",
}: {
  size?: number;
  accent?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const safeAccent = accent.startsWith("var(") ? "#2D8A68" : accent;

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size, perspective: 420 }}
      aria-hidden="true"
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 96 96"
        fill="none"
        animate={
          reduced
            ? undefined
            : {
                rotateY: [-14, 14, -14],
                y: [-1.5, 1.5, -1.5],
              }
        }
        transition={
          reduced
            ? undefined
            : {
                duration: 4.5,
                repeat: Infinity,
                ease: "easeInOut",
              }
        }
        style={{ transformStyle: "preserve-3d" }}
      >
        <defs>
          <linearGradient id="db-bar" x1="18" y1="44" x2="78" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="50%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
          <linearGradient id="db-plate" x1="0" y1="22" x2="0" y2="74" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#27272A" />
            <stop offset="55%" stopColor="#141416" />
            <stop offset="100%" stopColor="#09090B" />
          </linearGradient>
        </defs>

        {/* Ground contact shadow */}
        <ellipse cx="48" cy="79" rx="28" ry="4" fill="currentColor" opacity="0.1" />

        {/* Center steel bar */}
        <rect x="20" y="44" width="56" height="8" rx="4" fill="url(#db-bar)" />

        {/* Subtle accent collar */}
        <rect x="43" y="43.5" width="10" height="9" rx="2.5" fill={safeAccent} opacity="0.92" />

        {/* Left weight stack */}
        <rect x="22" y="29" width="8" height="38" rx="3" fill="url(#db-plate)" stroke="#3F3F46" strokeWidth="1" />
        <rect x="13" y="23" width="9" height="50" rx="3.5" fill="url(#db-plate)" stroke="#3F3F46" strokeWidth="1" />
        <rect x="9" y="39" width="4" height="18" rx="2" fill="url(#db-bar)" />

        {/* Right weight stack */}
        <rect x="66" y="29" width="8" height="38" rx="3" fill="url(#db-plate)" stroke="#3F3F46" strokeWidth="1" />
        <rect x="74" y="23" width="9" height="50" rx="3.5" fill="url(#db-plate)" stroke="#3F3F46" strokeWidth="1" />
        <rect x="83" y="39" width="4" height="18" rx="2" fill="url(#db-bar)" />

        {/* Specular highlight lines */}
        <line x1="16" y1="27" x2="16" y2="41" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="77" y1="27" x2="77" y2="41" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.5" strokeLinecap="round" />
      </motion.svg>
    </div>
  );
}
