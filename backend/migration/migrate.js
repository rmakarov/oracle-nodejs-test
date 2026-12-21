const { createTables, checkSchemaExists } = require("./schema/create-tables");
const { createSequences } = require("./schema/create-sequences");
const { createTriggers } = require("./schema/create-triggers");
const { migrateDepartments } = require("./data/migrate-departments");
const { migrateEmployees } = require("./data/migrate-employees");
const { migrateSalaries } = require("./data/migrate-salaries");
const { migratePayouts } = require("./data/migrate-payouts");
const { resetAutoIncrement } = require("./utils/reset-auto-increment");
const logger = require("./utils/logger");

async function runMigration(mode = "full") {
	const startTime = Date.now();

	logger.info(`🚀 Запуск миграции в режиме: ${mode}`);

	try {
		// === ПРЕДПОЛЕТНАЯ ПРОВЕРКА ===
		if (mode === "data" || mode === "full") {
			const schemaExists = await checkSchemaExists();
			if (!schemaExists) {
				logger.warn("⚠️ Схема не найдена! Автоматически переключаемся в режим 'full' для создания таблиц...");
				mode = "full";
			}
		}
		// Режим 1: Только создание схемы
		if (mode === "full" || mode === "schema") {
			logger.info("📋 Этап 1: Создание схемы...");
			await createTables();
			logger.info("🔢 Этап 1.5: Эмуляция SEQUENCE...");
			await createSequences();

			logger.info("🔔 Этап 1.6: Перенос TRIGGER...");
			await createTriggers();
		}

		// Режим 2: Только миграция данных
		if (mode === "full" || mode === "data") {
			logger.info("📊 Этап 2: Миграция данных...");

			// Порядок важен из-за Foreign Keys!
			await migrateDepartments(); // 1. Родительская таблица (без FK)
			await migrateEmployees(); // 2. FK → departments
			await migrateSalaries(); // 3. FK → employees
			await migratePayouts(); // 4. FK → employees

			// После миграции данных обновляем счётчики AUTO_INCREMENT
			logger.info("🔄 Обновление счётчиков AUTO_INCREMENT...");
			await resetAutoIncrement();

			logger.success("✅ Миграция данных завершена");
		}

		const duration = ((Date.now() - startTime) / 1000).toFixed(2);
		logger.success(`✅ Миграция завершена за ${duration} сек`);
	} catch (error) {
		logger.error("❌ Миграция прервана с ошибкой:", error);
		process.exit(1);
	}
}

// Запуск: node migrate.js [full|schema|data]
const mode = process.argv[2] || "full";
runMigration(mode);
