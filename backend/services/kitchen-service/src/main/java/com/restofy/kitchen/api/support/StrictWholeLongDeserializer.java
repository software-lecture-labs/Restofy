package com.restofy.kitchen.api.support;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

/**
 * Reads a {@code Long} only from a JSON whole number, like {@link StrictWholeNumberDeserializer} does for an int: 1.5 or
 * the text "1" is rejected (400) instead of being rounded or converted, and a number beyond the long range is rejected
 * too. Used for a version the user saw: a silently changed version would be a different decision.
 */
public final class StrictWholeLongDeserializer extends ValueDeserializer<Long> {

	@Override
	public Long deserialize(JsonParser parser, DeserializationContext context) {
		if (parser.currentToken() != JsonToken.VALUE_NUMBER_INT) {
			return (Long) context.handleUnexpectedToken(Long.class, parser);
		}
		return parser.getLongValue();
	}
}
