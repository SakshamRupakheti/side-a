import { PlayAction } from "./Playback";
import { useEffect, useState } from "react";
import { blank, type Draft } from "../shared/diary";
import { regions, type Region, type Chart } from "../shared/charts";
import { api, message } from "./ui";
export default function Trending({ save }: { save: (draft: Draft) => void }) {
  const [region, setRegion] = useState<Region>("us");
  return (
    <section className="pageintro trending">
      <p className="eyebrow">
        <span className="dash" />
        Apple Podcasts charts
      </p>
      <h1>
        Trending <em>podcasts.</em>
      </h1>
      <label>
        Country
        <select
          aria-label="Country"
          value={region}
          onChange={(e) => setRegion(e.target.value as Region)}
        >
          {Object.entries(regions).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <RegionalList key={region} region={region} save={save} />
    </section>
  );
}
function RegionalList({
  region,
  save,
}: {
  region: Region;
  save: (draft: Draft) => void;
}) {
  const [chart, setChart] = useState<Chart | null>(null),
    [genre, setGenre] = useState(""),
    [error, setError] = useState(""),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    api<Chart>("/trending?country=" + region)
      .then((c) => {
        if (active) setChart(c);
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    return () => {
      active = false;
    };
  }, [region, attempt]);
  if (error)
    return (
      <p role="alert">
        {error}{" "}
        <button
          className="button"
          onClick={() => {
            setError("");
            retry((n) => n + 1);
          }}
        >
          Retry
        </button>
      </p>
    );
  if (!chart)
    return (
      <>
        <p role="status">Loading the {regions[region]} chart…</p>
        <div className="chart-skeleton" aria-hidden="true" />
      </>
    );
  const shows = chart.shows.filter((s) => !genre || s.genre === genre);
  return (
    <>
      <label>
        Category
        <select
          aria-label="Category"
          value={genre}
          onChange={(e) => setGenre(e.target.value)}
        >
          <option value="">All categories</option>
          {Array.from(new Set(chart.shows.map((s) => s.genre).filter(Boolean)))
            .sort()
            .map((g) => (
              <option key={g}>{g}</option>
            ))}
        </select>
      </label>
      <p className="muted">
        {regions[region]} · Top 25 ·{" "}
        {chart.snapshot && "Last available chart · "}{" "}
        {chart.updated
          ? "Updated " + new Date(chart.updated).toLocaleString()
          : "Update time unavailable"}
      </p>
      {shows.length === 0 ? (
        <p role="status">No chart listings available.</p>
      ) : (
        <ol className="chart-list" aria-label={regions[region] + " chart"}>
          {shows.map((s) => (
            <li key={s.url} value={s.rank}>
              <strong>#{s.rank}</strong>
              {s.artwork ? (
                <img
                  src={s.artwork}
                  width="72"
                  height="72"
                  loading="lazy"
                  alt=""
                />
              ) : (
                <span aria-hidden="true" />
              )}
              <div>
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.title}
                </a>
                <PlayAction item={s} show />
                <small>
                  {[s.creator, s.genre].filter(Boolean).join(" · ")}
                </small>
              </div>
              <button
                className="button"
                aria-label={"Save " + s.title}
                onClick={() =>
                  save({
                    ...blank,
                    title: s.title.slice(0, 250),
                    show_name: s.title.slice(0, 180),
                    creator: s.creator.slice(0, 180),
                    artwork: s.artwork,
                    url: s.url,
                    status: "want",
                  })
                }
              >
                Save
              </button>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
