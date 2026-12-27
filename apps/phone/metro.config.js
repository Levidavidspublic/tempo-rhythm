const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);

// The shared web parts must render with Expo's copy of React.
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === "web" && /^(react|react-dom)(\/|$)/.test(name)) {
    return context.resolveRequest({ ...context, originModulePath: __filename }, name, platform);
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;
