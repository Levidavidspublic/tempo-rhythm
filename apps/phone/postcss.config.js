const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const tailwind = require(require.resolve("@tailwindcss/postcss", { paths: [resolve(__dirname, "../web")] }));

// Metro cannot export relative font URLs from CSS. Keep the existing local faces offline.
const fonts = {
  postcssPlugin: "tempo-local-fonts",
  OnceExit(root) {
    root.walkDecls("src", (decl) => {
      decl.value = decl.value.replace(/url\(["']?(\.\.\/web\/fonts\/[\w/-]+\.(woff2?))["']?\)/g,
        (_, path, type) => "url(data:font/" + type + ";base64," + readFileSync(resolve(__dirname, path), "base64") + ")");
    });
  },
};
module.exports = { plugins: [tailwind(), fonts] };
