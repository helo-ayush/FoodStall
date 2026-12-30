// The loading screen: the bowl gets filled while the stall wakes up, then the
// page opens out through a circle in the middle.
import { useEffect, useState } from "react";

const lines = ["Chopping the coriander", "Heating the tawa", "Brewing the chai"];

// Each ingredient: where it lands, when it falls, and how it looks.
const food = [
  [
    66,
    132,
    0.1,
    <>
      <circle r="27" fill="#2f9e44" />
      <circle r="20" fill="#dcf7c8" />
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse
          key={a}
          cx="0"
          cy="-9"
          rx="2.6"
          ry="5"
          fill="#a6d88a"
          transform={"rotate(" + a + ")"}
        />
      ))}
    </>,
  ],
  [
    174,
    128,
    0.22,
    <>
      <circle r="29" fill="#e8262f" />
      <circle r="21" fill="#ff6b52" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <path
          key={a}
          d="M0 0V-20"
          stroke="#ffd2c2"
          strokeWidth="3.5"
          strokeLinecap="round"
          transform={"rotate(" + a + ")"}
        />
      ))}
    </>,
  ],
  [
    108,
    112,
    0.36,
    <g transform="rotate(-14)">
      <rect x="-25" y="-25" width="50" height="50" rx="11" fill="#ffefb8" />
      <path
        d="M-15 -8 8 -20M-19 11 17 -12M-5 21 21 5"
        stroke="#e8891b"
        strokeWidth="5"
        strokeLinecap="round"
        fill="none"
      />
    </g>,
  ],
  [
    150,
    100,
    0.5,
    <g transform="rotate(16)">
      <rect x="-22" y="-22" width="44" height="44" rx="10" fill="#ffe49a" />
      <path
        d="M-12 -4 6 -17M-14 13 15 -8M0 18 17 7"
        stroke="#d97a12"
        strokeWidth="4.5"
        strokeLinecap="round"
        fill="none"
      />
    </g>,
  ],
  [
    82,
    92,
    0.64,
    <g transform="rotate(-38)">
      <path d="M0 -26C21 -17 23 12 0 28C-23 12 -21 -17 0 -26Z" fill="#2fb44c" />
      <path d="M0 -17V20" stroke="#c9f2c2" strokeWidth="3.5" />
    </g>,
  ],
  [
    128,
    78,
    0.78,
    <g transform="rotate(18)">
      <path d="M-30 -7C-12 11 14 16 33 0C18 27 -18 27 -30 -7Z" fill="#c4121f" />
      <path
        d="M-30 -7q-8 -3 -8 -12"
        stroke="#2f9e44"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
    </g>,
  ],
];

export default function Splash({ lift, name, error, retry }) {
  const [remembered, setRemembered] = useState("Daily Routine");
  useEffect(() => {
    try {
      if (name) localStorage.setItem("dr.name", name);
      else setRemembered(localStorage.getItem("dr.name") || "Daily Routine");
    } catch {}
  }, [name]);
  const brand = name || remembered;
  let letter = 0;

  return (
    <div className={"splash" + (lift ? " lift" : "")}>
      <div className="splashArt" aria-hidden="true">
        <svg viewBox="0 0 240 240">
          <circle className="splashTrack" cx="120" cy="120" r="114" />
          <circle className="splashFill" cx="120" cy="120" r="114" />
          <g className="splashSteam">
            <path d="M88 62q-13 -14 0 -27t0 -25" />
            <path d="M120 54q-13 -14 0 -27t0 -25" />
            <path d="M152 62q-13 -14 0 -27t0 -25" />
          </g>
          {food.map(([x, y, delay, shape], i) => (
            <g key={i} transform={"translate(" + x + " " + y + ")"}>
              <g className="splashFood" style={{ animationDelay: delay + "s" }}>
                {shape}
              </g>
            </g>
          ))}
          <g className="splashBowl">
            <rect className="splashShine" x="88" y="204" width="64" height="14" rx="7" fill="#ffd9c6" />
            <path
              className="splashPot"
              d="M32 140H208C204 186 170 212 120 212S36 186 32 140Z"
              fill="#fff"
            />
            <rect className="splashPot" x="24" y="131" width="192" height="17" rx="8.5" fill="#fff" />
            <path
              className="splashGlint"
              d="M52 160c8 20 28 34 54 38"
              stroke="#ffd9c6"
              strokeWidth="9"
              strokeLinecap="round"
              fill="none"
            />
          </g>
        </svg>
      </div>

      <p className="splashName" aria-label={brand}>
        {brand.split(" ").map((word, w) => (
          <span key={brand + w} aria-hidden="true">
            {[...word].map((c, i) => (
              <b key={i} style={{ "--i": letter++ }}>
                {c}
              </b>
            ))}
          </span>
        ))}
      </p>

      {error ? (
        <div className="splashError">
          <p>{error}</p>
          <button className="btn ghost" onClick={retry}>
            Try again
          </button>
        </div>
      ) : (
        <p className="splashLines" role="status">
          {lines.map((l, i) => (
            <span key={l} style={{ animationDelay: i * 0.8 + "s" }}>
              {l}…
            </span>
          ))}
        </p>
      )}
      <em className="splashTag">100% pure veg</em>
    </div>
  );
}
