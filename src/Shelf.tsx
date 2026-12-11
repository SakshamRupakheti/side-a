import { PlayAction, PublisherShelf } from "./Playback";
import { ArrowUpRight, ArrowRight, BookmarkPlus, Headphones, Search } from "lucide-react";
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
          Search podcasts right here. Find an episode, check available audio,
          and save it to your diary without copying links.
        </p>
        <div className="catalog-source-switch" role="group" aria-label="Search for">
          <button
            type="button"
            className="button"
            aria-pressed={mode === "episodes"}
            disabled={act.busy}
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
            disabled={act.busy}
            onClick={() => {
              setMode("shows");
              setResult(null);
            }}
          >
            Shows
          </button>
          <a className="button" href="/people">
            Listeners <ArrowUpRight size={15} />
          </a>
        </div>
        {!signedIn && (
          <p className="catalog-access-note">
            Search and listen without signing in. Saving to a diary asks you
            to continue with an account.
          </p>
        )}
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
            placeholder={mode === "episodes" ? "Search episodes, topics or creators" : "Search podcast shows"}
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
        <section className="listsection catalog-section" aria-label="Search results">
          <div className="catalog-results-heading">
            <div>
              <p className="eyebrow">EXPLORE RESULTS</p>
              <h2>{mode === "episodes" ? "Episodes" : "Podcasts"} found<span>.</span></h2>
            </div>
            <p className="catalog-provenance">
              {result.results.length} results · {result.source}
            </p>
          </div>
          {!result.results.length ? (
            <p role="status">
              No matching {mode === "episodes" ? "episodes" : "shows"}.
              Try another title or creator.
            </p>
          ) : (
            <div className="catalog-results">
              {result.results.map((s, i) => (
                <article className="catalog-card" key={s.url + i}>
                  <div className="catalog-card-main">
                    {s.artwork ? (
                      <img
                        className="catalog-card-art"
                        src={s.artwork}
                        alt=""
                        width={84}
                        height={84}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="catalog-card-art catalog-card-art-empty">
                        <Headphones aria-hidden="true" size={30} />
                      </span>
                    )}
                    <div className="catalog-card-copy">
                      <p className="catalog-kind">
                        {mode === "episodes" ? "PODCAST EPISODE" : "PODCAST SHOW"}
                      </p>
                      <h3>{s.title}</h3>
                      {s.creator && <p>{s.creator}</p>}
                      {s.show_name && s.show_name !== s.creator && (
                        <p className="catalog-show-name">{s.show_name}</p>
                      )}
                    </div>
                  </div>
                  <div className="catalog-card-actions">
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
                        {signedIn ? "Save to diary" : "Sign in to save"}
                      </button>
                    )}
                    <a
                      className="catalog-source-link"
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={"Open original source for " + s.title}
                    >
                      Original <ArrowUpRight size={14} />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
          <p className="catalog-provenance">
            Playback depends on publisher availability. A directory match does
            not guarantee a supported audio recording in Suni.
          </p>
        </section>
      )}
      <PublisherShelf />
      <Shelf full save={save} />
    </>
  );
}
