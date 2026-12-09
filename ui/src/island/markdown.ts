// Chat Markdown is built as DOM nodes, never HTML. A link or a file is marked here and has no
// `href`: nothing here navigates. The chat that shows it opens it on a click (ChatPanel), a web
// address only, with its host shown beside the words so a link cannot pass for another.
import { el } from "../dom";
import { t, tk } from "../i18n";
import { copyTextButton } from "../clipboard";
import { enhanceRichTable } from "../chat/rich-table";
import { icon } from "./icons";
import { brandMark } from "../brands";
import "../chat/reply-markdown.css";

/** Languages whose comments start with `#`, with `--`, or with neither `//` nor `#` (data). */
const HASH = new Set(["py", "python", "sh", "bash", "zsh", "shell", "toml", "yaml", "yml", "rb", "ruby", "ps1", "powershell", "pwsh", "dockerfile", "make", "makefile", "r", "nix"]);
const DASH = new Set(["sql", "lua", "haskell", "hs"]);
const DATA = new Set(["json", "jsonc", "diff", "text", "txt", "plain", "markdown", "md", "csv", "log"]);
const KEYWORDS = new Set(("as async await break case catch class const continue crate def default defer del do elif else enum "
  + "except export extends false fn for from func function go if impl import in interface is let loop match mod module "
  + "mut new nil None not null or package pass pub raise return self Self static struct super switch then this throw "
  + "trait true True False try type typeof undefined unsafe use var void where while with yield echo fi done esac local "
  + "select insert update delete into values create table alter drop join on group order by limit").split(" "));
/** Past this many characters a block is drawn plain: the stream repaints it many times a second. */
const HIGHLIGHT_MAX = 20_000;

/** Code as colored spans (comments, strings, numbers, keywords), built as DOM nodes, never HTML. */
function highlighted(code: string, lang: string): Node[] {
  const l = lang.toLowerCase();
  if (!l || DATA.has(l) || code.length > HIGHLIGHT_MAX) {
    if (l === "diff") return code.split("\n").flatMap((line, i) => {
      const kind = line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : line.startsWith("@@") ? "hunk" : "";
      const nodes: Node[] = i ? [document.createTextNode("\n")] : [];
      nodes.push(kind ? el("span", { class: `tok-${kind}`, text: line }) : document.createTextNode(line));
      return nodes;
    });
    return [document.createTextNode(code)];
  }
  const comment = HASH.has(l) ? /#[^\n]*/.source : DASH.has(l) ? /--[^\n]*/.source : /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/.source;
  const strings = /"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\.)*`?/.source;
  const numbers = /\b0x[\da-f]+\b|\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b/.source;
  const re = new RegExp(`(${comment})|(${strings})|(${numbers})|([A-Za-z_]\\w*)`, "gi");
  const out: Node[] = [];
  let last = 0;
  for (const m of code.matchAll(re)) {
    const [token, isComment, isString, isNumber, word] = m;
    const kind = isComment ? "comment" : isString ? "string" : isNumber ? "number" : word && KEYWORDS.has(word) ? "keyword" : "";
    if (!kind) continue;
    if (m.index! > last) out.push(document.createTextNode(code.slice(last, m.index)));
    out.push(el("span", { class: `tok-${kind}`, text: token }));
    last = m.index! + token.length;
  }
  if (last < code.length) out.push(document.createTextNode(code.slice(last)));
  return out;
}

/** A fenced block: its language (the fence's first word) and Copy over the code. */
function codeBlock(code: string, info = ""): HTMLElement {
  const lang = info.trim().split(/\s+/)[0] ?? "";
  const copy = copyTextButton(code, "copy", t("Copy code"));
  const pre = el("pre", {}, ...highlighted(code, lang));
  pre.tabIndex = 0;
  pre.setAttribute("role", "region");
  pre.setAttribute("aria-label", lang ? t("Code in {language}", { language: lang }) : t("Code"));
  const block = el("div", { class: "codeblock" });
  // Wrap only where a line runs past the block: a short one never needs it.
  const wrap: HTMLButtonElement | null = code.split("\n").some((line) => line.length > 72)
    ? el("button", { class: "copy code-wrap", text: t("Wrap"), onclick: (): void => wrap?.setAttribute("aria-pressed", String(block.classList.toggle("wrapped"))) })
    : null;
  wrap?.setAttribute("aria-pressed", "false");
  if (wrap) wrap.title = t("Wrap long lines");
  block.append(el("div", { class: "code-head" }, el("span", { class: "code-lang", text: lang }), el("span", { class: "code-tools" }, wrap, copy)), pre);
  return block;
}

/** A web address a reply links to, or null: http and https only, with a host and no sign-in. */
function webAddress(url: string): URL | null {
  try {
    const u = new URL(url);
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname && !u.username && !u.password ? u : null;
  } catch { return null; }
}

/** The forges whose mark shows beside a link to them. */
const FORGES: [RegExp, string, string][] = [
  [/(^|\.)github(usercontent)?\.com$/i, "github", "GitHub"],
  [/(^|\.)gitlab\.com$/i, "gitlab", "GitLab"],
];

/** A link: the words, then the host (a forge's mark for one), so the address is never hidden. */
function linkNode(words: string, address: URL): HTMLElement {
  const host = address.hostname.replace(/^www\./, "");
  const forge = FORGES.find(([re]) => re.test(address.hostname));
  const link = el("span", { class: "chat-link" }, ...(forge ? [brandMark(forge[1], forge[2], 12)] : []), el("span", { text: words }));
  if (words !== address.href && words !== host && !words.startsWith("http")) link.append(el("span", { class: "link-host", text: host }));
  link.dataset.href = address.href;
  link.title = address.href;
  link.tabIndex = 0;
  link.setAttribute("role", "link");
  return link;
}

/** Extensions that make `name.ext` a file even with no folder before it. */
const FILE_EXT = /\.(?:[cm]?[jt]sx?|json[c5]?|mdx?|rs|py|go|java|kts?|swift|c|h|cc|cpp|hpp|cs|rb|php|css|scss|less|html?|vue|svelte|toml|ya?ml|ini|cfg|conf|env|sh|bash|zsh|fish|ps1|sql|txt|log|lock|xml|svg|png|jpe?g|gif|webp|ico|pdf|csv|tsv|gradle|lua|zig|dart|exs?|nix|proto|graphql|gql)$/i;
const PATH = /^(?:[A-Za-z]:[\\/]|[\\/]|\.{1,2}[\\/])?(?:[\w@.+-]+[\\/])*[\w@.+-]+$/;

/** `src/main.ts:12`, `Cargo.toml`: a file the reply names, and its line; not `obj.method`. */
export function fileRef(code: string): { path: string; line: number | null } | null {
  const m = /^(.+?)(?::(\d+)(?::\d+)?)?$/.exec(code.trim());
  const path = m?.[1] ?? "";
  if (!path || path.length > 260 || !PATH.test(path)) return null;
  const folder = /[\\/]/.test(path);
  if (!FILE_EXT.test(path) && !(folder && /\.[A-Za-z]\w{0,7}$/.test(path))) return null;
  return { path, line: m?.[2] ? Number(m[2]) : null };
}

/** Inline code; a file it names gets its icon and opens in the editor on a click. */
function codeNode(code: string): HTMLElement {
  const file = fileRef(code);
  if (!file) return el("code", { text: code });
  const node = el("code", { class: "file-ref" }, icon("file", 12), el("span", { text: code }));
  node.dataset.path = file.path;
  if (file.line) node.dataset.line = String(file.line);
  node.title = file.path;
  node.tabIndex = 0;
  node.setAttribute("role", "link");
  return node;
}

/** `[label](url)`, `*italic*` and `_italic_` too, for full chat replies. A link that is not a web
 *  address or a file stays text, with its target beside it. */
function inlineFull(text: string): Node[] {
  const out: Node[] = [];
  const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|\[[^\[\]\n]+\]\([^)\s]+\)|https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"]|(?<![\w*])\*[^*\n]+\*(?!\w)|(?<!\w)_[^_\n]+_(?!\w))/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(document.createTextNode(text.slice(last, m.index)));
    const token = m[0];
    if (token.startsWith("`")) out.push(codeNode(token.slice(1, -1)));
    else if (token.startsWith("**")) out.push(el("strong", { text: token.slice(2, -2) }));
    else if (token.startsWith("~~")) out.push(el("s", { text: token.slice(2, -2) }));
    else if (token.startsWith("http")) {
      const address = webAddress(token);
      out.push(address ? linkNode(token, address) : el("span", { class: "link", text: token }));
    } else if (token.startsWith("[")) {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)!;
      const address = webAddress(link[2]);
      if (address) out.push(linkNode(link[1], address));
      else if (fileRef(link[2])) out.push(codeNode(link[2]));
      else out.push(el("span", { class: "link", text: link[1] }), el("span", { class: "link-url", text: ` (${link[2]})` }));
    } else out.push(el("em", { text: token.slice(1, -1) }));
    last = m.index! + token.length;
  }
  if (last < text.length) out.push(document.createTextNode(text.slice(last)));
  return out;
}

/** The cells of a table row: `| a | b |`. */
function cells(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

/** Each alert's title, in English: `t()` says it in the app's language. */
const ALERTS: Record<string, string> = { note: tk("Note"), tip: tk("Tip"), important: tk("Important"), warning: tk("Warning"), caution: tk("Caution") };

const TABLE_RULE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

/** The same readable reply structure in Quick and Room, including incomplete streamed fences. */
export function renderFull(text: string, base = 2): DocumentFragment {
  const frag = document.createDocumentFragment();
  // Every fence line, opening or closing, splits and leaves its info: [text, info, code, info, text, …].
  // Even items alternate outside and inside a fence; an odd item is the info of the fence before it.
  const parts = text.split(/^```([^\n]*)\n?/m);
  parts.forEach((part, i) => {
    if (i % 2 === 1) return;
    if ((i / 2) % 2 === 1) {
      frag.append(codeBlock(part.replace(/\n$/, ""), parts[i - 1]));
      return;
    }
    const lines = part.split("\n");
    let para: string[] = [];
    const flush = () => {
      if (para.length) frag.append(el("p", {}, ...inlineFull(para.join("\n"))));
      para = [];
    };
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        flush();
        // Never larger than the chat's own titles (h3 and below), or than the section it sits in.
        const level = Math.min(6, heading[1].length + base);
        frag.append(el(`h${level}` as "h3", {}, ...inlineFull(heading[2])));
        continue;
      }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
        flush();
        frag.append(el("hr"));
        continue;
      }
      if (line.includes("|") && TABLE_RULE.test(lines[n + 1] ?? "")) {
        flush();
        const table = el("table");
        table.append(el("thead", {}, el("tr", {}, ...cells(line).map((c) => el("th", {}, ...inlineFull(c))))));
        const body = el("tbody");
        n += 2;
        for (; n < lines.length && lines[n].includes("|"); n++)
          body.append(el("tr", {}, ...cells(lines[n]).map((c) => el("td", {}, ...inlineFull(c)))));
        n--;
        table.append(body);
        const region = el("div", { class: "table" }, table);
        region.tabIndex = 0;
        region.setAttribute("role", "region");
        region.setAttribute("aria-label", t("Table"));
        frag.append(enhanceRichTable(table, region));
        continue;
      }
      if (/^\s*>/.test(line)) {
        flush();
        const quoted: string[] = [];
        for (; n < lines.length && /^\s*>/.test(lines[n]); n++) quoted.push(lines[n].replace(/^\s*>\s?/, ""));
        n--;
        // GitHub's alerts: `> [!NOTE]` and its kin get their title and color.
        const alert = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i.exec(quoted[0] ?? "");
        if (alert) {
          const kind = alert[1].toLowerCase();
          frag.append(el("div", { class: `md-alert md-alert-${kind}` },
            el("p", { class: "md-alert-title", text: t(ALERTS[kind]) }), renderFull(quoted.slice(1).join("\n"), base)));
        } else frag.append(el("blockquote", {}, renderFull(quoted.join("\n"), base)));
        continue;
      }
      const item = /^\s*([-*•]|\d+[.)])\s+(.*)$/.exec(line);
      if (item) {
        flush();
        const ordered = /\d/.test(item[1]);
        const list = el(ordered ? "ol" : "ul");
        for (; n < lines.length; n++) {
          const next = /^\s*([-*•]|\d+[.)])\s+(.*)$/.exec(lines[n]);
          if (!next || /\d/.test(next[1]) !== ordered) break;
          // A task list's box, and how deep the item sits (two spaces a level).
          const task = /^\[([ xX])\]\s+(.*)$/.exec(next[2]);
          const li = el("li", {}, ...(task ? [el("span", { class: `task${task[1] === " " ? "" : " done"}`, text: task[1] === " " ? "☐" : "☑" }), ...inlineFull(task[2])] : inlineFull(next[2])));
          const depth = Math.min(3, Math.floor((/^\s*/.exec(lines[n])![0].length) / 2));
          if (depth) li.dataset.depth = String(depth);
          if (task) li.classList.add("task-item");
          list.append(li);
        }
        n--;
        frag.append(list);
        continue;
      }
      if (line.trim() === "") flush();
      else para.push(line);
    }
    flush();
  });
  return frag;
}
