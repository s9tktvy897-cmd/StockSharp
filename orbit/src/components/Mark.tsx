export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <ellipse cx="12" cy="12" rx="10" ry="3.9" transform="rotate(-32 12 12)" className="mark-ring" />
      <path d="M12 4.5v3M12 16.5v3" className="mark-wick" />
      <rect x="10" y="7.5" width="4" height="9" rx=".5" className="mark-body" />
    </svg>
  );
}
