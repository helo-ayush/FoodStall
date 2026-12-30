// The "now serving" screen for a TV or tablet at the stall. Token numbers only.
// It is exactly one screen tall: the numbers shrink as the queue grows, so
// nothing ever needs scrolling.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Volume2,
  VolumeX,
  ChefHat,
  BellRing,
  Maximize,
  Minimize,
  ArrowLeft,
} from "lucide-react";
import { chime } from "../_ui/kit";
import { LogoMark } from "../_ui/icons";
import { tokenText, time } from "../../lib/model.mjs";

// A token tile is this many times as wide as it is tall, and the space between
// tiles this fraction of its height.
const WIDE = 1.65;
const GAP = 0.14;

// The tallest tile that still lets all `count` of them fit in the box.
function fit(count, width, height, max) {
  let best = { size: 0, cols: 1 };
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const size = Math.min(
      width / (cols * WIDE + (cols - 1) * GAP),
      height / (rows + rows * GAP),
      max,
    );
    if (size > best.size) best = { size, cols };
  }
  return best;
}

function Tokens({ tokens, max, empty, live }) {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) =>
      setBox([entry.contentRect.width, entry.contentRect.height]),
    );
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  const count = tokens?.length || 0;
  const layout = box && count ? fit(count, box[0], box[1], max) : null;
  return (
    <div
      ref={ref}
      className="tokens"
      aria-live={live}
      style={
        layout
          ? {
              "--cols": layout.cols,
              "--tile": Math.floor(layout.size * 10) / 10 + "px",
            }
          : undefined
      }
    >
      {layout &&
        tokens.map(([number, queued]) => (
          <b key={number} className={queued ? "queued" : undefined}>
            {tokenText(number)}
          </b>
        ))}
      {tokens && !count && <p>{empty}</p>}
    </div>
  );
}

export default function Board() {
  const [data, setData] = useState(null),
    [sound, setSound] = useState(false),
    [full, setFull] = useState(false),
    [canFill, setCanFill] = useState(false),
    [now, setNow] = useState(0);
  const known = useRef(null);
  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await fetch("/api/stall?board=1", { cache: "no-store" });
        const next = await res.json();
        if (alive && res.ok) setData(next);
      } catch {
        // Keep showing the last numbers until the network returns.
      }
      if (alive) setNow(Date.now());
    }
    load();
    const id = setInterval(load, 4000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  useEffect(() => {
    if (!data) return;
    const fresh = data.ready.some((t) => !known.current?.includes(t));
    if (sound && known.current && fresh) chime([784, 988, 1175]);
    known.current = data.ready;
  }, [data]);

  // Some phones cannot put a page full screen; they get no button.
  useEffect(() => {
    setCanFill(!!document.fullscreenEnabled);
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    sync();
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  function toggleFull() {
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
    change?.catch(() => {});
  }

  const preparing = data && [
    ...data.preparing.map((t) => [t, false]),
    ...data.waiting.map((t) => [t, true]),
  ];
  const ready = data && data.ready.map((t) => [t, false]);

  return (
    <main className="board">
      <header>
        {data?.logo ? <img src={data.logo} alt="" /> : <LogoMark size={56} />}
        <h1>{data?.name || "Stall"}</h1>
        <time>{now ? time(now) : ""}</time>
        <nav aria-label="Screen controls">
          <button
            aria-pressed={sound}
            title={sound ? "Sound on" : "Turn sound on"}
            onClick={() => {
              if (!sound) chime([784, 988]);
              setSound(!sound);
            }}
          >
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
            <span>{sound ? "Sound on" : "Sound off"}</span>
          </button>
          {canFill && (
            <button
              title={full ? "Leave full screen" : "Full screen"}
              onClick={toggleFull}
            >
              {full ? <Minimize size={18} /> : <Maximize size={18} />}
              <span>{full ? "Exit full screen" : "Full screen"}</span>
            </button>
          )}
          <Link href="/" title="Back to the menu">
            <ArrowLeft size={18} />
            <span>Menu</span>
          </Link>
        </nav>
      </header>
      <section className="boardColumns">
        <div>
          <h2>
            <ChefHat /> Preparing
          </h2>
          <Tokens tokens={preparing} max={190} empty="All caught up" />
        </div>
        <div className="readyColumn">
          <h2>
            <BellRing /> Please collect
          </h2>
          <Tokens
            tokens={ready}
            max={300}
            empty="Nothing yet"
            live="assertive"
          />
        </div>
      </section>
    </main>
  );
}
