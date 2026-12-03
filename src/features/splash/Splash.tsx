import { useEffect, useState } from "react";
import { api } from "../../api";
import { seasonalAtStart } from "../season/season";
import { setSplashPhase, type SplashPhase } from "./phase";
import { Logo } from "../../ui/Icon";
import { Snowfall } from "./Winter";
import "./splash.css";

/** When the mark fades: the animation settles at 3 s (79% of 3.8 s), then holds 2 s. */
const LEAVE_MS = 3000 + 2000;
/** The window grows once the mark has faded (`.splash.leaving .mark` in splash.css): WebView2
 * repaints behind the per-frame resize, so a mark still showing would jitter. */
const GROW_MS = LEAVE_MS + 180;
/** Set once the splash has run: a webview reload doesn't play it again. */
const KEY = "ressen.splash";

function seen() {
  // A dev preview with ?splash=1 plays it again.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("splash")) return false;
  // Settings.skip_splash, from `main_window`: the window is already full size.
  if ((window as { __RESSEN_SKIP_SPLASH?: boolean }).__RESSEN_SKIP_SPLASH) return true;
  try {
    return sessionStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

// Decided before anything renders, so the island knows to wait for it.
const FIRST: SplashPhase = seen() ? "gone" : "play";
setSplashPhase(FIRST);

/** The start-up splash reveals the Ressen app icon, then the window grows and the splash fades. */
export function Splash() {
  const [state, setState] = useState<SplashPhase>(FIRST);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => setSplashPhase(state), [state]);

  useEffect(() => {
    if (state !== "play") return;
    // Plays even with Windows' animation effects off (theme.css leaves the splash out).
    const grow = () => {
      try {
        sessionStorage.setItem(KEY, "1");
      } catch {
        // No storage: a reload plays it again.
      }
      // Fades once the window has grown, even if growing failed.
      api.splashDone().finally(() => setState("out"));
    };
    const leave = setTimeout(() => setLeaving(true), LEAVE_MS);
    const t = setTimeout(grow, GROW_MS);
    return () => {
      clearTimeout(leave);
      clearTimeout(t);
    };
  }, [state]);

  if (state === "gone") return null;
  return (
    <div
      className={`splash ${seasonalAtStart ? "winter" : ""} ${leaving ? "leaving" : ""} ${state === "out" ? "out" : ""}`}
      data-tauri-drag-region
      onTransitionEnd={(e) => e.target === e.currentTarget && setState("gone")}
      aria-hidden="true"
    >
      {seasonalAtStart && <Snowfall />}
      <div className="mark" data-tauri-drag-region>
        <div className="logo">
          <Logo size={120} />
        </div>
      </div>
      <div className="mark">
        <div className="word">
          <b>RESSEN</b>
          <span>v{import.meta.env.APP_VERSION}</span>
        </div>
      </div>
      <div className="scan" />
    </div>
  );
}
