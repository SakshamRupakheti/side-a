CREATE TABLE resonance_profile (
 owner TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
 payload TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 dirty INTEGER NOT NULL DEFAULT 0
);
-- Invalidate only a consenting listener's materialized collection signals.
CREATE TRIGGER resonance_entry_insert AFTER INSERT ON entry
WHEN NEW.provider='publisher' AND NEW.provenance='manual'
BEGIN UPDATE resonance_profile SET dirty=1, revision=revision+1 WHERE owner=NEW.owner; END;
CREATE TRIGGER resonance_entry_update AFTER UPDATE OF provider,external_id,status,replays ON entry
WHEN (OLD.provider='publisher' OR NEW.provider='publisher') AND
 (OLD.external_id<>NEW.external_id OR OLD.status<>NEW.status OR OLD.replays<>NEW.replays OR OLD.provider<>NEW.provider)
BEGIN UPDATE resonance_profile SET dirty=1, revision=revision+1 WHERE owner=NEW.owner; END;
CREATE TRIGGER resonance_entry_delete AFTER DELETE ON entry
WHEN OLD.provider='publisher' AND OLD.provenance='manual'
BEGIN UPDATE resonance_profile SET dirty=1, revision=revision+1 WHERE owner=OLD.owner; END;
