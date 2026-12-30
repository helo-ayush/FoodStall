// Scroll, load and add-to-bag motion. All of it stands down for reduced motion.
import { useEffect, useRef, useState } from "react";

export const calm = () =>
  typeof window !== "undefined" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

// Marks [data-reveal] elements as they scroll into view, also ones added later.
// The mark is a data attribute so React's re-renders leave it alone.
export function useReveal(ref, key) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const show = (el) => (el.dataset.seen = "1");
    if (!("IntersectionObserver" in window)) {
      root.querySelectorAll("[data-reveal]").forEach(show);
      return;
    }
    const watcher = new IntersectionObserver(
      (entries) => {
        let order = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.style.setProperty("--i", Math.min(order++, 8));
          show(entry.target);
          watcher.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -4% 0px" },
    );
    const watch = () =>
      root
        .querySelectorAll("[data-reveal]:not([data-seen])")
        .forEach((el) => watcher.observe(el));
    watch();
    const added = new MutationObserver(watch);
    added.observe(root, { childList: true, subtree: true });
    return () => {
      watcher.disconnect();
      added.disconnect();
    };
  }, [ref, key]);
}

// --sy is how far the element has been scrolled past, for parallax.
export function useScrollVar(ref) {
  useEffect(() => {
    if (calm()) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      el.style.setProperty(
        "--sy",
        Math.max(0, Math.min(700, 90 - top)).toFixed(0),
      );
    };
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    window.addEventListener("scroll", queue, { passive: true });
    measure();
    return () => {
      window.removeEventListener("scroll", queue);
      cancelAnimationFrame(frame);
    };
  }, [ref]);
}

export function useScrolled(past = 8) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const check = () => setScrolled(window.scrollY > past);
    window.addEventListener("scroll", check, { passive: true });
    check();
    return () => window.removeEventListener("scroll", check);
  }, [past]);
  return scrolled;
}

// Rolls a total up or down to its new value.
export function useCount(value, ms = 450) {
  const [shown, setShown] = useState(value);
  const at = useRef(value);
  useEffect(() => {
    if (calm() || document.hidden) {
      at.current = value;
      setShown(value);
      return;
    }
    const from = at.current,
      start = performance.now();
    let frame;
    const tick = (now) => {
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      at.current =
        k === 1 ? value : Math.round(from + (value - from) * (1 - (1 - k) ** 3));
      setShown(at.current);
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return shown;
}

// Throws the dish picture into whichever bag button is on screen.
export function fly(from, src) {
  if (!from || !src || calm()) return;
  const a = from.getBoundingClientRect();
  // Two frames, so a bag bar that only now appears can be aimed at.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const to = [...document.querySelectorAll("[data-cart]")].find((el) => {
        const r = el.getBoundingClientRect();
        return r.width && r.bottom > 0 && r.top < innerHeight;
      });
      if (!to) return;
      const b = to.getBoundingClientRect();
      const dot = new Image();
      dot.src = src;
      dot.alt = "";
      dot.className = "flying";
      dot.style.left = a.left + a.width / 2 - 32 + "px";
      dot.style.top = a.top + a.height / 2 - 32 + "px";
      document.body.append(dot);
      const x = b.left + b.width / 2 - a.left - a.width / 2,
        y = b.top + b.height / 2 - a.top - a.height / 2;
      dot.animate(
        [
          { transform: "translate(0,0) scale(.5)" },
          {
            transform: `translate(${x * 0.45}px,${y * 0.45 - 110}px) scale(1.2) rotate(150deg)`,
            offset: 0.45,
          },
          { transform: `translate(${x}px,${y}px) scale(.2) rotate(340deg)` },
        ],
        { duration: 720, easing: "cubic-bezier(.45,.05,.55,.95)" },
      ).onfinish = () => {
        dot.remove();
        to.animate(
          [{ scale: 1 }, { scale: 1.12 }, { scale: 0.96 }, { scale: 1 }],
          360,
        );
      };
    }),
  );
}

export function confetti(host) {
  if (!host || calm()) return;
  const colors = ["#ff5a1f", "#ffc52e", "#0f8a45", "#2457d6", "#e23744"];
  for (let i = 0; i < 80; i++) {
    const piece = document.createElement("i");
    piece.className = "confetti";
    piece.style.background = colors[i % colors.length];
    host.append(piece);
    const x = (Math.random() - 0.5) * 460,
      y = -(90 + Math.random() * 200),
      turn = Math.random() * 900 - 450;
    piece.animate(
      [
        { transform: "translate(0,0) rotate(0)", opacity: 1 },
        {
          transform: `translate(${x * 0.6}px,${y}px) rotate(${turn / 2}deg)`,
          opacity: 1,
          offset: 0.35,
        },
        {
          transform: `translate(${x}px,${y + 480}px) rotate(${turn}deg)`,
          opacity: 0,
        },
      ],
      {
        duration: 1500 + Math.random() * 900,
        easing: "cubic-bezier(.2,.6,.4,1)",
        fill: "forwards",
      },
    ).onfinish = () => piece.remove();
  }
}
