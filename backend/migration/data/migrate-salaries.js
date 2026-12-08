const { streamOracleData } = require("../utils/stream-reader");
const { batchUpsert } = require("../utils/batch-writer");
const logger = require("../utils/logger");

async function migrateSalaries() {
	logger.info("🚀 Начинаем миграцию таблицы salaries...");

	const query = `
		SELECT id, employee_id, base_salary, currency, effective_date 
		FROM salaries
	`;
	const columns = ["id", "employee_id", "base_salary", "currency", "effective_date"];

	let totalRows = 0;
	let batchNumber = 0;

	try {
		for await (const batch of streamOracleData(query, 1000)) {
			batchNumber++;
			totalRows += batch.length;

			await batchUpsert("salaries", columns, batch, ["id"]);
		}

		logger.success(`🎉 Миграция salaries завершена! Всего: ${totalRows} записей в ${batchNumber} батчах`);
	} catch (error) {
		logger.error("Ошибка миграции salaries:", error);
		throw error;
	}
}

module.exports = { migrateSalaries };
