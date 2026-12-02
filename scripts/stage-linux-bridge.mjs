// The Linux pair a WSL distro gets from the Windows app (docs/dev/wsl.md): the bridge and the
// hook for each processor, put where the installer's config finds them, each folder with the
// SHA256SUMS the app checks before a copy. They are built on Linux (release.yml's
// `linux-bridge` job, or `cargo build --release --target <target> -p vults-hook -p vults-wsl`).
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const PROGRAMS = ['vults-wsl', 'vults-hook'];
// The folder's name in the app's resources, and the ELF `e_machine` of its programs.
export const ARCHES = [
  { name: 'x86_64', target: 'x86_64-unknown-linux-musl', machine: 62 },
  { name: 'aarch64', target: 'aarch64-unknown-linux-musl', machine: 183 },
];

const exists = path => stat(path).then(s => s.isFile(), () => false);

/** Whether `bytes` are a 64-bit little-endian ELF program of `machine`. */
export function isProgramFor(bytes, machine) {
  return bytes.length > 20 && bytes.subarray(0, 4).equals(Buffer.from('\x7fELF', 'latin1'))
    && bytes[4] === 2 && bytes[5] === 1 && bytes.readUInt16LE(18) === machine;
}

/**
 * Copies each processor's pair into `<root>/target/linux-bridge/<arch>/` and writes its
 * SHA256SUMS. A pair is taken from `$VULTS_LINUX_BINARIES/linux-bridge-<target>/` (CI's
 * artifacts), else from this checkout's own build of that target. Returns the staged files as
 * `{ source, under }`, `under` being the path each has in the app's resources.
 */
export async function stageLinuxBridge(root, env = process.env) {
  const targetDir = resolve(env.CARGO_TARGET_DIR ?? join(root, 'target'));
  const staged = [];
  for (const arch of ARCHES) {
    const places = [
      ...(env.VULTS_LINUX_BINARIES ? [join(env.VULTS_LINUX_BINARIES, `linux-bridge-${arch.target}`)] : []),
      join(targetDir, arch.target, 'release'),
    ];
    let from = null;
    for (const place of places) {
      if ((await Promise.all(PROGRAMS.map(name => exists(join(place, name))))).every(Boolean)) { from = place; break; }
    }
    if (!from) {
      throw new Error(`The Windows installer carries the Linux pair for a WSL distro, and the ${arch.name} one is missing. `
        + `Build it on Linux with: cargo build --release --target ${arch.target} -p vults-hook -p vults-wsl, `
        + `or set VULTS_LINUX_BINARIES to a folder holding linux-bridge-${arch.target}/.`);
    }
    const to = join(root, 'target/linux-bridge', arch.name);
    await mkdir(to, { recursive: true });
    const sums = [];
    for (const name of PROGRAMS) {
      const bytes = await readFile(join(from, name));
      if (!isProgramFor(bytes, arch.machine)) throw new Error(`${join(from, name)} is not a Linux program for ${arch.name}.`);
      await copyFile(join(from, name), join(to, name));
      sums.push(`${createHash('sha256').update(bytes).digest('hex')}  ${name}\n`);
      staged.push({ source: join(to, name), under: `linux/${arch.name}/${name}` });
    }
    await writeFile(join(to, 'SHA256SUMS'), sums.join(''));
    staged.push({ source: join(to, 'SHA256SUMS'), under: `linux/${arch.name}/SHA256SUMS` });
  }
  return staged;
}
