class Logger {
	info(message) {
		console.log(`[${new Date().toISOString()}] ℹ️  ${message}`);
	}

	success(message) {
		console.log(`[${new Date().toISOString()}] ✅ ${message}`);
	}

	warn(message) {
		console.log(`[${new Date().toISOString()}] ⚠️ ${message}`);
	}

	error(message, error = null) {
		console.error(`[${new Date().toISOString()}] ❌ ${message}`);
		if (error) console.error(error);
	}

	progress(current, total, label = "") {
		const percent = ((current / total) * 100).toFixed(2);
		console.log(`[${new Date().toISOString()}] 📊 ${label}: ${current}/${total} (${percent}%)`);
	}
}

module.exports = new Logger();
