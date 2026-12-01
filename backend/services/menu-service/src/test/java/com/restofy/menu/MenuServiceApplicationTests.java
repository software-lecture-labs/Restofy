package com.restofy.menu;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ConfigurableApplicationContext;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(useMainMethod = SpringBootTest.UseMainMethod.ALWAYS)
class MenuServiceApplicationTests {

	@Autowired
	ConfigurableApplicationContext context;

	@Test
	void contextLoadsThroughMain() {
		assertTrue(context.isActive(), "the application started through main() and is running");
		assertNotNull(context.getBean(MenuServiceApplication.class));
	}

}
