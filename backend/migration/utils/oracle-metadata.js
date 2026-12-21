const oracledb = require("oracledb");
const logger = require("./logger");

const oracleConfig = {
	user: "testuser",
	password: "testpass",
	connectString: "localhost:1521/XEPDB1",
};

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

			const clob = ddlRes.rows[0][0];
			let ddl;

			if (typeof clob === "string") {
				ddl = clob;
			} else if (clob && typeof clob.getContents === "function") {
				ddl = await clob.getContents();
			} else if (clob && typeof clob.read === "function") {
				// oracledb Thin mode возвращает Lob как stream
				ddl = await new Promise((resolve, reject) => {
					let data = "";
					clob.on("data", (chunk) => (data += chunk));
					clob.on("end", () => resolve(data));
					clob.on("error", reject);
				});
			} else {
				ddl = String(clob);
			}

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
				// Oracle возвращает имена в ВЕРХНЕМ регистре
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

module.exports = { extractTriggers, extractSequences };
