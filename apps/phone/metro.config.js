const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);
// Core is a source-only folder without a workspace manifest.
config.watchFolders.push(require("node:path").resolve(__dirname, "../../packages/core"));

// The shared web parts must render with Expo's copy of React.
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === "web" && /^(react|react-dom)(\/|$)/.test(name)) {
    return context.resolveRequest({ ...context, originModulePath: __filename }, name, platform);
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;
