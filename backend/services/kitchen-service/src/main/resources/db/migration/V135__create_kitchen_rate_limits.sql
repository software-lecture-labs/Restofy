-- KITCHEN-INT-05: shared, short-lived staff request counters. No other service database is referenced.
CREATE TABLE kitchen_rate_limits (
    restaurant_id uuid NOT NULL,
    operation varchar(40) NOT NULL,
    bucket_key char(64) NOT NULL,
    attempts integer NOT NULL,
    expires_at timestamptz NOT NULL,
    CONSTRAINT pk_kitchen_rate_limits PRIMARY KEY (restaurant_id, operation, bucket_key),
    CONSTRAINT ck_kitchen_rate_limits_attempts CHECK (attempts > 0),
    CONSTRAINT ck_kitchen_rate_limits_bucket_key CHECK (bucket_key ~ '^[0-9a-f]{64}$')
);

CREATE INDEX ix_kitchen_rate_limits_expiry ON kitchen_rate_limits (expires_at);
