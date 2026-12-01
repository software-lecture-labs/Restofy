-- Shared request counters of the staff and guest rate limits (ADR-WAITER-002, extended). One row per operation
-- and bucket: a fixed window that every Waiter instance counts in, so the limits hold across instances.
-- The bucket key is the SHA-256 (hex) of the scope (restaurant, staff user or guest session); no raw identity
-- is stored. Rows of an elapsed window are reused or purged; nothing here is business data.
CREATE TABLE waiter_rate_limits (
    operation  varchar(32) NOT NULL,
    bucket_key varchar(64) NOT NULL CHECK (length(bucket_key) = 64),
    attempts   integer     NOT NULL CHECK (attempts BETWEEN 1 AND 100001),
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (operation, bucket_key)
);

CREATE INDEX ix_waiter_rate_limits_expiry ON waiter_rate_limits (expires_at);
