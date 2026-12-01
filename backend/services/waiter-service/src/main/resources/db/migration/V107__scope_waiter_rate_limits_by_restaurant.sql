-- The bucket cap of the request rate limits becomes per restaurant (ADR-WAITER-002, extended): one tenant filling
-- its counters must not refuse new scopes of other restaurants. tenant_key is the SHA-256 (hex) of the restaurant
-- the bucket belongs to; no raw restaurant id is stored. The rows are short-lived counters, not business data, so
-- the ones written before this column existed are dropped instead of being backfilled.
DELETE FROM waiter_rate_limits;

ALTER TABLE waiter_rate_limits
    ADD COLUMN tenant_key varchar(64) NOT NULL CHECK (length(tenant_key) = 64);

CREATE INDEX ix_waiter_rate_limits_tenant ON waiter_rate_limits (operation, tenant_key);
