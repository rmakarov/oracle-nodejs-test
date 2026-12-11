module.exports = {
	globalSetup: "./test/global-setup.js",
	testMatch: ["<rootDir>/test/migration-employees.test.js", "<rootDir>/test/migration-salaries.test.js", "<rootDir>/test/api.test.js"],
	testPathIgnorePatterns: ["/node_modules/"],
};
