import { PlayAction, PublisherShelf } from "./Playback";
import { ArrowUpRight, ArrowRight, BookmarkPlus, Search } from "lucide-react";
import { lazy, Suspense, useState } from "react";
const Resonance = lazy(() => import("./Resonance"));
import { api, ErrorText, useAction } from "./ui";
import { blank, formats, rooms, type Draft } from "../shared/diary";
import { picks, draftFromPick } from "./picks";

export function Shelf({
  full = false,
  save,
}: {
  full?: boolean;
  save: (d: Draft) => void;
}) {
  return (
    <section className="shelf">
      <div className="section-heading">
        <div>
          <p className="eyebrow">EDITORIAL SELECTION</p>
          <h2>
            The open archive<span>.</span>
          </h2>
        </div>
        {!full && (
          <a className="plainlink" href="/discover">
            Discover all <ArrowRight size={16} />
          </a>
        )}
      </div>
      {formats.map((kind) => (
        <section className={"room room-" + kind} key={kind}>
          <h3>{rooms[kind]}</h3>
          <div className="picks">
            {picks
              .filter((p) => p.kind === kind)
              .map((p) => (
                <article className="pick" key={p.art}>
                  <a
                    href={p.url}
                    className="pick-art"
                    target="_blank"
                    rel="noreferrer"
                    aria-label={"Open " + p.title}
                  >
                    <img
                      src={"/art/" + p.art + ".webp"}
                      width="160"
                      height="160"
                      loading="lazy"
                      alt=""
                    />
                  </a>
                  <div className="pick-text">
                    <small>
                      {p.kind} · {p.category}
                    </small>
                    <h3>
                      <a href={p.url} target="_blank" rel="noreferrer">
                        {p.title}
                      </a>
                    </h3>
                    <p>{p.show}</p>
                    {p.kind === "podcast" && (
                      <PlayAction
                        item={{ ...p, artwork: "/art/" + p.art + ".webp" }}
                      />
                    )}
                    {full && (
                      <>
                        <p className="why">{p.why}</p>
                        <button
                          className="plainlink"
                          onClick={() => save(draftFromPick(p))}
                        >
                          <BookmarkPlus size={15} />{" "}
                          {p.kind === "podcast"
                            ? "Log episode"
                            : p.kind === "documentary"
                              ? "Log film"
                              : "Log book"}
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
          </div>
        </section>
      ))}
    </section>
  );
}
export function Discover({
  save,
  signedIn,
  signIn,
  resonance,
  scope,
  email,
}: {
  resonance?: boolean;
  scope?: string;
  email?: string;
  save: (d: Draft) => void;
  signedIn: boolean;
  signIn: () => void;
}) {
  const [q, setQ] = useState(""),
    [mode, setMode] = useState<"episodes" | "shows">("episodes"),
    [result, setResult] = useState<{
      source: string;
      results: {
        title: string;
        creator: string;
        url: string;
        show_name?: string;
        artwork?: string;
      }[];
    } | null>(null),
    act = useAction();
  return (
    <>
      <section className="pageintro">
        <p className="eyebrow">
          <span className="dash" /> DISCOVERY
        </p>
        <h1>
          Find your next <em>listen.</em>
        </h1>
        <p>
          <a href="/feed">Listening feed</a> ·{" "}
          <a href="/people">Find listeners</a>
        </p>
        <p>
          Find podcast episodes directly and save them to your collection without copying a link.
        </p>
        <div className="catalog-source-switch" role="group" aria-label="Search for">
          <button
            type="button"
            className="button"
            aria-pressed={mode === "episodes"}
            onClick={() => {
              setMode("episodes");
              setResult(null);
            }}
          >
            Episodes
          </button>
          <button
            type="button"
            className="button"
            aria-pressed={mode === "shows"}
            onClick={() => {
              setMode("shows");
              setResult(null);
            }}
          >
            Shows
          </button>
        </div>
        <form
          className="searchbar"
          onSubmit={(e) => {
            e.preventDefault();
            void act.run(async () => {
              setResult(null);
              setResult(
                await api(
                  "/search?type=" +
                    mode +
                    "&q=" +
                    encodeURIComponent(q.trim()),
                ),
              );
            });
          }}
        >
          <Search />
          <input
            aria-label="Search podcasts"
            placeholder="Search for a podcast or creator"
            minLength={2}
            maxLength={100}
            required
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button className="button" disabled={act.busy}>
            {act.busy ? "Searching…" : "Search"}
          </button>
        </form>
        <ErrorText text={act.error} />
      </section>
      {resonance && (
        <Suspense fallback={null}>
          <Resonance
            key={scope || "guest"}
            scope={scope}
            email={email}
            save={save}
            signIn={signIn}
          />
        </Suspense>
      )}
      {result && (
        <section className="listsection">
          <h2>Directory results</h2>
          <p className="muted">From {result.source}</p>
          {!result.results.length && (
            <p>No matches found. Try another episode, show or creator.</p>
          )}
          {result.results.map((s, i) => (
            <div key={s.url + i} className="catalog-result">
              <a
                className="result"
                target="_blank"
                rel="noreferrer"
                href={s.url}
              >
                <span>
                  <b>{s.title}</b>
                  <small>
                    {s.creator}
                    {s.show_name && s.show_name !== s.creator
                      ? " · " + s.show_name
                      : ""}
                  </small>
                </span>
                <ArrowUpRight />
              </a>
              <div className="catalog-result-actions">
                <PlayAction
                  item={{ ...s, artwork: s.artwork || "" }}
                  show={mode === "shows"}
                />
                {mode === "episodes" && (
                  <button
                    type="button"
                    className="listen-action"
                    onClick={() =>
                      save({
                        ...blank,
                        import_key: crypto.randomUUID(),
                        url: s.url,
                        title: s.title,
                        creator: s.creator,
                        show_name: s.show_name || "",
                        artwork: s.artwork || "",
                      })
                    }
                  >
                    <BookmarkPlus size={16} />
                    Save to collection
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}
      <PublisherShelf />
      <Shelf full save={save} />
    </>
  );
}
