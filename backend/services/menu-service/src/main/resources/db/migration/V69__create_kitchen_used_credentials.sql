-- MENU-INT-03 (PR #50 review): one-time use of the Kitchen service credential on the availability-command route.
-- A signed Kitchen request is valid for at most 30 seconds. Without a record of used credentials the SAME request (same
-- Authorization, same body) could be sent again inside that window; a command that was refused the first time (for
-- example VERSION_CONFLICT, which leaves no command row) could then be applied after the state changed, although Kitchen
-- treats every refusal as final. Each accepted credential's jti is stored here BEFORE the command runs, in its own
-- committed statement, so a second use is refused whatever the first outcome was, on every Menu instance and after a restart.
--
-- No restaurant_id: this is not tenant data but a nonce register of one calling service. key_id is the JWT kid, so two
-- keys can never collide. expires_at is when the credential can no longer be accepted (exp + clock skew) plus a margin;
-- rows past it are deleted by the application in small batches. Version V69: V68 is used by the rate-limit PR (#56).

CREATE TABLE kitchen_used_credentials (
    key_id     varchar(64) NOT NULL,
    jti        uuid        NOT NULL,
    expires_at timestamptz NOT NULL,

    CONSTRAINT pk_kitchen_used_credentials PRIMARY KEY (key_id, jti),
    CONSTRAINT ck_kitchen_used_credentials_key_id CHECK (key_id ~ '^[A-Za-z0-9._-]{1,64}$')
);

CREATE INDEX idx_kitchen_used_credentials_expires_at ON kitchen_used_credentials (expires_at);
