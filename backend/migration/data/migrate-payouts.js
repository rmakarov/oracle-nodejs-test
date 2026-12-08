const { streamOracleData } = require("../utils/stream-reader");
const { batchUpsert } = require("../utils/batch-writer");
const logger = require("../utils/logger");

async function migratePayouts() {
	logger.info("🚀 Начинаем миграцию таблицы payouts...");

	const query = `
		SELECT id, employee_id, amount, payout_date, status 
		FROM payouts
	`;
	const columns = ["id", "employee_id", "amount", "payout_date", "status"];

	let totalRows = 0;
	let batchNumber = 0;

	try {
		for await (const batch of streamOracleData(query, 1000)) {
			batchNumber++;
			totalRows += batch.length;

			await batchUpsert("payouts", columns, batch, ["id"]);
		}

		logger.success(`🎉 Миграция payouts завершена! Всего: ${totalRows} записей в ${batchNumber} батчах`);
	} catch (error) {
		logger.error("Ошибка миграции payouts:", error);
		throw error;
	}
}

module.exports = { migratePayouts };
