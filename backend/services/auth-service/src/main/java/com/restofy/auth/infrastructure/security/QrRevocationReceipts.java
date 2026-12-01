package com.restofy.auth.infrastructure.security;

import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;
import java.util.stream.Collectors;

import com.restofy.auth.application.service.revocation.RevocationTransactions.Operation;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** A transport response alone is never proof that the configured QR authority acknowledged this manifest. */
@Component
public class QrRevocationReceipts {
    private final RSAPublicKey publicKey;
    private final Clock clock;

    public QrRevocationReceipts(Environment environment, Clock clock) {
        this.clock = clock;
        try {
            publicKey = (RSAPublicKey) KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(
                    Base64.getDecoder().decode(environment.getRequiredProperty("auth.q5.qr-public-key"))));
            if (publicKey.getModulus().bitLength() < 2048) throw new IllegalArgumentException();
        } catch (Exception _) {
            throw new IllegalStateException("Missing or invalid AUTH_Q5_QR_PUBLIC_KEY (Base64 X.509 RSA, 2048+ bits)");
        }
    }

    public void verify(String receipt, Operation operation) {
        try {
            if (receipt == null || receipt.length() > 4096) throw new IllegalArgumentException();
            var claims = Jwts.parser().verifyWith(publicKey).sig().clear().add(Jwts.SIG.RS256).and()
                    .clock(JjwtTime.parserClock(clock)).requireIssuer("qr-service")
                    .requireAudience("restofy-auth").requireSubject(operation.id().toString())
                    .require("scope", "staff:revocation:ack").require("token_type", "service")
                    .require("restaurant_id", operation.restaurantId().toString())
                    .require("generation", operation.consumerGeneration().toString())
                    .require("manifest", manifestDigest(operation)).build().parseSignedClaims(receipt).getPayload();
            if (!withinReceiptWindow(claims)) {
                throw new IllegalArgumentException();
            }
            UUID.fromString(claims.getId());
        } catch (RuntimeException _) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "QR acknowledgement is not verifiable");
        }
    }

    /** iat, nbf, exp and jti are present; issued in the past, not yet expired, and valid for at most 30 seconds. */
    private boolean withinReceiptWindow(Claims claims) {
        Instant issuedAt = JjwtTime.issuedAt(claims);
        Instant expiresAt = JjwtTime.expiration(claims);
        if (issuedAt == null || JjwtTime.notBefore(claims) == null || expiresAt == null || claims.getId() == null) {
            return false;
        }
        return !issuedAt.isAfter(clock.instant()) && clock.instant().isBefore(expiresAt)
                && expiresAt.isAfter(issuedAt) && !expiresAt.isAfter(issuedAt.plusSeconds(30));
    }

    public static String manifestDigest(Operation operation) {
        String targets = operation.targets().stream().sorted(java.util.Comparator.comparing(target -> target.sessionId().toString()))
                .map(target -> target.sessionId() + ":" + target.denyUntil()).collect(Collectors.joining("\n"));
        String text = operation.id() + "\n" + operation.restaurantId() + "\n" + operation.userId() + "\n"
                + operation.revision() + "\n" + operation.consumerGeneration() + "\n" + targets;
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException failure) {
            throw new IllegalStateException("SHA-256 unavailable", failure);
        }
    }

    public void verifyBaseline(String receipt, com.restofy.auth.application.service.revocation.RevocationBootstrapTransactions.Baseline baseline) {
        try {
            if (receipt == null || receipt.length() > 4096) throw new IllegalArgumentException();
            var claims = Jwts.parser().verifyWith(publicKey).sig().clear().add(Jwts.SIG.RS256).and()
                    .clock(JjwtTime.parserClock(clock)).requireIssuer("qr-service").requireAudience("restofy-auth")
                    .requireSubject(baseline.operationId().toString()).require("token_type", "service")
                    .require("scope", "staff:bootstrap:ack").require("nonce", baseline.nonce().toString())
                    .require("restaurant_id", baseline.restaurantId().toString()).require("generation", baseline.generation().toString())
                    .require("manifest", com.restofy.auth.application.service.revocation.RevocationBootstrapTransactions.digest(baseline))
                    .build().parseSignedClaims(receipt).getPayload();
            if (!withinReceiptWindow(claims)) throw new IllegalArgumentException();
            UUID.fromString(claims.getId());
        } catch (RuntimeException _) { throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "QR baseline acknowledgement is not verifiable"); }
    }
}
