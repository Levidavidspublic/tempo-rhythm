// Packed builds stop when the Tempo address is missing. Development start may omit it.
module.exports = function serviceAddresses() {
  const value = process.env.EXPO_PUBLIC_TEMPO_URL;
  if (!value?.trim()) {
    throw new Error(
      "Missing EXPO_PUBLIC_TEMPO_URL. Set the Tempo address before packing.",
    );
  }
  return { EXPO_PUBLIC_TEMPO_URL: value.trim() };
};
