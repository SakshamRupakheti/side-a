import { useState, useEffect, useMemo, useRef } from "react";
import {
  BookmarkPlus,
  SlidersHorizontal,
  Plus,
  Minus,
  ArrowUpRight,
} from "lucide-react";
import { api, Modal, message } from "./ui";
import { PlayAction } from "./Playback";
import { blank, type Draft } from "../shared/diary";
import {
  freshTaste,
  emptyPreferences,
  recommend,
  topics,
  languages,
  type Preferences,
  type Taste,
} from "../shared/resonance";
import { library } from "../shared/resonance-library";
import { previewExport, type ImportedSignal } from "../shared/resonance-import";
import "./resonance.css";
type Props = {
  scope?: string;
  email?: string;
  save: (d: Draft) => void;
  signIn: () => void;
};
type Reply = { available: boolean; taste?: Taste; generation?: number };
export default function Resonance({ scope, email, save, signIn }: Props) {
  const [taste, setTaste] = useState(freshTaste),
    [available, setAvailable] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [edit, setEdit] = useState(false),
    [importing, setImporting] = useState(false),
    [review, setReview] = useState<ImportedSignal[] | null>(null);
  const [form, setForm] = useState<Preferences>(emptyPreferences),
    [favorite, setFavorite] = useState(""),
    [notice, setNotice] = useState("");
  const generation = useRef(0),
    consentGeneration = useRef(0),
    formGeneration = useRef(0),
    locked = useRef(false);
  function accept(r: Reply) {
    consentGeneration.current = r.generation ?? 0;
    setAvailable(r.available);
    setTaste(r.taste || freshTaste());
  }
  useEffect(() => {
    let active = true;
    async function refresh() {
      const id = ++generation.current;
      if (!scope || locked.current) return;
      try {
        const r = await api<Reply>("/me/resonance");
        if (active && id === generation.current) {
          accept(r);
          setError("");
        }
      } catch {
        if (active)
          setError(
            "Personalization is unavailable. You can still browse publisher episodes.",
          );
      }
    }
    void refresh();
    window.addEventListener("suni-resonance-changed", refresh);
    return () => {
      active = false;
      generation.current++;
      window.removeEventListener("suni-resonance-changed", refresh);
    };
  }, [scope]);
  const ranked = useMemo(() => recommend(library, taste), [taste]);
  function interests() {
    if (!scope) {
      signIn();
      return;
    }
    formGeneration.current = consentGeneration.current;
    setForm(taste.prefs);
    setFavorite(taste.prefs.favorites.join(", "));
    setError("");
    setEdit(true);
  }
  async function update(action: Record<string, unknown> | null) {
    if (!scope) {
      signIn();
      return false;
    }
    if (locked.current) return false;
    locked.current = true;
    generation.current++;
    const expected =
      edit || importing ? formGeneration.current : consentGeneration.current;
    setBusy(true);
    setError("");
    try {
      const r = await api<Reply>(
        "/me/resonance",
        action ? "PUT" : "DELETE",
        action
          ? { scope, update: action, generation: expected }
          : { scope, generation: expected },
      );
      accept(r);
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function feedback(id: string, title: string, value: number) {
    if (await update({ action: "feedback", id, value }))
      setNotice(
        value === 5
          ? "Updated your selection using “" + title + "”."
          : value === -5
            ? "Hidden from your recommendations: " + title
            : "Removed this preference.",
      );
  }
  function toggle(key: "topics" | "languages", value: string) {
    setForm((p) => ({
      ...p,
      [key]: p[key].includes(value)
        ? p[key].filter((x) => x !== value)
        : [...p[key], value],
    }));
  }
  if (!available)
    return scope ? (
      <section className="resonance" aria-label="Personalization privacy">
        <h2>Personalization is paused.</h2>
        <p>
          You can still export your data or delete your saved interests and
          listening preferences.
        </p>
        <a href="/api/me/export" download>
          Export my data
        </a>
        <button
          className="button"
          disabled={busy}
          onClick={async () => {
            if (await update(null))
              setNotice("Your taste profile was deleted.");
          }}
        >
          Turn off and reset
        </button>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    ) : null;
  return (
    <section
      className="resonance"
      id="for-you"
      aria-label="Podcast recommendations"
    >
      <div className="res-head">
        <div>
          <p className="eyebrow">RESONANCE</p>
          <h2>
            {taste.enabled ? "For you" : "From the listening desk"}
            <span>.</span>
          </h2>
        </div>
        <button className="button" onClick={interests}>
          <SlidersHorizontal size={16} />
          {taste.enabled ? "Edit interests" : "Choose interests"}
        </button>
      </div>
      <p className="muted">
        {taste.enabled
          ? "Picked from independent publisher archives using the interests and listening you chose to share with Resonance."
          : "A selection from independent publisher archives. Choose interests for a personal edition."}
      </p>
      {ranked.length > 0 && (
        <div className="res-shows">
          <small>Shows in your selection</small>
          {ranked
            .filter(
              (r, i, all) =>
                all.findIndex((x) => x.item.show === r.item.show) === i,
            )
            .slice(0, 3)
            .map(({ item }) => (
              <a
                key={item.show}
                href={
                  item.source === "hpr"
                    ? "https://hackerpublicradio.org/"
                    : new URL("../", item.url).href
                }
                target="_blank"
                rel="noreferrer"
              >
                {item.show} <ArrowUpRight size={13} />
              </a>
            ))}
        </div>
      )}
      <ol className="res-list">
        {ranked.map(({ item, reason, explore }) => (
          <li key={item.id}>
            <div>
              <small>
                {item.show}
                {item.creator !== item.show ? " · " + item.creator : ""}
                {item.source === "hpr" && (
                  <>
                    {" "}
                    ·{" "}
                    <a
                      href="https://creativecommons.org/licenses/by-sa/4.0/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      CC BY-SA 4.0
                    </a>
                  </>
                )}
              </small>
              <h3>
                <a href={item.url} target="_blank" rel="noreferrer">
                  {item.title}
                </a>
              </h3>
              <p>
                {explore ? "A different show in this selection" : reason}
                {item.duration > 0
                  ? " · " + Math.round(item.duration / 60) + " min"
                  : ""}
              </p>
            </div>
            <div className="res-actions">
              {item.audio ? (
                <PlayAction item={{ ...item, artwork: "" }} />
              ) : (
                <a
                  className="listen-action"
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  At publisher <ArrowUpRight size={15} />
                </a>
              )}
              <button
                aria-label={"Save " + item.title}
                onClick={() =>
                  save({
                    ...blank,
                    url: item.url,
                    title: item.title,
                    creator: item.creator,
                    show_name: item.show,
                  })
                }
              >
                <BookmarkPlus size={15} /> Save
              </button>
              {taste.enabled && (
                <>
                  <button
                    disabled={busy}
                    aria-pressed={taste.signals[item.id]?.feedback?.value === 5}
                    onClick={() =>
                      void feedback(
                        item.id,
                        item.title,
                        taste.signals[item.id]?.feedback?.value === 5 ? 0 : 5,
                      )
                    }
                  >
                    <Plus size={15} /> More like this
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void feedback(item.id, item.title, -5)}
                  >
                    <Minus size={15} /> Not interested
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
      {!ranked.length && (
        <p>
          You’ve reached the end of this selection. Explore the directory below.
        </p>
      )}
      {taste.enabled && (
        <button
          className="plainlink"
          onClick={() => {
            setReview(null);
            setError("");
            formGeneration.current = consentGeneration.current;
            setImporting(true);
          }}
        >
          Use a previous suni. listening export
        </button>
      )}
      {error && !edit && !importing && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {edit && (
        <Modal title="Your listening DNA" close={() => setEdit(false)}>
          <form
            className="res-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await update({
                  action: "enable",
                  prefs: {
                    ...form,
                    favorites: favorite
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                      .slice(0, 5),
                  },
                })
              ) {
                setEdit(false);
                setNotice("Your listening preferences are saved.");
              }
            }}
          >
            <p>
              Choose any interests. Enabling Resonance also uses matching diary
              saves and native listening in this catalog. Your profile is
              private.
            </p>
            <fieldset>
              <legend>Which topics make you curious?</legend>
              {topics.map((t) => (
                <label key={t}>
                  <input
                    type="checkbox"
                    checked={form.topics.includes(t)}
                    onChange={() => toggle("topics", t)}
                  />
                  {t}
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Which languages do you listen in?</legend>
              {Object.entries(languages).map(([k, v]) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={form.languages.includes(k)}
                    onChange={() => toggle("languages", k)}
                  />
                  {v}
                </label>
              ))}
            </fieldset>
            <label>
              Favorite shows or creators{" "}
              <small>Optional · up to five, separated by commas</small>
              <input
                value={favorite}
                maxLength={300}
                onChange={(e) => setFavorite(e.target.value)}
              />
            </label>
            <label>
              Episode length
              <select
                value={form.duration}
                onChange={(e) =>
                  setForm({
                    ...form,
                    duration: e.target.value as Preferences["duration"],
                  })
                }
              >
                <option value="any">Any length</option>
                <option value="short">Under 30 minutes</option>
                <option value="long">30 minutes or longer</option>
              </select>
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="res-actions">
              <button className="button primary" disabled={busy}>
                Save preferences
              </button>
              <button type="button" onClick={() => setEdit(false)}>
                Skip for now
              </button>
              {taste.enabled && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (await update(null)) {
                      setEdit(false);
                      setNotice(
                        "Personalization is off. Your taste profile was deleted.",
                      );
                    }
                  }}
                >
                  Turn off and reset
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}
      {importing && (
        <Modal
          title="Use your suni. listening history"
          close={() => setImporting(false)}
        >
          <div className="res-form">
            <p>
              Select your own suni. diary export. Only matched publisher episode
              IDs, listening levels and dates are added after confirmation.
              Spotify and YouTube activity is excluded.
            </p>
            <input
              type="file"
              aria-label="suni. diary export"
              accept=".json,application/json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                setReview(null);
                setError("");
                if (!f) return;
                try {
                  if (f.size > 8 * 1024 * 1024)
                    throw Error("Choose an export smaller than 8 MiB.");
                  setReview(
                    previewExport(JSON.parse(await f.text()), email || ""),
                  );
                } catch (err) {
                  setError(message(err));
                }
              }}
            />
            {review && (
              <p>
                {review.length} eligible episode{review.length === 1 ? "" : "s"}{" "}
                found.
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            <button
              className="button primary"
              disabled={!review?.length || busy}
              onClick={async () => {
                if (await update({ action: "import", records: review })) {
                  setImporting(false);
                  setNotice("Your eligible listening history was applied.");
                }
              }}
            >
              Use these episodes
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
