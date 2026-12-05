import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  Play,
  Pause,
  ChevronUp,
  ChevronDown,
  RotateCcw,
  RotateCw,
  ListMusic,
  Disc3,
  Bookmark,
  NotebookPen,
  ArrowUpRight,
  Volume2,
  X,
} from "lucide-react";
import {
  shows,
  sourceInfo,
  webUrl,
  type Listen,
  type Episode,
} from "../shared/playback";
import { clockTime } from "../shared/experience";
import { PlaybackEngine, type Track } from "./playback-engine";
import { Modal } from "./ui";
import "./playback.css";

const Context = createContext<PlaybackEngine | null>(null);
function useEngine() {
  const engine = useContext(Context);
  if (!engine) throw Error("Missing playback provider");
  return engine;
}
export function PlaybackProvider({
  scope,
  children,
  save,
}: {
  scope: string;
  children: ReactNode;
  save: (item: Listen, stamp?: number, complete?: boolean) => void;
}) {
  const [engine] = useState(() => new PlaybackEngine(scope));
  return (
    <Context.Provider value={engine}>
      {children}
      <Player engine={engine} save={save} />
    </Context.Provider>
  );
}
export function PlayAction({
  item,
  show = false,
  before,
}: {
  item: Listen;
  show?: boolean;
  before?: () => void;
}) {
  const engine = useContext(Context);
  const canQueue = useSyncExternalStore(
    engine?.subscribe ?? (() => () => {}),
    () => !!engine?.native && engine.item?.url !== item.url,
    () => false,
  );
  if (!engine || engine.scope === "loading" || !webUrl(item.url)) return null;
  const browse =
    show || (!!sourceInfo(item.url).apple && !sourceInfo(item.url).hasEpisode);
  return (
    <>
      <button
        type="button"
        className="listen-action"
        aria-label={
          (browse ? "Browse episodes of " : "Listen to ") + item.title
        }
        onClick={() => {
          before?.();
          void engine.select(item);
        }}
      >
        {browse ? <ListMusic size={16} /> : <Play size={16} />}{" "}
        {browse && show && item.creator === item.title
          ? item.title
          : browse
            ? "Episodes"
            : "Listen"}
      </button>
      {canQueue && !browse && (
        <button
          className="listen-action"
          aria-label={"Queue " + item.title}
          onClick={() =>
            engine.enqueue({
              url: item.url,
              title: item.title,
              creator: item.creator,
              artwork: item.artwork,
              entryId: item.entryId,
            })
          }
        >
          <ListMusic size={16} /> Queue
        </button>
      )}
    </>
  );
}
export function PublisherShelf() {
  return (
    <section className="publisher-shelf">
      <h2>From the publisher</h2>
      <div>
        {shows.map((s) => (
          <PlayAction
            key={s.id}
            show
            item={{
              url: "https://podcasts.apple.com/podcast/id" + s.id,
              title: s.name,
              creator: s.name,
              artwork: "",
            }}
          />
        ))}
      </div>
    </section>
  );
}
export function ContinueListening() {
  const e = useEngine();
  useSyncExternalStore(e.subscribe, e.snapshot);
  const items = e.history
    .filter((p) => !p.complete && p.position > 0 && p.position < p.duration - 1)
    .slice(0, 4);
  if (!items.length) return null;
  return (
    <section className="continue-listen">
      <h2>Continue listening</h2>
      {items.map((p) => (
        <button key={p.item.url} onClick={() => void e.select(p.item)}>
          <Artwork item={p.item} />
          <span>
            {p.item.title}
            <small>
              {Math.floor((p.position / p.duration) * 100)}% ·{" "}
              {Math.ceil((p.duration - p.position) / 60)} min left
            </small>
          </span>
          <Play size={18} />
        </button>
      ))}
    </section>
  );
}
function Artwork({ item }: { item: Listen }) {
  const [failed, setFailed] = useState("");
  return item.artwork && failed !== item.artwork ? (
    <img
      className="play-art"
      src={item.artwork}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(item.artwork)}
    />
  ) : (
    <span className="play-art art-empty">
      <Disc3 aria-hidden="true" />
    </span>
  );
}
function VisibleVideo({ video, title }: { video: string; title: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.intersectionRatio >= 0.5),
      { threshold: [0, 0.5] },
    );
    observer.observe(holder.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="play-video" ref={holder}>
      {visible && (
        <iframe
          title={"YouTube player for " + title}
          className="play-video"
          referrerPolicy="strict-origin-when-cross-origin"
          src={"https://www.youtube-nocookie.com/embed/" + video}
          allow="encrypted-media; fullscreen"
          allowFullScreen
        />
      )}
    </div>
  );
}
function Player({
  engine: e,
  save,
}: {
  engine: PlaybackEngine;
  save: (item: Listen, stamp?: number, complete?: boolean) => void;
}) {
  useSyncExternalStore(e.subscribe, e.snapshot);
  const ref = useRef<HTMLAudioElement>(null),
    expandButton = useRef<HTMLButtonElement>(null);
  const [speed, setSpeed] = useState(1),
    [volume, setVolume] = useState(1),
    [catalog, setCatalog] = useState(""),
    [queuePanel, setQueuePanel] = useState(false);
  useEffect(() => {
    const a = ref.current!;
    const detach = e.attach(a);
    const events = [
      "loadedmetadata",
      "timeupdate",
      "playing",
      "pause",
      "waiting",
      "error",
      "ended",
    ];
    const changed = (event: Event) => e.event(event.type);
    for (const k of events) a.addEventListener(k, changed);
    const hide = () => {
      if (document.hidden) {
        e.checkpoint(true);
        if (e.state === "resolving") e.stop();
        else if (!e.native) e.expand(false);
      }
    };
    const navigate = () => {
      if (e.state === "resolving") e.stop();
      else if (!e.native) e.expand(false);
    };
    const exclusive = (event: Event) => {
      if (event.target instanceof HTMLVideoElement) a.pause();
      else if (event.target === a)
        for (const video of document.querySelectorAll("video")) video.pause();
    };
    document.addEventListener("play", exclusive, true);
    const flush = () => e.checkpoint(true);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("popstate", navigate);
    return () => {
      for (const k of events) a.removeEventListener(k, changed);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("popstate", navigate);
      document.removeEventListener("play", exclusive, true);
      detach();
    };
  }, [e]);
  const item = e.item,
    native = e.native,
    playing = e.state === "playing" || e.state === "buffering",
    result = e.result;
  function close() {
    setQueuePanel(false);
    if (e.state === "resolving") e.stop();
    else e.expand(false);
    expandButton.current?.focus();
  }
  function choose(ep: Episode): Track {
    const info = sourceInfo(item!.url);
    const sameEpisode =
      (!!item?.entryId && !info.apple) ||
      info.hasEpisode ||
      !!info.video ||
      new URL(item!.url).hostname === "open.spotify.com";
    const source = sameEpisode ? item! : ep;
    return {
      url: source.url,
      title: ep.title,
      creator: ep.creator,
      artwork: ep.artwork,
      entryId: sameEpisode ? item?.entryId : undefined,
      publisherUrl: ep.url,
      catalog:
        shows.find((s) => s.feed === ep.feed)?.id || info.apple || undefined,
    };
  }
  const toggle = (
    <button
      type="button"
      className="play-toggle"
      aria-label={playing ? "Pause" : "Play audio"}
      onClick={() => e.toggle()}
    >
      {playing ? <Pause /> : <Play />}
    </button>
  );
  const seek = (
    <input
      aria-label="Playback position"
      type="range"
      min={0}
      max={e.duration || 1}
      step={1}
      disabled={!e.duration}
      value={Math.min(e.position, e.duration)}
      onChange={(v) => e.seek(Number(v.target.value))}
    />
  );
  const rate = (
    <select
      aria-label="Playback speed"
      value={speed}
      onChange={(v) => {
        const n = Number(v.target.value);
        setSpeed(n);
        if (e.audio) e.audio.defaultPlaybackRate = e.audio.playbackRate = n;
      }}
    >
      {[0.75, 1, 1.25, 1.5, 1.75, 2].map((n) => (
        <option key={n} value={n}>
          {n}×
        </option>
      ))}
    </select>
  );
  const level = (
    <label className="play-volume">
      <Volume2 size={17} />
      <input
        aria-label="Volume"
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={volume}
        onChange={(v) => {
          const n = Number(v.target.value);
          setVolume(n);
          if (e.audio) e.audio.volume = n;
        }}
      />
    </label>
  );
  const skip = (sec: number) => (
    <button
      aria-label={sec < 0 ? "Rewind 15 seconds" : "Forward 30 seconds"}
      onClick={() => e.seek(e.position + sec)}
    >
      {sec < 0 ? <RotateCcw /> : <RotateCw />}
      {Math.abs(sec)}
    </button>
  );
  return (
    <>
      <audio ref={ref} preload="metadata" />
      {(item || e.queue.length > 0) && (
        <aside className="playbar" aria-label="Listening player">
          {item && (
            <>
              <Artwork item={item} />
              <button
                className="track-info"
                onClick={() => {
                  setQueuePanel(false);
                  e.expand(true);
                }}
              >
                <b>{native?.title || item.title}</b>
                <small>
                  {e.state === "resolving"
                    ? "Finding publisher audio…"
                    : native?.creator || item.creator}
                </small>
              </button>
            </>
          )}
          {native && (
            <>
              <progress
                aria-label="Episode progress"
                max={e.duration || 1}
                value={e.position}
              />
              <div className="bar-seek">{seek}</div>
              {toggle}
              <div className="bar-settings">
                {rate}
                {level}
              </div>
            </>
          )}
          <button
            aria-label="Open playback queue"
            onClick={() => {
              setQueuePanel(true);
              e.expand(true);
            }}
          >
            <ListMusic />
          </button>
          <button
            ref={expandButton}
            aria-label="Expand player"
            onClick={() => {
              setQueuePanel(false);
              e.expand(true);
            }}
          >
            <ChevronUp />
          </button>
        </aside>
      )}
      {e.expanded && (
        <Modal
          title={queuePanel ? "Listening queue" : "Now playing"}
          close={close}
        >
          <section className="now-playing">
            {queuePanel ? (
              <>
                <ol className="episode-list">
                  {e.queue.map((t, i) => (
                    <li key={t.url}>
                      <span>{t.title}</span>
                      <button
                        aria-label={"Move up " + t.title}
                        disabled={!i}
                        onClick={() => {
                          const l = [...e.queue];
                          [l[i - 1], l[i]] = [l[i], l[i - 1]];
                          e.setQueue(l);
                        }}
                      >
                        <ChevronUp />
                      </button>
                      <button
                        aria-label={"Move down " + t.title}
                        disabled={i === e.queue.length - 1}
                        onClick={() => {
                          const l = [...e.queue];
                          [l[i + 1], l[i]] = [l[i], l[i + 1]];
                          e.setQueue(l);
                        }}
                      >
                        <ChevronDown />
                      </button>
                      <button
                        aria-label={"Remove " + t.title}
                        onClick={() =>
                          e.setQueue(e.queue.filter((x) => x !== t))
                        }
                      >
                        <X />
                      </button>
                      <button
                        aria-label={"Play " + t.title}
                        onClick={() => {
                          e.setQueue(e.queue.filter((x) => x !== t));
                          setQueuePanel(false);
                          void e.select(t);
                        }}
                      >
                        <Play />
                      </button>
                    </li>
                  ))}
                </ol>
                {!e.queue.length ? (
                  <p>Your queue is empty.</p>
                ) : (
                  <button onClick={() => e.setQueue([])}>Clear queue</button>
                )}
                <button onClick={() => setQueuePanel(false)}>
                  Now playing
                </button>
              </>
            ) : (
              item && (
                <>
                  <div className="playing-heading">
                    <Artwork item={item} />
                    <div>
                      <small>
                        {native
                          ? "Publisher audio"
                          : result?.show || "Original source"}
                      </small>
                      <h3>{native?.title || item.title}</h3>
                      <p>{native?.creator || item.creator}</p>
                    </div>
                  </div>
                  {native && (
                    <>
                      <div className="play-scrub">
                        {seek}
                        <small>
                          {clockTime(Math.floor(e.position))} /{" "}
                          {e.duration ? clockTime(Math.floor(e.duration)) : "—"}
                        </small>
                      </div>
                      <div className="transport">
                        {skip(-15)}
                        {toggle}
                        {skip(30)}
                        {rate}
                        {level}
                      </div>
                    </>
                  )}
                  <p role="status">
                    {e.notice ||
                      (e.state === "resolving"
                        ? "Finding publisher audio…"
                        : result?.reason ||
                          (e.state === "buffering" ? "Buffering…" : ""))}
                  </p>
                  {result?.video && (
                    <VisibleVideo
                      key={result.video}
                      video={result.video}
                      title={item.title}
                    />
                  )}
                  {!native && e.state !== "resolving" && (
                    <>
                      <div className="catalog-choice">
                        <label>
                          Publisher feed
                          <select
                            value={catalog}
                            onChange={(v) => setCatalog(v.target.value)}
                          >
                            <option value="">Select a show</option>
                            {shows.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          disabled={!catalog}
                          onClick={() => void e.select(item, catalog, false)}
                        >
                          Browse episodes
                        </button>
                      </div>
                      {!!result?.episodes.length &&
                        (sourceInfo(item.url).video ||
                          new URL(item.url).hostname === "open.spotify.com" ||
                          sourceInfo(item.url).hasEpisode) && (
                          <p>
                            Choose the recording that matches your saved
                            episode. Your original link stays with the record.
                          </p>
                        )}
                      {!!result?.episodes.length && (
                        <ol
                          className="episode-list"
                          aria-label="Publisher episodes"
                        >
                          {result.episodes.map((ep) => (
                            <li key={ep.guid + ep.url}>
                              <span>{ep.title}</span>
                              <button
                                aria-label={"Play " + ep.title}
                                onClick={() => e.start(choose(ep), ep)}
                              >
                                <Play />
                              </button>
                              <button
                                aria-label={"Queue " + ep.title}
                                onClick={() => e.enqueue(choose(ep))}
                              >
                                <ListMusic />
                              </button>
                            </li>
                          ))}
                        </ol>
                      )}
                    </>
                  )}
                  <div className="playing-actions">
                    <a href={item.url} target="_blank" rel="noreferrer">
                      {sourceInfo(item.url).video
                        ? "Open in YouTube"
                        : new URL(item.url).hostname === "open.spotify.com"
                          ? "Open in Spotify"
                          : "Original source"}{" "}
                      <ArrowUpRight size={15} />
                    </a>
                    {native && (
                      <>
                        {native.audio.startsWith(
                          "https://cdn.simplecast.com/audio/",
                        ) &&
                          !new URL(native.audio).search && (
                            <a
                              href={
                                native.audio + "#t=" + Math.floor(e.position)
                              }
                              target="_blank"
                              rel="noreferrer"
                            >
                              Audio link at {clockTime(Math.floor(e.position))}
                            </a>
                          )}
                        <button onClick={() => e.enqueue(item, true)}>
                          Play next
                        </button>
                        <button onClick={() => e.enqueue(item)}>
                          Add to queue
                        </button>
                        <button
                          onClick={() => {
                            close();
                            save(
                              item,
                              undefined,
                              e.history.find((p) => p.item.url === item.url)
                                ?.complete,
                            );
                          }}
                        >
                          <Bookmark /> Save to collection
                        </button>
                        <button
                          onClick={() => {
                            close();
                            save(item, Math.floor(e.audio?.currentTime || 0));
                          }}
                        >
                          <NotebookPen /> Timestamped Liner Note
                        </button>
                      </>
                    )}
                    <button onClick={() => setQueuePanel(true)}>
                      <ListMusic /> Queue ({e.queue.length})
                    </button>
                    <button onClick={() => e.stop()}>Close player</button>
                  </div>
                </>
              )
            )}
          </section>
        </Modal>
      )}
    </>
  );
}
