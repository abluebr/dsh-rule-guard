/** Pre-publish sanity checks using only Node built-ins. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
function check(condition, message) {
  if (!condition) errors.push(message);
}

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
check(/^[a-z0-9][a-z0-9._-]*$/.test(pkg.name), 'package name must be an unscoped lowercase npm name');
check(pkg.private !== true, 'package.json must not be private');
check(/^\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?$/i.test(pkg.version), 'package version must be semver');
check(pkg.license === 'MIT', 'package license should be MIT');
check(pkg.engines?.dsh, 'engines.dsh is required for the DSH plugin market');
check(pkg.dsh?.bundle?.patch, 'dsh.bundle.patch is required');
check(pkg.dsh?.client?.platform === 'web', 'dsh.client.platform must be web');

for (const [key, value] of Object.entries(pkg.exports ?? {})) {
  if (key.includes('*')) {
    const directory = path.dirname(path.join(root, value));
    check(existsSync(directory) && readdirSync(directory).length > 0, `empty wildcard export for ${key}: ${value}`);
  } else {
    check(typeof value === 'string' && existsSync(path.join(root, value)), `missing export target for ${key}: ${value}`);
  }
}

const patch = readFileSync(path.join(root, pkg.dsh.bundle.patch), 'utf8');
check(patch.includes(`name: '${pkg.name}'`) || patch.includes(`name: "${pkg.name}"`), 'cordis patch must insert this package name');

for (const locale of ['en', 'zh']) {
  const file = path.join(root, 'locale', `${locale}.json`);
  check(existsSync(file), `missing locale ${locale}`);
  if (existsSync(file)) {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    check(typeof data.meta?.title === 'string' && data.meta.title.length > 0, `locale ${locale} has no meta.title`);
    check(typeof data.meta?.description === 'string' && data.meta.description.length > 20, `locale ${locale} has no useful meta.description`);
  }
}

const icon = path.join(root, 'icon.svg');
check(existsSync(icon), 'missing icon.svg');
if (existsSync(icon)) {
  const size = statSync(icon).size;
  check(size > 0 && size <= 256 * 1024, 'icon.svg must be within 1..262144 bytes');
  const svg = readFileSync(icon, 'utf8');
  check(/^<svg[\s>]/.test(svg.trim()) && /<\/svg>\s*$/.test(svg.trim()), 'icon.svg must be self-contained SVG markup');
}

const sourceRoots = [root, path.join(root, 'src'), path.join(root, 'test'), path.join(root, 'scripts')];
const sources = [];
for (const directory of sourceRoots) {
  for (const name of readdirSync(directory)) {
    if (name.endsWith('.js') || name.endsWith('.mjs')) sources.push(path.join(directory, name));
  }
}
for (const file of sources) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'ignore' });
  } catch {
    errors.push(`syntax check failed: ${path.relative(root, file)}`);
  }
}

if (errors.length > 0) {
  for (const error of errors) console.error(`✗ ${error}`);
  process.exitCode = 1;
} else {
  console.log(`✓ ${pkg.name}@${pkg.version}: manifest, patch, locales, icon, exports and ${sources.length} source files`);
}
