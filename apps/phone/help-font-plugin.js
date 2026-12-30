// Use the font plugin that ships with this Expo SDK.
const plugin = require(
	require.resolve("expo-font/app.plugin.js", {
		paths: [require.resolve("expo")],
	}),
);
module.exports = plugin.default ?? plugin;
