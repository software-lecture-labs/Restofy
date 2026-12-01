-- K-2: the availability version a command was decided on (expectedVersion), kept with the command record
-- (Kitchen extra version V134, docs/decisions/migrations.md; V81-V90 are used).
--
-- It is part of the command's idempotency content: every repeat with the same Idempotency-Key must carry the same value,
-- and it is sent to the Menu service unchanged on every attempt, also after a restart or an unknown outcome.
-- NULL means the command was recorded before K-2 and was sent without a version. No value is invented for those rows:
-- the version they were decided on was never recorded. The application requires a value for every new command.

ALTER TABLE product_availability_commands ADD COLUMN expected_version bigint;

ALTER TABLE product_availability_commands
    ADD CONSTRAINT ck_product_availability_commands_expected_version CHECK (expected_version IS NULL OR expected_version >= 0);
