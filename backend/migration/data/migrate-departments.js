const { streamOracleData } = require("../utils/stream-reader");
const { batchUpsert } = require("../utils/batch-writer");
const logger = require("../utils/logger");

async function migrateDepartments() {
	logger.info("🚀 Начинаем миграцию таблицы departments...");

	const query = "SELECT id, name, location FROM departments";
	const columns = ["id", "name", "location"];

	let totalRows = 0;
	let batchNumber = 0;

	try {
		for await (const batch of streamOracleData(query, 1000)) {
			batchNumber++;
			totalRows += batch.length;

			await batchUpsert("departments", columns, batch, ["id"]);
		}

		logger.success(`🎉 Миграция departments завершена! Всего: ${totalRows} записей в ${batchNumber} батчах`);
	} catch (error) {
		logger.error("Ошибка миграции departments:", error);
		throw error;
	}
}

module.exports = { migrateDepartments };
