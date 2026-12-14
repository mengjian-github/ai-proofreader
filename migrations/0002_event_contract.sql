-- Align aggregate event storage with the site's event contract.
UPDATE shipsite_events SET id = 'evt_' || id WHERE id NOT LIKE 'evt_%';
ALTER TABLE shipsite_events RENAME COLUMN created_at TO occurred_at;
ALTER TABLE shipsite_events ADD COLUMN sid TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events(occurred_at);
