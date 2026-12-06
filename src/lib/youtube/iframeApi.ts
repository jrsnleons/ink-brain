// Minimal typing of the YouTube IFrame Player API (https://developers.google.com/youtube/iframe_api_reference).
export interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getVideoData?(): { title?: string };
  destroy(): void;
}

export interface YTPlayerEvent {
  target: YTPlayer;
  data?: number;
}

export interface YTPlayerOptions {
  videoId: string;
  host?: string;
  width?: number | string;
  height?: number | string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?(e: YTPlayerEvent): void;
    onStateChange?(e: YTPlayerEvent): void;
    onError?(e: YTPlayerEvent): void;
  };
}

export interface YTNamespace {
  Player: new (el: HTMLElement | string, opts: YTPlayerOptions) => YTPlayer;
  PlayerState: { UNSTARTED: number; ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number; CUED: number };
}

declare global {
  interface Window {
    YT?: Partial<YTNamespace>;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const IFRAME_API_SRC = "https://www.youtube.com/iframe_api";
/** Privacy-enhanced mode host. */
export const PLAYER_HOST = "https://www.youtube-nocookie.com";

let pending: Promise<YTNamespace> | null = null;

/** Inject the IFrame API script once and resolve when `YT.Player` is usable. */
export function loadIframeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") return Promise.reject(new Error("No window"));
  if (window.YT?.Player) return Promise.resolve(window.YT as YTNamespace);
  if (pending) return pending;
  pending = new Promise<YTNamespace>((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT?.Player) resolve(window.YT as YTNamespace);
      else {
        pending = null;
        reject(new Error("YouTube player did not load"));
      }
    };
    if (!document.querySelector(`script[src="${IFRAME_API_SRC}"]`)) {
      const s = document.createElement("script");
      s.src = IFRAME_API_SRC;
      s.async = true;
      s.onerror = () => {
        pending = null;
        s.remove();
        reject(new Error("Could not load YouTube"));
      };
      document.head.appendChild(s);
    }
  });
  return pending;
}
