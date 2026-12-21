const mysql = require("mysql2/promise");
const { extractTriggers } = require("../utils/oracle-metadata");
const { convertTriggerDDL } = require("../tools/converters/trigger-converter");
const logger = require("../utils/logger");

const mysqlConfig = {
	host: "localhost",
	user: "testuser",
	password: "testpass",
	database: "target_db",
	charset: "utf8mb4",
	allowPublicKeyRetrieval: true,
	ssl: false,
	multipleStatements: false,
};

async function createTriggers() {
	const triggers = await extractTriggers();
	if (!triggers.length) {
		logger.warn("⚠️ TRIGGER в Oracle не найдены — этап пропущен");
		return;
	}

	const conn = await mysql.createConnection(mysqlConfig);
	try {
		for (const t of triggers) {
			logger.info(`🔧 Обработка триггера: ${t.name}`);

			const result = convertTriggerDDL(t.ddl);

			// Проверяем структуру результата
			if (!result || !Array.isArray(result.statements)) {
				logger.error(`❌ ${t.name}: конвертер вернул некорректный результат`);
				logger.error(`   Результат: ${JSON.stringify(result)}`);
				continue;
			}

			const { statements, warnings } = result;
			warnings.forEach((w) => logger.warn(`⚠️  ${t.name}: ${w}`));

			for (let i = 0; i < statements.length; i++) {
				const stmt = statements[i];

				// Проверяем, что stmt — строка
				if (typeof stmt !== "string") {
					logger.error(`❌ ${t.name}[${i}]: statement не является строкой (тип: ${typeof stmt})`);
					logger.error(`   Значение: ${JSON.stringify(stmt)}`);
					continue;
				}

				const nameMatch = stmt.match(/CREATE TRIGGER (\S+)/i);
				const trigName = nameMatch ? nameMatch[1] : `trigger_${t.name}_${i}`;

				try {
					await conn.query(`DROP TRIGGER IF EXISTS ${trigName}`);
					await conn.query(stmt);
					logger.success(`✅ TRIGGER ${trigName}`);
				} catch (err) {
					logger.error(`❌ ${trigName}: ${err.message}`);
					// Не роняем миграцию из-за одного триггера
				}
			}
		}
	} finally {
		await conn.end();
	}
}

module.exports = { createTriggers };
