import type { PlantView } from "../lib/types";

/**
 * One plant, five stages. Growth is cumulative; vitality only affects how alive
 * it looks, never whether the accumulated growth is still there.
 */
export function Plant({ plant, size = 132 }: { plant: PlantView; size?: number }) {
  const stage = plant.stageIndex;
  const vitality = Math.max(0.45, plant.vitality / 100);
  const leafOpacity = plant.dormant ? 0.5 : 1;
  const stretch = 0.82 + stage * 0.05;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label={`${plant.species}, ${plant.stage} stage, ${plant.vitality} percent vitality`}
    >
      <defs>
        <linearGradient id="foci-leaf" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity={0.95 * vitality} />
          <stop offset="1" stopColor="var(--accent)" stopOpacity={0.55 * vitality} />
        </linearGradient>
        <radialGradient id="foci-glow" cx="0.5" cy="0.6" r="0.5">
          <stop offset="0" stopColor="var(--accent)" stopOpacity={0.22 * vitality} />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="60" cy="96" rx="38" ry="12" fill="url(#foci-glow)" />

      {/* pot */}
      <path
        d="M42 88h36l-4 20a5 5 0 0 1-5 4H51a5 5 0 0 1-5-4z"
        fill="var(--inset-strong)"
        stroke="var(--hairline)"
        strokeWidth="1"
      />
      <path d="M39 84h42" stroke="var(--hairline)" strokeWidth="1.4" strokeLinecap="round" />

      {/* stem */}
      <path
        d={`M60 88 C 58 ${88 - 18 * stretch}, 62 ${88 - 32 * stretch}, 60 ${88 - 44 * stretch}`}
        stroke="var(--accent)"
        strokeOpacity={0.7 * vitality}
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
      />

      {/* leaves appear as the plant matures */}
      <g
        opacity={leafOpacity}
        style={{ transition: "opacity var(--motion-slow) var(--ease-settle)" }}
      >
        <path
          d={`M60 ${86 - 10 * stretch} C 48 ${80 - 10 * stretch}, 40 ${72 - 8 * stretch}, 42 ${62 - 8 * stretch} C 54 ${62 - 6 * stretch}, 59 ${72 - 8 * stretch}, 60 ${86 - 10 * stretch} Z`}
          fill="url(#foci-leaf)"
        />
        {stage >= 1 && (
          <path
            d={`M60 ${82 - 16 * stretch} C 70 ${78 - 16 * stretch}, 80 ${70 - 14 * stretch}, 77 ${60 - 12 * stretch} C 66 ${62 - 10 * stretch}, 60 ${70 - 14 * stretch}, 60 ${82 - 16 * stretch} Z`}
            fill="url(#foci-leaf)"
          />
        )}
        {stage >= 2 && (
          <path
            d={`M60 ${74 - 24 * stretch} C 50 ${70 - 26 * stretch}, 45 ${62 - 24 * stretch}, 48 ${53 - 20 * stretch} C 57 ${56 - 22 * stretch}, 60 ${64 - 24 * stretch}, 60 ${74 - 24 * stretch} Z`}
            fill="url(#foci-leaf)"
          />
        )}
        {stage >= 3 && (
          <path
            d={`M60 ${66 - 30 * stretch} C 69 ${62 - 32 * stretch}, 75 ${54 - 30 * stretch}, 71 ${45 - 26 * stretch} C 64 ${49 - 28 * stretch}, 60 ${56 - 30 * stretch}, 60 ${66 - 30 * stretch} Z`}
            fill="url(#foci-leaf)"
          />
        )}
        {stage >= 4 && (
          <>
            <circle cx="60" cy={44 - 36 * stretch} r="6" fill="var(--accent)" opacity={0.5} />
            <circle cx="60" cy={44 - 36 * stretch} r="2.4" fill="var(--accent)" />
            <path
              d={`M60 ${60 - 34 * stretch} C 53 ${54 - 34 * stretch}, 50 ${48 - 30 * stretch}, 52 ${42 - 28 * stretch} C 58 ${46 - 30 * stretch}, 60 ${52 - 32 * stretch}, 60 ${60 - 34 * stretch} Z`}
              fill="url(#foci-leaf)"
              opacity="0.8"
            />
          </>
        )}
      </g>
    </svg>
  );
}
