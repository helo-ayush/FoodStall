// The nav: logo, Menu or Meal pass, search, profile and bag. Nothing else.
// The profile button goes straight to the profile page.
// It lies flat over the hero and turns into a floating pill once you scroll.
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ShoppingBag,
  UserRound,
  Search,
  X,
  CalendarCheck,
  UtensilsCrossed,
} from "lucide-react";
import { LogoMark } from "../_ui/icons";
import { money } from "../../lib/model.mjs";

// The search box suggests real dishes, one after another.
function FindBox({ query, setQuery, words }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setAt((i) => i + 1), 2600);
    return () => clearInterval(id);
  }, []);
  return (
    <label className="find">
      <Search size={18} />
      <input
        type="search"
        aria-label="Search the menu"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!query && words.length > 0 && (
        <span className="findHint" aria-hidden="true">
          Search <b key={at}>“{words[at % words.length]}”</b>
        </span>
      )}
      {query && (
        <button type="button" aria-label="Clear" onClick={() => setQuery("")}>
          <X size={16} />
        </button>
      )}
    </label>
  );
}

// The two places to be: the menu and the meal passes.
const pages = [
  ["/", "Menu", UtensilsCrossed],
  ["/memberships", "Meal pass", CalendarCheck],
];
function PageSwitch({ path, home }) {
  const at = pages.findIndex(([href]) => href === path);
  return (
    <nav
      className="modeSwitch topMode"
      aria-label="Menu or meal pass"
      data-none={at < 0 || undefined}
      style={{ "--n": pages.length, "--at": Math.max(at, 0) }}
    >
      <span className="thumb" aria-hidden="true" />
      {pages.map(([href, label, Icon]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
          onClick={href === "/" ? home : undefined}
        >
          <Icon size={16} />
          {label}
        </Link>
      ))}
    </nav>
  );
}

export default function Header({
  ctx,
  query,
  setQuery,
  words,
  count,
  total,
  live,
  openBag,
  dock,
}) {
  const { db, path } = ctx;
  const [floating, setFloating] = useState(false);
  // Two thresholds, so the bar never flickers between its two shapes.
  useEffect(() => {
    const check = () =>
      setFloating((was) => window.scrollY > (was ? 8 : 56));
    window.addEventListener("scroll", check, { passive: true });
    check();
    return () => window.removeEventListener("scroll", check);
  }, []);
  const onHero = path === "/" && !query;

  return (
    <>
      <header
        className={
          "island" + (floating ? " floating" : "") + (onHero ? " onHero" : "")
        }
      >
        <div className="islandBody">
          <div className="islandRow">
            <Link className="logo" href="/" aria-label={db.settings.name}>
              {db.settings.logo ? (
                <img src={db.settings.logo} alt="" />
              ) : (
                <LogoMark size={44} />
              )}
              <span>
                <b>{db.settings.name}</b>
                <small>{db.settings.location || db.settings.tagline}</small>
              </span>
            </Link>
            <FindBox query={query} setQuery={setQuery} words={words} />
            <PageSwitch path={path} home={() => setQuery("")} />
            <Link
              className="me"
              href="/profile"
              aria-label="My profile"
              aria-current={path === "/profile" ? "page" : undefined}
            >
              {db.me ? db.me.name[0] : <UserRound size={20} />}
              {live > 0 && <i />}
            </Link>
            <button className="bagButton" data-cart onClick={openBag}>
              <ShoppingBag size={19} />
              <span>{count ? money(total) : "Bag"}</span>
              {count > 0 && <b key={count}>{count}</b>}
            </button>
          </div>
          <div className="dock" ref={dock} />
        </div>
      </header>
    </>
  );
}
