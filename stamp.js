// Stamps index.html with a hash of every asset, so a deploy cannot pair a fresh
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const here = __dirname;
const PAGE = path.join(here, "index.html");
const ICONS = path.join(here, "icons");

const ASSETS = [
  "style.css",
  "catalog.js",
  "migrate.js",
  "search.js",
  "store.js",
  "ui.js",
  "tab-calculator.js",
  "tab-augments.js",
  "app.js"
];

// Sprites are named by the CSS, not by index.html, so their names are hashed too:
// a renamed or re-sliced icon then reaches a reader who has the old one cached.
function iconNames() {
  if (!fs.existsSync(ICONS)) return [];
  return fs
    .readdirSync(ICONS)
    .filter((name) => name.endsWith(".png"))
    .map((name) => path.join("icons", name))
    .sort();
}

function digest() {
  const hash = crypto.createHash("sha256");
  for (const name of ASSETS) {
    hash.update(name);
    hash.update(fs.readFileSync(path.join(here, name)));
  }
  for (const name of iconNames()) {
    hash.update(name);
    hash.update(fs.readFileSync(path.join(here, name)));
  }
  return hash.digest("hex").slice(0, 10);
}

function restamp(text, attribute, ext, stamp) {
  const pattern = new RegExp('(' + attribute + '=")([^"?]+\\.' + ext + ')(?:\\?[^"]*)?(")', "g");
  return text.replace(pattern, (whole, open, file, close) => open + file + "?v=" + stamp + close);
}

function apply() {
  const stamp = digest();
  const before = fs.readFileSync(PAGE, "utf8");
  const after = restamp(restamp(before, "href", "css", stamp), "src", "js", stamp);
  if (after !== before) fs.writeFileSync(PAGE, after);
  return { stamp, changed: after !== before };
}

module.exports = { apply, digest, ASSETS };

if (require.main === module) {
  const { stamp, changed } = apply();
  console.log("v=" + stamp + (changed ? " (index.html updated)" : " (already current)"));
}
