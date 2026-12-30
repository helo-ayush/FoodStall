// Hand-drawn marks for the stall: category icons, the garland and the logo.
const paths = {
  chai: "M11 17h26l-4 24H15L11 17Zm3 8h20M19 11c-3-3 3-5 0-8m10 8c-3-3 3-5 0-8",
  samosa:
    "M24 7 5 39c10 4 28 4 38 0L24 7Zm0 0c-1 12-6 24-13 33M17 30h.5m7 2h.5m4-9h.5",
  roll: "m10 28 18-19c5-5 17 6 11 12L21 40c-5 5-16-6-11-12Zm4-4c3 1 9 7 11 12M27 10c0 4 8 12 12 11",
  bowl: "M6 23h36c0 10-7 18-18 18S6 33 6 23Zm9 18h18M14 23c0-6 4-10 10-10m0 0c6 0 10 4 10 10M31 6l-6 13",
  glass:
    "M12 12h24l-3 30H15l-3-30Zm1 9h22M28 12l6-9M20 28h6v6h-6z",
  sweet:
    "M9 22h30l-4 8H13l-4-8Zm6 8 9 13 9-13M13 22c-2-12 7-15 11-13 4-6 16 1 11 13M24 9V5",
  noodles:
    "M6 24h36c0 10-7 17-18 17S6 34 6 24Zm8 0c0-10 5-3 5-12m4 12c0-10 5-3 5-12m4 12c0-9 4-4 4-11",
  burger:
    "M8 20c0-16 32-16 32 0H8Zm-1 7h34M9 33h30c0 5-3 7-7 7H16c-4 0-7-2-7-7Z",
  plate: "M4 34h40M9 34c0-20 30-20 30 0M24 19v-6m-4 0h8",
  bag: "M10 17h28l3 25H7l3-25Zm7 4v-9c0-9 14-9 14 0v9M17 31h14",
};
export const iconNames = [
  "chai",
  "samosa",
  "roll",
  "bowl",
  "noodles",
  "burger",
  "glass",
  "sweet",
];
export function Doodle({ name, size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.bowl} />
    </svg>
  );
}

export function LogoMark({ size = 46 }) {
  return (
    <svg
      className="logoMark"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="logoFill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--mark-1)" }} />
          <stop offset="1" style={{ stopColor: "var(--mark-2)" }} />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="15" fill="url(#logoFill)" />
      <path d="M10 25h28c0 8.500-6 14-14 14S10 33.500 10 25Z" fill="#fff" />
      <path
        d="M18 20c-3-4 3-5 0-9m7 9c-3-4 3-5 0-9m7 9c-3-4 3-5 0-9"
        fill="none"
        style={{ stroke: "var(--mark-steam)" }}
        strokeWidth="2.600"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Toran({ swags = 8 }) {
  const width = 150;
  return (
    <svg
      className="toran"
      viewBox={"0 0 " + width * swags + " 70"}
      preserveAspectRatio="xMidYMin slice"
      aria-hidden="true"
    >
      {Array.from({ length: swags }, (_, s) => (
        <g key={s} transform={"translate(" + s * width + " 0)"}>
          {Array.from({ length: 11 }, (_, i) => {
            const t = i / 10,
              x = t * width,
              y = 7 + Math.sin(t * Math.PI) * 24;
            return (
              <g key={i}>
                <circle cx={x} cy={y} r="8.5" fill={i % 3 ? "#f6a81c" : "#ef7d1a"} />
                <circle cx={x} cy={y} r="4" fill="#ffd05a" opacity=".85" />
              </g>
            );
          })}
          <g className="sway" style={{ animationDelay: s * -0.55 + "s" }}>
            <circle cx="0" cy="18" r="6" fill="#ef7d1a" />
            <circle cx="0" cy="28" r="5" fill="#f6a81c" />
            <path d="M0 33c12 8 11 22 0 33-11-11-12-25 0-33Z" fill="#2f8a4a" />
            <path d="M0 36v26" stroke="#a9d46c" strokeWidth="1.6" />
          </g>
        </g>
      ))}
    </svg>
  );
}

export function Brush({ color = "currentColor" }) {
  return (
    <svg
      className="brush"
      viewBox="0 0 220 16"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d="M3 11C46 3 118 2 217 6c-9 1-20 2-28 4 6 0 13 0 17 2-61-2-132 0-200 3 9-2 17-3 26-4-9 0-20 1-29 0Z"
        fill={color}
      />
    </svg>
  );
}
