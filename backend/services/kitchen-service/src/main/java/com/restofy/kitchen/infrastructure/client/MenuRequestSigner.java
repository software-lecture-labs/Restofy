package com.restofy.kitchen.infrastructure.client;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtBuilder;
import io.jsonwebtoken.Jwts;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.PrivateKey;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Kitchen's service identity towards Menu (ADR-MENU-010, {@code docs/menu-service/kitchen-http-contract.md}): every
 * request carries its own RS256 JWT, signed with Kitchen's key and bound to the restaurant, method, exact target (path
 * plus the query string as sent) and the SHA-256 of the exact body bytes, valid for 30 seconds. {@code on_behalf_of}
 * names the staff member a command is for; Menu records it as the author only, it grants nothing. A token is never logged
 * or stored and a fresh one is made for every attempt.
 */
public final class MenuRequestSigner {

	static final String SCHEME = "Service ";
	static final String ISSUER = "restofy-kitchen";
	static final String SUBJECT = "kitchen-service";
	static final String AUDIENCE = "restofy-menu";
	static final long LIFETIME_SECONDS = 30;

	private final String keyId;
	private final PrivateKey key;
	private final Clock clock;

	public MenuRequestSigner(String keyId, PrivateKey key, Clock clock) {
		this.keyId = keyId;
		this.key = key;
		this.clock = clock;
	}

	/**
	 * The {@code Authorization} header value for one request.
	 *
	 * @param onBehalfOf the staff member, or {@code null} for a request made for nobody in particular (a read)
	 */
	public String authorization(UUID restaurantId, String method, String target, byte[] body, String scope, UUID onBehalfOf) {
		Instant issued = clock.instant().truncatedTo(ChronoUnit.SECONDS);
		JwtBuilder token = Jwts.builder().header().keyId(keyId).and()
				.issuer(ISSUER).subject(SUBJECT).audience().single(AUDIENCE)
				.id(UUID.randomUUID().toString())
				// NumericDate seconds, as RFC 7519 writes them (JJWT reads a number for these claims as seconds).
				.claim(Claims.ISSUED_AT, issued.getEpochSecond()).claim(Claims.NOT_BEFORE, issued.getEpochSecond())
				.claim(Claims.EXPIRATION, issued.getEpochSecond() + LIFETIME_SECONDS)
				.claim("token_type", "service")
				.claim("scope", scope)
				.claim("restaurant_id", restaurantId.toString())
				.claim("method", method)
				.claim("target", target)
				.claim("body_sha256", sha256(body));
		if (onBehalfOf != null) {
			token.claim("on_behalf_of", onBehalfOf.toString());
		}
		return SCHEME + token.signWith(key, Jwts.SIG.RS256).compact();
	}

	static String sha256(byte[] body) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body));
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException("SHA-256 is unavailable", e);
		}
	}
}
