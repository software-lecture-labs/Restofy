package com.restofy.kitchen.infrastructure.persistence;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.output.MigrateResult;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Real PostgreSQL: a Kitchen database that stopped at V90 (before K-2) is upgraded with V134. Its availability commands
 * stay exactly as they were and get no invented expectedVersion (NULL: sent without one); the new column only accepts a
 * non-negative version. The upgrade runs in its own temporary schema, so the application's schema is not touched.
 */
@SpringBootTest
class ProductAvailabilityCommandUpgradeTests {

	private final String schema = "k2_upgrade_" + UUID.randomUUID().toString().replace("-", "");

	@Autowired
	private DataSource dataSource;
	@Autowired
	private JdbcTemplate jdbc;

	private Flyway flyway(String target) {
		return Flyway.configure().dataSource(dataSource).schemas(schema).createSchemas(true)
				.locations("classpath:db/migration").target(target).load();
	}

	@AfterEach
	void dropSchema() {
		jdbc.execute("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
	}

	private void insertOld(UUID command, String outcome, String confirmedAt) {
		jdbc.update("INSERT INTO " + schema + ".product_availability_commands (id, restaurant_id, command_id, product_id, "
				+ "target_status, reason_code, requested_by_user_id, requested_at, outcome, outcome_code, attempt_count, confirmed_at) "
				+ "VALUES (?, ?, ?, ?, 'OUT_OF_STOCK', 'STOCK', ?, now(), ?, NULL, 1, CAST(? AS timestamptz))",
				UUID.randomUUID(), UUID.randomUUID(), command, UUID.randomUUID(), UUID.randomUUID(), outcome, confirmedAt);
	}

	private void insertNew(long expectedVersion) {
		jdbc.update("INSERT INTO " + schema + ".product_availability_commands (id, restaurant_id, command_id, product_id, "
				+ "target_status, reason_code, requested_by_user_id, requested_at, outcome, attempt_count, expected_version) "
				+ "VALUES (?, ?, ?, ?, 'AVAILABLE', NULL, ?, now(), 'UNCONFIRMED', 0, ?)",
				UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), expectedVersion);
	}

	private List<Map<String, Object>> oldColumns() {
		return jdbc.queryForList("SELECT id, restaurant_id, command_id, product_id, target_status, reason_code, requested_by_user_id, "
				+ "requested_at, outcome, outcome_code, attempt_count, confirmed_at, version FROM " + schema
				+ ".product_availability_commands ORDER BY command_id");
	}

	@Test
	void aDatabaseAtV90KeepsItsCommandsAndGetsNoInventedVersion() {
		flyway("90").migrate();
		assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM information_schema.columns WHERE table_schema = ? "
				+ "AND table_name = 'product_availability_commands' AND column_name = 'expected_version'", Integer.class, schema));
		insertOld(UUID.randomUUID(), "CONFIRMED", "2026-11-30T10:00:00Z");
		insertOld(UUID.randomUUID(), "UNCONFIRMED", null);
		List<Map<String, Object>> before = oldColumns();

		MigrateResult upgrade = flyway("latest").migrate();

		assertEquals(2, upgrade.migrationsExecuted);
		assertEquals("135", upgrade.targetSchemaVersion);
		assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema = ? "
				+ "AND table_name = 'kitchen_rate_limits'", Integer.class, schema));
		assertEquals(before, oldColumns(), "every old command is exactly as it was");
		for (Object version : jdbc.queryForList("SELECT expected_version FROM " + schema + ".product_availability_commands", Object.class)) {
			assertNull(version, "an old command was sent without a version; none is invented");
		}
		assertDoesNotThrow(() -> insertNew(0));
		assertDoesNotThrow(() -> insertNew(42));
		assertThrows(DataIntegrityViolationException.class, () -> insertNew(-1));
	}
}
