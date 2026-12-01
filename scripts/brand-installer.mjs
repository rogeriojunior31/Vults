// Swaps MUI's stock pages in the installer.nsi Tauri generated for Vults' own (app/installer/),
// then compiles it again with Tauri's own makensis. Each swap must match exactly once, so a Tauri
// update that moves its template fails the build here instead of shipping half a window.
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { nsisBinary } from './verify-windows-installer.mjs';
import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export async function brandInstaller(release, setupExe) {
  const nsisDir = join(release, 'nsis/x64');
  const art = join(root, 'target/windows-installer');
  const art_ = spawnSync(process.execPath, [join(root, 'scripts/installer-art.mjs'), art], { stdio: 'inherit' });
  if (art_.status !== 0) throw new Error('Drawing the installer art failed.');

  let nsi = (await readFile(join(nsisDir, 'installer.nsi'), 'utf8')).replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const swap = (from, to) => {
    const count = nsi.split(from).length - 1;
    if (count !== 1) throw new Error(`brand-installer: expected one ${JSON.stringify(from.slice(0, 60))} in installer.nsi, found ${count}.`);
    nsi = nsi.replace(from, () => to);
  };
  const ui = join(root, 'app/installer');
  swap('!define MUI_LANGDLL_REGISTRY_VALUENAME "Installer Language"\n',
    `!define MUI_LANGDLL_REGISTRY_VALUENAME "Installer Language"\n!include "${join(art, 'layout.nsh')}"\n!define VI_LANG "${join(ui, 'lang.nsh')}"\n!define MUI_CUSTOMFUNCTION_GUIINIT VultsGuiInit\n!define MUI_CUSTOMFUNCTION_UNGUIINIT un.VultsGuiInit\n`);
  swap('!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive\n!insertmacro MUI_PAGE_WELCOME\n', 'Page custom VultsWelcome VultsWelcomeLeave\n');
  swap('Page custom PageReinstall PageLeaveReinstall\n', '');
  swap('!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive\n!insertmacro MUI_PAGE_DIRECTORY\n', '');
  swap('; 7. Installation page\n!insertmacro MUI_PAGE_INSTFILES\n', '!define MUI_PAGE_CUSTOMFUNCTION_SHOW VultsProgressShow\n!insertmacro MUI_PAGE_INSTFILES\n');
  const finish = nsi.indexOf('!define MUI_FINISHPAGE_NOAUTOCLOSE'), finishEnd = nsi.indexOf('!insertmacro MUI_PAGE_FINISH\n');
  if (finish < 0 || finishEnd < finish) throw new Error('brand-installer: the finish page block moved.');
  nsi = nsi.slice(0, finish) + 'Page custom VultsDone VultsDoneLeave\n' + nsi.slice(finishEnd + '!insertmacro MUI_PAGE_FINISH\n'.length);
  swap('!define MUI_PAGE_CUSTOMFUNCTION_SHOW un.ConfirmShow\n', '');
  swap('!define MUI_PAGE_CUSTOMFUNCTION_LEAVE un.ConfirmLeave\n', '');
  swap('!define MUI_PAGE_CUSTOMFUNCTION_PRE un.SkipIfPassive\n!insertmacro MUI_UNPAGE_CONFIRM\n', 'UninstPage custom un.VultsConfirm un.VultsConfirmLeave\n');
  swap('!insertmacro MUI_UNPAGE_INSTFILES\n', '!define MUI_PAGE_CUSTOMFUNCTION_SHOW un.VultsProgressShow\n!insertmacro MUI_UNPAGE_INSTFILES\nUninstPage custom un.VultsBye\n');
  swap('\nFunction .onInit\n', `\n!include "${join(ui, 'vults-ui.nsh')}"\n\nFunction .onInit\n`);

  // Tauri marks the app as NSIS-bundled only while its own makensis runs, then restores the file:
  // the payload compiled again gets the same mark, from a copy.
  const source = nsi.match(/^!define MAINBINARYSRCPATH "(.+)"$/m)?.[1];
  if (!source) throw new Error('brand-installer: MAINBINARYSRCPATH moved.');
  const payload = join(nsisDir, 'payload');
  await mkdir(payload, { recursive: true });
  const marked = join(payload, basename(source));
  await writeFile(marked, nsisBinary(await readFile(source)));
  swap(`!define MAINBINARYSRCPATH "${source}"`, `!define MAINBINARYSRCPATH "${marked}"`);

  const branded = join(nsisDir, 'installer-vults.nsi');
  await writeFile(branded, '﻿' + nsi.replace(/\n/g, '\r\n'));
  const makensis = [process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'tauri/NSIS/Bin/makensis.exe'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'tauri/NSIS/makensis.exe')].find(p => p && existsSync(p));
  if (!makensis) throw new Error("brand-installer: Tauri's NSIS was not found under %LOCALAPPDATA%\\tauri\\NSIS.");
  const run = spawnSync(makensis, ['-INPUTCHARSET', 'UTF8', '-OUTPUTCHARSET', 'UTF8', '-V2', branded], { cwd: nsisDir, stdio: 'inherit', windowsHide: true });
  if (run.status !== 0) throw new Error('brand-installer: makensis failed on the branded installer.');
  await copyFile(join(nsisDir, 'nsis-output.exe'), setupExe);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [release, setupExe] = process.argv.slice(2);
  if (!release || !setupExe) throw new Error('usage: node scripts/brand-installer.mjs <target/release> <setup.exe>');
  await brandInstaller(resolve(release), resolve(setupExe));
}
