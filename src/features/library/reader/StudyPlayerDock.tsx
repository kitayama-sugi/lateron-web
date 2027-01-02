import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowUpLeft, X } from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { StudyPlayer, type StudyPlayerProps } from "./StudyPlayer";
import "../../../styles/reader/study-player-dock.css";

export function StudyPlayerDock({
  scrollRoot,
  ...player
}: StudyPlayerProps & { scrollRoot: RefObject<HTMLDivElement | null> }) {
  const anchor = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const dismissed = useRef(false);
  const [floating, setFloating] = useState(false);
  const [inlineHeight, setInlineHeight] = useState(0);
  const { canonicalUrl } = player.mediaIndex;
  const localUrl = player.localMedia?.videoUrl;

  // The ancestor scroll container's ref is ready after the commit, not during
  // this child's layout effects.
  useEffect(() => {
    const box = anchor.current;
    const content = dock.current;
    const root = scrollRoot.current;
    if (!box || !content || !root) return;
    let seen = false;
    dismissed.current = false;
    setFloating(false);

    function update() {
      if (!box || !content || !root) return;
      const bounds = box.getBoundingClientRect();
      const viewport = root.getBoundingClientRect();
      const visible =
        bounds.height > 0 &&
        bounds.width > 0 &&
        bounds.bottom > Math.max(0, viewport.top) &&
        bounds.top < Math.min(innerHeight, viewport.bottom) &&
        bounds.right > Math.max(0, viewport.left) &&
        bounds.left < Math.min(innerWidth, viewport.right);
      if (visible) {
        seen = true;
        dismissed.current = false;
      }
      if (content.dataset.floating !== "true") {
        const height = Math.ceil(content.getBoundingClientRect().height);
        if (height > 0)
          setInlineHeight((previous) =>
            previous === height ? previous : height,
          );
      }
      const hasPlayer = Boolean(content.querySelector("video, iframe"));
      const immersive = Boolean(
        document.fullscreenElement || document.pictureInPictureElement,
      );
      setFloating(
        seen && !visible && hasPlayer && !dismissed.current && !immersive,
      );
    }

    // Observe the stationary slot, not the moving player, to avoid toggling
    // back and forth as soon as the floating player becomes visible again.
    const intersection =
      typeof IntersectionObserver === "undefined"
        ? undefined
        : new IntersectionObserver(update, { root, threshold: 0 });
    intersection?.observe(box);
    const resize =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(update);
    resize?.observe(content);
    resize?.observe(root);
    if (!intersection)
      root.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    document.addEventListener("fullscreenchange", update);
    document.addEventListener("enterpictureinpicture", update, true);
    document.addEventListener("leavepictureinpicture", update, true);
    update();
    return () => {
      intersection?.disconnect();
      resize?.disconnect();
      root.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("fullscreenchange", update);
      document.removeEventListener("enterpictureinpicture", update, true);
      document.removeEventListener("leavepictureinpicture", update, true);
    };
  }, [scrollRoot, canonicalUrl, localUrl]);

  return (
    <div
      className="study-player-box"
      ref={anchor}
      data-floating={floating}
      style={
        floating && inlineHeight > 0 ? { height: inlineHeight } : undefined
      }
    >
      <div
        className="study-player-dock"
        ref={dock}
        data-floating={floating}
        role={floating ? "region" : undefined}
        aria-label={floating ? m.study_floating_player() : undefined}
      >
        {/* CSS moves this same instance; switching modes never mounts another
            video/iframe or changes the playback key. */}
        <StudyPlayer {...player} />
        {floating && (
          <div className="study-player-dock-actions">
            <button
              type="button"
              aria-label={m.study_player_return()}
              title={m.study_player_return()}
              onClick={() =>
                anchor.current?.scrollIntoView({
                  block: "start",
                  behavior: window.matchMedia(
                    "(prefers-reduced-motion: reduce)",
                  ).matches
                    ? "instant"
                    : "smooth",
                })
              }
            >
              <ArrowUpLeft size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={m.study_player_close()}
              title={m.study_player_close()}
              onClick={() => {
                dismissed.current = true;
                setFloating(false);
              }}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
