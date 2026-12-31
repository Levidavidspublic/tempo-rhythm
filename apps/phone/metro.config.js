const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);
const modules = require("node:path").resolve(__dirname, "../../node_modules");
if (require("node:fs").lstatSync(modules).isSymbolicLink()) config.watchFolders.push(require("node:fs").realpathSync(modules));
// Core is a source-only folder without a workspace manifest.
config.watchFolders.push(require("node:path").resolve(__dirname, "../../packages/core"));

// The shared web parts must render with Expo's copy of React.
config.resolver.resolveRequest = (context, name, platform) => {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_PHONEAPP === "1" && name === "./App" &&
      context.originModulePath === require("node:path").join(__dirname, "index.ts")) {
    return context.resolveRequest(context, "./parts/phoneapp/App", platform);
  }
  // The SDK imports Node crypto only inside a process.versions.node guard.
  // Native OTP does not use this Node-only OAuth fallback.
  if (platform !== "web" && name === "crypto" && context.originModulePath.includes("@insforge/sdk/dist/")) {
    return { type: "empty" };
  }
  if ((platform === "web" || process.env.NEXT_PUBLIC_TEMPO_PART_PHONEAPP === "1") && /^(react|react-dom)(\/|$)/.test(name)) {
    return context.resolveRequest({ ...context, originModulePath: __filename }, name, platform);
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;
