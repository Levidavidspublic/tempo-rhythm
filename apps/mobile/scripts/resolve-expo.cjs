// Babel and Metro resolve these transitive packages from the application
// directory. Bun's isolated linker exposes them only to their direct owners.
// Use the exact installed versions. Never replace an existing dependency.
const { existsSync, symlinkSync, mkdirSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
function expose(name, parent) {
  const target = resolve(__dirname, '../node_modules', name);
  if (existsSync(target)) return;
  const manifest = require.resolve(name + '/package.json', {
    paths: [dirname(require.resolve(parent + '/package.json'))],
  });
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(
    dirname(manifest),
    target,
    process.platform === 'win32' ? 'junction' : 'dir'
  );
}
expose('babel-preset-expo', 'expo');
expose('react-native-css-interop', 'nativewind');
expose('@babel/plugin-transform-react-jsx', 'babel-preset-expo');
expose('@babel/runtime', 'expo');
