const { createTables } = require("./schema/create-tables");
const { migrateDepartments } = require("./data/migrate-departments");
const { migrateEmployees } = require("./data/migrate-employees");
const logger = require("./utils/logger");

async function runMigration(mode = "full") {
	const startTime = Date.now();

	logger.info(`🚀 Запуск миграции в режиме: ${mode}`);

	try {
		// Режим 1: Только создание схемы
		if (mode === "full" || mode === "schema") {
			logger.info("📋 Этап 1: Создание схемы...");
			await createTables();
		}

		// Режим 2: Только миграция данных
		if (mode === "full" || mode === "data") {
			logger.info("📊 Этап 2: Миграция данных...");

			// Порядок важен из-за Foreign Keys!
			await migrateDepartments(); // Сначала родительская таблица
			await migrateEmployees(); // Потом дочерняя

			// Для "Гидры" добавите сюда:
			// await migrateBilling();
			// await migrateCustomers();
			// ...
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
