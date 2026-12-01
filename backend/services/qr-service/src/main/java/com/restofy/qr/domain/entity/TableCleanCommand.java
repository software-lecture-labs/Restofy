package com.restofy.qr.domain.entity;

import com.restofy.qr.domain.exception.TableCleanException.Code;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import org.springframework.data.domain.Persistable;

/** Immutable QR-local outcome of one Waiter table-cleaning command; the command ID is the idempotency key. */
@Entity
@Table(name = "table_clean_commands")
public class TableCleanCommand implements Persistable<UUID> {
    public enum Status { APPLIED, REJECTED }

    @Id @Column(name = "command_id") private UUID commandId;
    @Column(name = "restaurant_id", nullable = false, updatable = false) private UUID restaurantId;
    @Column(name = "table_id", nullable = false, updatable = false) private UUID tableId;
    @Column(name = "request_digest", nullable = false, updatable = false, length = 64) private String requestDigest;
    @Column(name = "requested_by_user_id", nullable = false, updatable = false) private UUID requestedByUserId;
    @Column(name = "requested_at", nullable = false, updatable = false) private Instant requestedAt;
    @Enumerated(EnumType.STRING) @Column(nullable = false, updatable = false, length = 10) private Status status;
    @Enumerated(EnumType.STRING) @Column(name = "rejection_code", updatable = false, length = 30) private Code rejectionCode;

    /** Table version right after the cleaning was applied; null for a rejection. */
    @Column(name = "applied_table_version", updatable = false) private Long appliedTableVersion;
    @Transient private boolean newCommand = true;

    protected TableCleanCommand() { }

    private TableCleanCommand(UUID commandId, UUID restaurantId, UUID tableId, String requestDigest,
                              UUID requestedByUserId, Instant requestedAt) {
        this.commandId = commandId;
        this.restaurantId = restaurantId;
        this.tableId = tableId;
        this.requestDigest = requestDigest;
        this.requestedByUserId = requestedByUserId;
        this.requestedAt = requestedAt;
    }

    /** The cleaning was applied; {@code appliedTableVersion} is the table version right after it. */
    public static TableCleanCommand applied(UUID commandId, UUID restaurantId, UUID tableId, String requestDigest,
                                            UUID requestedByUserId, Instant requestedAt, long appliedTableVersion) {
        var command = new TableCleanCommand(commandId, restaurantId, tableId, requestDigest, requestedByUserId, requestedAt);
        command.appliedTableVersion = appliedTableVersion;
        command.status = Status.APPLIED;
        return command;
    }

    /** The cleaning was rejected for {@code rejectionCode}; no table change was made. */
    public static TableCleanCommand rejected(UUID commandId, UUID restaurantId, UUID tableId, String requestDigest,
                                             UUID requestedByUserId, Instant requestedAt, Code rejectionCode) {
        var command = new TableCleanCommand(commandId, restaurantId, tableId, requestDigest, requestedByUserId, requestedAt);
        command.rejectionCode = rejectionCode;
        command.status = Status.REJECTED;
        return command;
    }

    @Override public UUID getId() { return commandId; }
    @Override public boolean isNew() { return newCommand; }

    @PostPersist
    @PostLoad
    private void markStored() { newCommand = false; }

    public UUID getRestaurantId() { return restaurantId; }
    public UUID getTableId() { return tableId; }
    public String getRequestDigest() { return requestDigest; }
    public Status getStatus() { return status; }
    public Code getRejectionCode() { return rejectionCode; }
    public Long getAppliedTableVersion() { return appliedTableVersion; }
}
