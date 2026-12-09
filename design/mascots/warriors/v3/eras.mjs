// crypt.html, guns.html and techno.html: one preview per new era, built from era-page.html with its scripts inlined
// so each opens straight from disk (a file:// page cannot load the scripts beside it everywhere).
import fs from "node:fs";
const page = fs.readFileSync("era-page.html", "utf8")
  .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>\n${fs.readFileSync(f, "utf8")}\n</script>`);
for (const [file, era, title, line] of [
  ["crypt.html", 3, "Era III: the Crypt", "The dead who came back: ghost-fire in the eyes, bone where the feathers are gone. Idle, first variant."],
  ["guns.html", 4, "Era IV: the Gunslingers", "Four who live by the trigger, none of them a soldier: brass and a scrap of red on each. Idle, first variant."],
  ["techno.html", 5, "Era V: the Techno age", "Where technology rules: a cold cyan light and bright chrome on each. Idle, first variant."],
]) fs.writeFileSync(file, page.split("/*TITLE*/").join(title).replace("/*LINE*/", line).replace("/*ERA*/0", era));
