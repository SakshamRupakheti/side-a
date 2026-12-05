CREATE TABLE playback_progress (
  owner TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  updated INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY(owner, source)
) WITHOUT ROWID;
CREATE INDEX playback_recent ON playback_progress(owner, updated DESC);
