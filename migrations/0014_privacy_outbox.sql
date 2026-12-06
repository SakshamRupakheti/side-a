-- Independent replication retains these minimal identifiers after account deletion.
CREATE TABLE privacy_stream(id INTEGER PRIMARY KEY CHECK(id=1),epoch TEXT NOT NULL);
INSERT INTO privacy_stream VALUES(1,lower(hex(randomblob(16))));
CREATE TABLE privacy_outbox(
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 action TEXT NOT NULL, owner TEXT NOT NULL, target TEXT,
 active INTEGER, at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER privacy_user_delete BEFORE DELETE ON user BEGIN
 INSERT INTO privacy_outbox(action,owner) VALUES('delete-account',OLD.id);
END;
CREATE TRIGGER privacy_entry_delete BEFORE DELETE ON entry BEGIN
 INSERT INTO privacy_outbox(action,owner,target) VALUES('delete-entry',OLD.owner,OLD.id);
END;
-- Any edited private record is discarded during older-snapshot recovery.
-- This avoids retaining old text or trying to infer why a user edited it.
CREATE TRIGGER privacy_entry_edit AFTER UPDATE OF title,creator,show_name,note,takeaway,experience,status,replays,rating,history_evidence ON entry
WHEN OLD.title IS NOT NEW.title OR OLD.creator IS NOT NEW.creator OR OLD.show_name IS NOT NEW.show_name OR OLD.note IS NOT NEW.note OR OLD.takeaway IS NOT NEW.takeaway OR OLD.experience IS NOT NEW.experience OR OLD.status IS NOT NEW.status OR OLD.replays IS NOT NEW.replays OR OLD.rating IS NOT NEW.rating OR OLD.history_evidence IS NOT NEW.history_evidence BEGIN
 INSERT INTO privacy_outbox(action,owner,target) VALUES('delete-entry',NEW.owner,NEW.id);
END;
CREATE TRIGGER privacy_moment_delete BEFORE DELETE ON favorite_moment BEGIN
 INSERT INTO privacy_outbox(action,owner,target) SELECT 'delete-entry',owner,id FROM entry WHERE id=OLD.entry_id;
END;
CREATE TRIGGER privacy_moment_edit AFTER UPDATE ON favorite_moment BEGIN
 INSERT INTO privacy_outbox(action,owner,target) SELECT 'delete-entry',owner,id FROM entry WHERE id=NEW.entry_id;
END;
CREATE TRIGGER privacy_account_delete BEFORE DELETE ON account BEGIN
 INSERT INTO privacy_outbox(action,owner,target) VALUES('unlink',OLD.user_id,OLD.id);
END;
CREATE TRIGGER privacy_consent AFTER UPDATE OF resonance_generation ON user
WHEN NEW.resonance_generation>OLD.resonance_generation BEGIN
 INSERT INTO privacy_outbox(action,owner) VALUES('reset-resonance',NEW.id);
END;
CREATE TRIGGER privacy_taste_delete BEFORE DELETE ON resonance_profile BEGIN
 INSERT INTO privacy_outbox(action,owner) VALUES('reset-resonance',OLD.owner);
END;
CREATE TRIGGER privacy_profile_edit AFTER UPDATE OF published,bio,display_name ON profile
WHEN OLD.published>NEW.published OR OLD.bio IS NOT NEW.bio OR OLD.display_name IS NOT NEW.display_name BEGIN
 INSERT INTO privacy_outbox(action,owner) VALUES('unpublish-profile',NEW.user_id);
END;
CREATE TRIGGER privacy_entry_unpublish AFTER UPDATE OF shared ON entry WHEN OLD.shared>NEW.shared BEGIN
 INSERT INTO privacy_outbox(action,owner,target) VALUES('unpublish-entry',NEW.owner,NEW.id);
END;
CREATE TRIGGER privacy_post_delete BEFORE DELETE ON social_post BEGIN
 INSERT INTO privacy_outbox(action,owner,target) VALUES('unpublish-post',OLD.owner,OLD.id);
END;
CREATE TRIGGER privacy_post_edit AFTER UPDATE OF published,caption,include_takeaway,include_moments ON social_post
WHEN OLD.published>NEW.published OR OLD.caption IS NOT NEW.caption OR OLD.include_takeaway>NEW.include_takeaway OR OLD.include_moments>NEW.include_moments BEGIN
 INSERT INTO privacy_outbox(action,owner,target) VALUES('unpublish-post',NEW.owner,NEW.id);
END;
CREATE TRIGGER privacy_block_insert AFTER INSERT ON social_block BEGIN
 INSERT INTO privacy_outbox(action,owner,target,active) VALUES('block',NEW.blocker,NEW.blocked,1);
END;
CREATE TRIGGER privacy_block_delete BEFORE DELETE ON social_block BEGIN
 INSERT INTO privacy_outbox(action,owner,target,active) VALUES('block',OLD.blocker,OLD.blocked,0);
END;

