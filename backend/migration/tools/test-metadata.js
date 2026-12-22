/**
 * Быстрая проверка метаданных Oracle (USER_TABLES / USER_VIEWS / USER_SEQUENCES / USER_TRIGGERS)
 * Запуск: node migration/tools/test-metadata.js
 */
const oracledb = require("oracledb");
const logger = require("../utils/logger");

const oracleConfig = {
	user: "testuser",
	password: "testpass",
	connectString: "localhost:1521/XEPDB1",
};

async function main() {
	const conn = await oracledb.getConnection(oracleConfig);
	try {
		const queries = {
			USER_TABLES: "SELECT TABLE_NAME FROM USER_TABLES ORDER BY TABLE_NAME",
			USER_VIEWS: "SELECT VIEW_NAME FROM USER_VIEWS ORDER BY VIEW_NAME",
			USER_SEQUENCES: "SELECT SEQUENCE_NAME FROM USER_SEQUENCES ORDER BY SEQUENCE_NAME",
			USER_TRIGGERS: "SELECT TRIGGER_NAME FROM USER_TRIGGERS ORDER BY TRIGGER_NAME",
		};

		for (const [name, sql] of Object.entries(queries)) {
			const res = await conn.execute(sql, [], { outFormat: oracledb.OUT_FORMAT_OBJECT });
			const rows = (res.rows || []).map((r) => Object.values(r)[0]);
			logger.info(`📋 ${name} (${rows.length}): ${rows.join(", ") || "— пусто —"}`);
		}
	} finally {
		await conn.close();
	}
}

main().catch((err) => {
	logger.error("Ошибка проверки метаданных:", err.message);
	process.exit(1);
});
