module.exports = {
	MYSQL_CONFIG: {
		host: process.env.MYSQL_HOST || "localhost",
		user: process.env.MYSQL_USER || "testuser",
		password: process.env.MYSQL_PASS || "testpass",
		database: process.env.MYSQL_DB || "target_db",
		allowPublicKeyRetrieval: true,
		insecureAuth: true,
	},
	ORACLE_CONFIG: {
		user: process.env.ORACLE_USER || "testuser",
		password: process.env.ORACLE_PASS || "testpass",
		connectString: process.env.ORACLE_CONN_STR || "localhost/XEPDB1",
	},
};
