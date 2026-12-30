require("./service-addresses")();
const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);
// Core is a source-only folder without a workspace manifest.
config.watchFolders.push(require("node:path").resolve(__dirname, "../../packages/core"));

// The shared web parts must render with Expo's copy of React.
config.resolver.resolveRequest = (context, name, platform) => {
  // The SDK imports Node crypto only inside a process.versions.node guard.
  // Native OTP does not use this Node-only OAuth fallback.
  if (platform !== "web" && name === "crypto" && context.originModulePath.includes("@insforge/sdk/dist/")) {
    return { type: "empty" };
  }
  if (platform === "web" && /^(react|react-dom)(\/|$)/.test(name)) {
    return context.resolveRequest({ ...context, originModulePath: __filename }, name, platform);
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;
