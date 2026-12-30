// Expo evaluates project metadata without packing a bundle. Validate again
// in Metro so native bundlers and custom launchers cannot bypass this check.
module.exports = function serviceAddresses() {
	const urls = {
		EXPO_PUBLIC_INSFORGE_URL: process.env.EXPO_PUBLIC_INSFORGE_URL,
		EXPO_PUBLIC_TEMPO_URL: process.env.EXPO_PUBLIC_TEMPO_URL,
	};
	for (const [name, value] of Object.entries(urls)) {
		if (!value?.trim())
			throw new Error(
				`Missing ${name}. Set both phone service addresses before packing.`,
			);
	}
	return urls;
};
