module.exports = {
	projects: [
		// ============================================
		// 1. Unit-тесты конвертера (БЕЗ БД)
		// ============================================
		{
			displayName: "unit",
			testMatch: ["<rootDir>/test/unit/**/*.test.js"],
			testPathIgnorePatterns: ["/node_modules/"],
		},

		// ============================================
		// 2. Интеграционные тесты (С БД)
		// ============================================
		{
			displayName: "integration",
			globalSetup: "./test/global-setup.js",
			testMatch: ["<rootDir>/test/migration-employees.test.js", "<rootDir>/test/migration-salaries.test.js", "<rootDir>/test/api.test.js"],
			testPathIgnorePatterns: ["/node_modules/"],
		},
	],
};
