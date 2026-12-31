const { withAndroidManifest } = require("expo/config-plugins");

function withShareIntent(config) {
  return withAndroidManifest(config, (mod) => {
    const activity = mod.modResults.manifest.application?.[0]?.activity?.[0];
    if (!activity) return mod;
    activity["intent-filter"] = activity["intent-filter"] ?? [];
    const already = activity["intent-filter"].some((filter) =>
      filter.action?.some((action) => action.$?.["android:name"] === "android.intent.action.SEND"),
    );
    if (already) return mod;
    for (const mime of ["text/plain", "image/*", "*/*"]) {
      activity["intent-filter"].push({
        action: [{ $: { "android:name": "android.intent.action.SEND" } }],
        category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
        data: [{ $: { "android:mimeType": mime } }],
      });
    }
    return mod;
  });
}

module.exports = withShareIntent;
