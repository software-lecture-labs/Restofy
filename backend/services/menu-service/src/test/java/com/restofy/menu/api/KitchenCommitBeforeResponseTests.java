package com.restofy.menu.api;

import com.restofy.menu.application.service.KitchenAvailabilityCommandService;
import org.aopalliance.intercept.MethodInterceptor;
import org.junit.jupiter.api.Test;
import org.springframework.aop.Advisor;
import org.springframework.aop.support.DefaultPointcutAdvisor;
import org.springframework.aop.support.annotation.AnnotationMatchingPointcut;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Role;
import org.springframework.core.Ordered;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static com.restofy.menu.support.TestKitchenCredentials.commandBody;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * "200" means "durably recorded": an advice placed OUTSIDE the service's transaction (the position of the controller) sees
 * that no transaction is active any more and that ANOTHER connection already sees the command and the new state, at the
 * last moment before the response is built.
 */
@Import(KitchenCommitBeforeResponseTests.Outside.class)
class KitchenCommitBeforeResponseTests extends AbstractKitchenEndpointTest {

    static final AtomicReference<String> SEEN = new AtomicReference<>();
    static final AtomicReference<Boolean> ACTIVE = new AtomicReference<>();

    @TestConfiguration(proxyBeanMethods = false)
    static class Outside {
        @Bean
        @Role(BeanDefinition.ROLE_INFRASTRUCTURE)
        Advisor afterCommitProbe(org.springframework.jdbc.core.JdbcTemplate jdbc) {
            MethodInterceptor probe = invocation -> {
                Object result = invocation.proceed();
                ACTIVE.set(TransactionSynchronizationManager.isActualTransactionActive());
                // The JdbcTemplate uses its own pooled connection: it only ever sees committed rows.
                SEEN.set(jdbc.queryForObject("SELECT (SELECT count(*) FROM product_availability_commands) || '/' || "
                        + "(SELECT string_agg(status || '/' || version, ',') FROM product_availability)", String.class));
                return result;
            };
            var advisor = new DefaultPointcutAdvisor(new AnnotationMatchingPointcut(Service.class, true), probe);
            advisor.setOrder(Ordered.HIGHEST_PRECEDENCE);
            return advisor;
        }
    }

    @Autowired KitchenAvailabilityCommandService service;

    @Test
    void theCommandIsCommittedAndVisibleToAnotherConnectionBeforeTheControllerReceivesTheResult() throws Exception {
        assertTrue(org.springframework.aop.support.AopUtils.isAopProxy(service));
        UUID id = UUID.randomUUID();
        command(commandBody(id, product, "OUT_OF_STOCK", "SOLD_OUT", null)).andExpect(status().isOk());

        assertEquals(Boolean.FALSE, ACTIVE.get());
        assertEquals("1/OUT_OF_STOCK/1", SEEN.get());
    }
}
