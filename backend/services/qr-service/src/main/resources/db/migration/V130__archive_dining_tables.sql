-- Deleting a table archives its row: sessions, scans and receipts still refer to it.
ALTER TABLE dining_tables ADD COLUMN archived_at TIMESTAMPTZ;

ALTER TABLE dining_tables ADD CONSTRAINT ck_dining_tables_archived
    CHECK (archived_at IS NULL OR (NOT is_active AND isfinite(archived_at)));

-- The number of an archived table can be used again.
ALTER TABLE dining_tables DROP CONSTRAINT uq_dining_tables_restaurant_number;
CREATE UNIQUE INDEX uq_dining_tables_restaurant_number
    ON dining_tables (restaurant_id, table_number) WHERE archived_at IS NULL;
