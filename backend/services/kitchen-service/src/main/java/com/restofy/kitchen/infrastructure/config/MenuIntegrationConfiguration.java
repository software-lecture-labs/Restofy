package com.restofy.kitchen.infrastructure.config;

import com.restofy.kitchen.application.contract.ClosedProductsQuery;
import com.restofy.kitchen.application.contract.MenuAvailabilityCommand;
import com.restofy.kitchen.application.port.MenuAvailabilityPort;
import com.restofy.kitchen.application.port.MenuClosedProductsPort;
import com.restofy.kitchen.application.port.MenuCatalogPort;
import com.restofy.kitchen.application.port.MenuProductAvailabilityPort;
import com.restofy.kitchen.infrastructure.client.HttpMenuClient;
import com.restofy.kitchen.infrastructure.client.MenuRequestSigner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

import java.net.URI;
import java.time.Clock;
import java.util.Optional;

/**
 * The Menu boundary. With Kitchen's Menu signing key configured ({@link KitchenMenuProperties}) all three ports use the real
 * HTTP adapter ({@link HttpMenuClient}); without it every call is reported as "Menu not integrated" (nothing is sent),
 * never as a success. Either way {@code INTERNAL_HTTP_ALLOWED} is checked at start-up (ADR-ORTAK-001), so an invalid or
 * production-enabled setting is noticed. A test may replace either port with its own bean.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(KitchenMenuProperties.class)
public class MenuIntegrationConfiguration {

	public static final String NOT_INTEGRATED = "MENU_NOT_INTEGRATED";

	/** The adapter when one is configured. Building it validates every setting, so a bad value stops the start-up. */
	public static final class MenuConnection {

		private final HttpMenuClient client;

		MenuConnection(HttpMenuClient client) {
			this.client = client;
		}

		public Optional<HttpMenuClient> client() {
			return Optional.ofNullable(client);
		}
	}

	@Bean
	MenuConnection menuConnection(KitchenMenuProperties menu, Environment environment, Clock clock) {
		InternalHttpPolicy.allowed(environment);
		if (!menu.enabled()) {
			return new MenuConnection(null);
		}
		menu.validate();
		URI origin = InternalHttpPolicy.serviceOrigin(environment, menu.serviceUrl(), "Menu service");
		var signer = new MenuRequestSigner(menu.callerKeyId(), menu.privateKey(), clock);
		return new MenuConnection(new HttpMenuClient(origin, signer, menu.connectTimeout(), menu.readTimeout()));
	}

	@Bean
	@ConditionalOnMissingBean(MenuAvailabilityPort.class)
	MenuAvailabilityPort menuAvailabilityPort(MenuConnection connection) {
		return connection.client().<MenuAvailabilityPort>map(client -> client::change)
				.orElseGet(() -> (MenuAvailabilityCommand command) -> MenuAvailabilityPort.Result.unavailable(NOT_INTEGRATED));
	}

	@Bean
	@ConditionalOnMissingBean(MenuProductAvailabilityPort.class)
	MenuProductAvailabilityPort menuProductAvailabilityPort(MenuConnection connection) {
		return connection.client().<MenuProductAvailabilityPort>map(client -> client::read)
				.orElseGet(() -> (restaurantId, productId) -> MenuProductAvailabilityPort.Result.unavailable(NOT_INTEGRATED));
	}

	@Bean
	@ConditionalOnMissingBean(MenuClosedProductsPort.class)
	MenuClosedProductsPort menuClosedProductsPort(MenuConnection connection) {
		return connection.client().<MenuClosedProductsPort>map(client -> client::list)
				.orElseGet(() -> (ClosedProductsQuery query) -> MenuClosedProductsPort.Result.unavailable(NOT_INTEGRATED));
	}

	@Bean
	@ConditionalOnMissingBean(MenuCatalogPort.class)
	MenuCatalogPort menuCatalogPort(MenuConnection connection) {
		return connection.client().<MenuCatalogPort>map(client -> client::listCatalog)
				.orElseGet(() -> (restaurantId, name, status, page, size) -> MenuCatalogPort.Result.unavailable(NOT_INTEGRATED));
	}
}
