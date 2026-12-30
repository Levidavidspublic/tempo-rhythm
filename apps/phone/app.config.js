const serviceAddresses = require("./service-addresses");

module.exports = ({ config }) => {
	const packing =
		process.env.EAS_BUILD_PROFILE ||
		process.env.EAS_BUILD ||
		process.argv.some((arg) =>
			[
				"export",
				"export:embed",
				"bundle",
				"run:android",
				"run:ios",
				"prebuild",
			].includes(arg),
		);
	if (!packing) return config;
	return { ...config, extra: { ...config.extra, ...serviceAddresses() } };
};
