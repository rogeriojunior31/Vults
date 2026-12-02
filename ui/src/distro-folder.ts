// A folder as Windows names it inside a WSL distro (`\\wsl.localhost\<distro>\…` or
// `\\wsl$\<distro>\…`): which distro. Only to tell that a conversation moved to another machine,
// so what was read for the old one is asked again; what a machine has, and whether a folder is
// treated as a distro's at all (the Lab), is always the app's answer.

/** The distro `folder` is inside, by its name in the path; null for any other folder. */
export function distroOf(folder: string | null | undefined): string | null {
  const m = /^[\\/]{2}(?:wsl\.localhost|wsl\$)[\\/]([^\\/]+)/i.exec(folder ?? "");
  return m ? m[1]! : null;
}
