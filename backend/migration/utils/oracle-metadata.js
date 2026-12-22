const oracledb = require("oracledb");
const logger = require("./logger");

const oracleConfig = {
	user: "testuser",
	password: "testpass",
	connectString: "localhost:1521/XEPDB1",
};

/**
 * Универсальное чтение CLOB из oracledb (Thin mode)
 * Поддерживает: строку, getContents(), stream, любой другой тип
 */
async function readClob(clob) {
	if (typeof clob === "string") return clob;
	if (clob && typeof clob.getContents === "function") return await clob.getContents();
	if (clob && typeof clob.read === "function") {
		// oracledb Thin mode возвращает Lob как stream
		return new Promise((resolve, reject) => {
			let data = "";
			clob.on("data", (chunk) => (data += chunk));
			clob.on("end", () => resolve(data));
			clob.on("error", reject);
		});
	}
	return String(clob);
}

async function extractTriggers() {
	let connection;
	try {
		connection = await oracledb.getConnection(oracleConfig);

		const meta = await connection.execute(
			`SELECT TRIGGER_NAME, TABLE_NAME, TRIGGERING_EVENT, TRIGGER_TYPE
			 FROM USER_TRIGGERS
			 ORDER BY TRIGGER_NAME`,
			[],
			{ outFormat: oracledb.OUT_FORMAT_OBJECT },
		);

		const out = [];
		for (const r of meta.rows || []) {
			const ddlRes = await connection.execute(`SELECT DBMS_METADATA.GET_DDL('TRIGGER', :n, :schema) AS DDL FROM dual`, { n: r.TRIGGER_NAME, schema: "TESTUSER" });
			const ddl = await readClob(ddlRes.rows[0][0]);

			out.push({
				name: r.TRIGGER_NAME.toLowerCase(),
				table: (r.TABLE_NAME || "").toLowerCase(),
				event: r.TRIGGERING_EVENT,
				type: r.TRIGGER_TYPE,
				ddl,
			});
		}

		logger.info(`🔔 Найдено TRIGGER в Oracle: ${out.length}`);
		return out;
	} catch (err) {
		logger.error("Ошибка извлечения триггеров:", err.message);
		return [];
	} finally {
		if (connection) await connection.close();
	}
}

async function extractSequences() {
	let connection;
	try {
		connection = await oracledb.getConnection(oracleConfig);

		const result = await connection.execute(
			`SELECT SEQUENCE_NAME, INCREMENT_BY, MIN_VALUE, MAX_VALUE,
			        CYCLE_FLAG, CACHE_SIZE
			 FROM USER_SEQUENCES
			 ORDER BY SEQUENCE_NAME`,
			[],
			{ outFormat: oracledb.OUT_FORMAT_OBJECT },
		);

		const seqs = (result.rows || [])
			.filter((r) => {
				const upper = r.SEQUENCE_NAME.toUpperCase();
				return !upper.startsWith("ISEQ$$_");
			})
			.map((r) => ({
				name: r.SEQUENCE_NAME.toLowerCase(),
				increment: Number(r.INCREMENT_BY),
				min: Number(r.MIN_VALUE),
				max: Number(r.MAX_VALUE),
				cycle: r.CYCLE_FLAG === "Y",
				cache: Number(r.CACHE_SIZE),
			}));

		logger.info(`🔢 Найдено SEQUENCE в Oracle: ${seqs.length}`);
		return seqs;
	} catch (err) {
		logger.error("Ошибка извлечения секвенций:", err.message);
		return [];
	} finally {
		if (connection) await connection.close();
	}
}

async function extractViews() {
	let connection;
	try {
		connection = await oracledb.getConnection(oracleConfig);

		const meta = await connection.execute(`SELECT VIEW_NAME FROM USER_VIEWS ORDER BY VIEW_NAME`, [], { outFormat: oracledb.OUT_FORMAT_OBJECT });

		const out = [];
		for (const r of meta.rows || []) {
			const ddlRes = await connection.execute(`SELECT DBMS_METADATA.GET_DDL('VIEW', :n, :schema) AS DDL FROM dual`, { n: r.VIEW_NAME, schema: "TESTUSER" });
			const ddl = await readClob(ddlRes.rows[0][0]);

			out.push({
				name: r.VIEW_NAME.toLowerCase(),
				ddl,
			});
		}

		logger.info(`👁️ Найдено VIEW в Oracle: ${out.length}`);
		return out;
	} catch (err) {
		logger.error("Ошибка извлечения представлений:", err.message);
		return [];
	} finally {
		if (connection) await connection.close();
	}
}

module.exports = { extractTriggers, extractSequences, extractViews };
