// Both distribution profiles use the tempo-flow project's preview environment.
module.exports = ({ config }) => {
  const profile = process.env.EAS_BUILD_PROFILE;
  if (profile !== "preview" && profile !== "production") return config;

  // Keep both addresses in the app even when a screen only imports one of them.
  const urls = {
    EXPO_PUBLIC_INSFORGE_URL: process.env.EXPO_PUBLIC_INSFORGE_URL,
    EXPO_PUBLIC_TEMPO_URL: process.env.EXPO_PUBLIC_TEMPO_URL,
  };
  for (const [name, value] of Object.entries(urls)) {
    if (!value?.trim()) throw new Error(`Missing ${name} in the EAS preview environment`);
  }
  return { ...config, extra: { ...config.extra, ...urls } };
};
