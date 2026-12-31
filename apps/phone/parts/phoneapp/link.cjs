// Autolinking reads package.json before native compilation. Keep the module out
// of the search path entirely for a switch-off prebuild, including its permission.
const fs = require("node:fs");
const path = require("node:path");

module.exports = (cache, enabled) => {
  const active = path.join(cache, "phoneapp");
  const parked = path.join(cache, "..", "phoneapp-parked", "phoneapp");
  const target = enabled ? active : parked;
  const previous = enabled ? parked : active;
  fs.mkdirSync(cache, { recursive: true });
  fs.mkdirSync(path.dirname(parked), { recursive: true });
  for (const entry of [active, parked]) {
    const stat = fs.lstatSync(entry, { throwIfNoEntry: false });
    if (stat && (!stat.isSymbolicLink() || fs.realpathSync(entry) !== __dirname))
      throw Error("Unexpected phone module link in Expo cache.");
  }
  if (fs.existsSync(target)) return;
  if (fs.existsSync(previous)) fs.renameSync(previous, target);
  else if (enabled) fs.symlinkSync(path.relative(cache, __dirname), active, "dir");
};
