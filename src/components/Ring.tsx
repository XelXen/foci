interface RingProps {
  progress: number;
  size?: number;
  thickness?: number;
  tone?: "accent" | "neutral" | "amber" | "red" | "break";
  children?: React.ReactNode;
}

const toneColor: Record<NonNullable<RingProps["tone"]>, string> = {
  accent: "var(--accent)",
  neutral: "var(--text-secondary)",
  amber: "var(--amber)",
  red: "var(--red)",
  break: "var(--break)",
};

export function Ring({ progress, size = 56, thickness = 3, tone = "accent", children }: RingProps) {
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(1, Math.max(0, progress));
  return (
    <span className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--inset-strong)"
          strokeWidth={thickness}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={toneColor[tone]}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dashoffset var(--motion-base) var(--ease-settle)" }}
        />
      </svg>
      {children && <span className="ring__content">{children}</span>}
    </span>
  );
}
