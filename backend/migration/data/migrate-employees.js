const { streamOracleData } = require("../utils/stream-reader");
const { batchUpsert } = require("../utils/batch-writer");
const logger = require("../utils/logger");

async function migrateEmployees() {
	logger.info("🚀 Начинаем миграцию таблицы employees...");

	const query = "SELECT id, name, role, department_id, hire_date FROM employees";
	const columns = ["id", "name", "role", "department_id", "hire_date"];

	let totalRows = 0;
	let batchNumber = 0;

	try {
		for await (const batch of streamOracleData(query, 1000)) {
			batchNumber++;
			totalRows += batch.length;

			await batchUpsert("employees", columns, batch, ["id"]);
		}

		logger.success(`🎉 Миграция employees завершена! Всего: ${totalRows} записей в ${batchNumber} батчах`);
	} catch (error) {
		logger.error("Ошибка миграции employees:", error);
		throw error;
	}
}

module.exports = { migrateEmployees };
