# Vults UI rules

Use these rules for UI changes and new prototypes. The production components and
the shared theme define the visual baseline. CLAUDE.md defines behavior and authority;
this document defines how the UI presents them.

## Identity and theme

- Read `ui/src/themes.css` before choosing colors. Reuse its roles in every surface,
  including prototypes, dialogs, settings and embedded workspaces.
- Dark (pure black) is the default. The neutral Light theme and the three SP Night
  themes (Noite Paulista, Garoa, Pico do Jaragua) are optional. All five use the same
  roles and hierarchy across windows. Color communicates status or agent identity; it
  does not create a separate navigation or page theme.
- The SP Night themes map the sp-night palette through its role layer: `laje` is the
  ground, `vao` the chrome, input and floating surfaces, `concreto` the card, `vidro` the raised
  control and `fiacao` the control border and the flock's wire. Sodium (`--mark`,
  `--caret`) is the chosen item's line and the caret, never a fill: pressed segments,
  checked toggles and meters use `--mark-fill`, which stays on the text ramp. Focus rings
  use `--focus`, the system accent `--accent-alt` (`marginal`), never sodium. The palette's `fg_muted` is ornament
  (3:1), so `fg_dim` becomes `--fg-muted` to keep the 4.5:1 text floor.
- Text selection, the caret and scrollbars take `--selection`, `--caret` and
  `--control-border` in every theme. A focus rule uses `--focus`, a filled selection or
  meter `--mark-fill`, and a select without its own style gets the themed field and chevron
  from `themes.css`; never leave a control to GTK's own paint.
- Scene backgrounds, diffs, selections and popovers use theme roles too. A theme
  change refreshes canvas colors without restarting the birds or their motion.
- Keep species, accessories, palettes and sprite proportions from the existing
  character renderer. Scale pixel art with integer drawing scales and
  `image-rendering: pixelated`; do not stretch a bird to fill a card.
- With no sessions, the Nest's habitat keeps its heading while its empty sky recedes.
  The existing welcome bird, explanation and agent setup action lead the empty state.
  Populated habitats retain their scene and bird positions.
- Icons are Lucide's line drawings (as t3code uses them), kept by name in
  `ui/src/island/icons.ts`; only the flock keeps the product's own drawing. Add an icon by
  taking Lucide's, never by drawing a second style. Reuse the font stack. Do not introduce a
  second icon set, downloaded font, component framework or theme for a prototype.
- Draw them through `icon(name, size, stroke)`: 13-14 px in rows, chips and menus, 14-16 px in
  buttons and tabs, 18-20 px in empty states; stroke 1.6-1.8, and 2 at 12-13 px so thin lines hold.
  An icon sits beside its words, or the control carries an `aria-label`; it never carries meaning
  alone. A status icon that stands for a word (running, done) is `role="img"` with that word.
- No text glyph stands in for an icon (✓ ✕ × ▾ ▸ ↗ ↻ ● ⌃): `scripts/check-icons.mjs` fails on a new
  one, or on a new hand-drawn SVG outside `icons.ts` and `brands.ts`. Arrows inside a sentence
  (Settings → Chat) are words, not icons. Drawings made from data (charts) and pure decoration
  (the drop zone's marching border) are drawn in code.
- A provider, agent or connection is shown with its official mark beside its name
  (`ui/src/brands.ts`, `brandMark()`), in the brand's color unless black or white, which take the
  text's color; one without a mark gets its initials. A mark only names; status stays a dot and words.

| Role | Production token | Current value |
| --- | --- | --- |
| Ground | `--bg` | `#000000` |
| Chrome | `--chrome` | `#070809` |
| Panel | `--panel` | `#141518` |
| Floating content | `--float` | `#0e0f11` |
| Raised control | `--raised` | `#1c1e22` |
| Border / chrome line | `--border` / `--chrome-line` | `#1d1f23` / `#202127` |
| Main / secondary text | `--fg` / `--fg-dim` | `#f5f6f8` / `#9398a1` |
| Primary / selected mark | `--accent` / `--mark` | `#f5f6f8` / `#e2e6da` |
| Success / warning / error text | `--ok` / `--warn` / `--error-text` | `#22c55e` / `#f5a524` / `#ff8d97` |

The values above describe Dark, the default. Noite Paulista uses `#151723` for ground,
`#1d1f2d` for cards, `#272937` for raised controls, `#d3d7eb` for text and
`#f2984a` for the selected mark. Light uses `#fafafa` for ground, `#f0f1f2` for
chrome/cards, `#e3e5e8` for raised controls and `#1b2028` for text and the primary
action. Its status and agent colors are darker for contrast.

The CSS tokens remain the source of
truth when that theme changes. Keep `--agent-*` colors as agent identity.

## Scale and spacing

- Use a small spacing scale: 4, 6, 8, 12, 16, 20 and 24 CSS pixels.
- The shared type scale is `--text-s` (12 px), `--text-m` (13 px), `--text-l`
  (15 px) and `--text-xl` (18 px). Page figures use 20 px; Settings titles use
  24 px. Use at most one filled action per header or decision region.
- Use 12-14 px body text, 11-12 px controls and supporting text, and 15-20 px local
  titles. Reserve smaller text for optional metadata; do not hide a decision,
  command, essential state or action behind tiny type.
- Use the production `--font` and `--mono` stacks. Code, paths and identifiers use
  the monospace stack and retain their complete value through wrapping or detail.
- Keep control corners near 6-7 px, cards near 9-10 px and the current surface frame.
  Borders express grouping; avoid drawing a card around every label.
- Desktop controls have at least 28-32 px of usable height; primary decision
  controls use about 38-40 px. Tiny signals receive a larger, separate hit area.
  Mobile controls follow platform touch-target requirements.
- Align related controls and use content width deliberately. Do not stretch a
  short metadata panel to the height of an unrelated decision.

## Surface roles and continuity

- Mini shows presence and attention and opens Quick. Keep one quiet horizontal
  composition; approvals require the full card in an authorized surface. When sessions
  overflow, keep a separate keyboard-accessible list icon within Mini's input rectangle,
  reserve its space before placing birds and put the hidden count in its accessible name.
  Its only action opens the Nest's Flock; visible numeric text remains outside Mini.
- Quick supports a decision, a conversation and short summaries. Use progressive
  detail to keep ordinary use within the initial view.
- Room and Full use the same Nest content. Additional space reveals useful lists,
  context and details, rather than enlarging every control.
- Preserve selected session, area, filters, source, conversation and unsent draft
  across layout changes. A resize does not create a conversation or execution.
- Honor the current registered capabilities and size rules. The
  paired widths (560/680/760 logical px) are an optional shared Mini/Quick preference.
  Default keeps Mini 340 x 38 and Quick 440 CSS px internally (492 in Chat), with a
  1.14 UI zoom inside the fixed 880 x 640 logical-pixel overlay. Bound content by the
  available screen and viewport without overwriting the saved preference or resizing
  the mapped surface. Mini stays 38 logical pixels high at every width; a wider choice must
  not make the resting bar taller. Selected Quick widths remain capped at 600 logical pixels
  including zoom and inline dictation feedback. Settings > Island and Quick's General page
  edit the same shared width preference, with cross-view refresh and the same save-failure behavior. Native placement, display scaling and input behavior still need
  desktop acceptance.
- Room/Full share one header row with their tab navigation. At narrow widths,
  labels give way to named icons. The page body keeps its own layout and scroll.
- Wide side panels resize by their separator, reset on double-click and fold to
  a 48 px rail. Arrow keys resize, Home/End reach the bounds and Enter folds;
  folding keeps selection and drafts. Below 900 px, each page keeps its existing
  narrow navigation instead of showing a rail.
- Permanent preferences stay behind the gear, one topic per page with titled sections
  (t3code's arrangement). The basics come first with no group title: General (opening with
  Quick settings, the same switches Quick's own panel shows), Appearance, Island, Sound and
  notifications, Keyboard shortcuts and Dictation. Then titled groups: Zeca and the flock (Zeca,
  Memory, Flock, Web), Agents (Agents, Chat, Approvals, Scheduled tasks), Code (Projects,
  Repositories and issues) and Connections (Machines, Phone). The system pages close the list
  under a rule and no title: Usage and budget, Labs and About. Each setting lives on one page;
  General's Quick settings reuse the same rows rather than copies. A page leads with its title
  and one sentence of scope; a section never repeats its page's name.
- A segmented choice may carry a Lucide icon beside each word. Four such choices sit under
  their row's words at full width instead of beside them (Presence, who answers Zeca's cards).
- Segmented when the choices are few (five at most), short and all worth seeing at once; a
  select when the list is long or a choice erases something and must ask first (Keep usage
  for). Arrows, Home and End move inside either.
- A setting saves the moment it changes; only free text (a key, an address, a budget) waits for
  its Save button, and then says Saved in its own row, under its words. A row whose switch is elsewhere is locked
  with its reason, and the reason is a button to that switch.
- A row's More is an info button at the end of its title's line, not a line of its own; open,
  its text reads under the description.
- Restore defaults is opt in: nothing is ticked until the person ticks it (or Select all), and
  Undo puts back what it replaced until the window closes.
- Esc closes the innermost layer first (a preview, an untouched editor); only a changed editor
  makes closing the window ask. Settings > Dictation is one page
  using the existing global Settings navigation, with Voice input, Recording, Text
  delivery, and History and privacy sections. Recognition and optional command,
  conversation, meeting and agent features use labeled disclosures on that page.
  Deep links open and scroll to the section; they never create a second sidebar.
- The Dictation work area contains History, Voice commands, Voice conversation,
  Meetings, Dictionary, Snippets, Styles and Diagnostics. Styles and Diagnostics
  keep this same work navigation and active Dictation tab while their existing
  privileged webview continues to own changes and microphone tests. Contextual
  preference links go to the matching section of the single Settings page.
- History keeps its characteristic actual keycaps and static waveform. The delivered
  text leads each row; destination, time and applied style support it. Short windows
  keep a miniature key-and-wave composition and show record actions. Usage figures
  live only in Activity > Dictation.
- Styles is a writing tool: activation and provider appear before a four-mode gallery
  with illustrative examples, followed by output options and per-app rules. Explain
  the scope of the default beside the gallery and label the effective style on
  each app row; preserve session/app/built-in/default priority. Examples
  demonstrate the modes; they do not claim a model has processed the user's text.
  Diagnostics leads with the microphone test and its verdict, then system evidence;
  timing detail and counters use disclosures. Unknown readings remain unknown.
- Voice commands show their actual key before a browse/check workbench. The command
  catalog reveals one category at a time; search spans categories. Selecting an
  example fills and focuses the editable checker without starting validation or
  execution. Requirements and longer explanations stay beside that category in a
  disclosure, retaining its expanded state through ordinary updates. Readiness
  checks follow the workbench. Recent outcomes are the default view; an adjacent
  Explore and test control reveals the catalog and checker without losing search drafts.
- Voice conversation leads with the actual phase and explicit microphone state,
  followed by stable turn controls. Keep the latest reply separate from session
  setup; fold setup only after the user starts, and reopen it after the session.
  Routed waiting can retain an open microphone: never imply silence means capture
  stopped. Narrow active layouts prioritize the reply over setup.
- Meetings show audio sources, recording, transcription, and review as a factual
  sequence. Before capture, show sources and explicit participant consent; keep
  detailed storage explanations and optional speaker identification in disclosures.
  During capture, compact preparation and keep Stop visible outside scrolling.
  Transcript, summary and to-do tabs appear when a transcript exists; the save
  footer remains outside the scrolling transcript. Browsing saved meetings retains
  the current transcript, title and notes in memory; capture/transcription must finish
  before opening the archive. Explicit departures with an unsaved transcript offer
  Save and leave, Discard and leave, or Continue reviewing, including work tabs,
  Settings, compact size changes, return to island and native close requests.
  A pending/failed save cannot continue navigation. Forced hiding/locking still
  revokes capture and clears temporary work. Saving remains explicit.
  In short review windows, show the current stage and keep the title/Save on one
  row so the transcript has room to read. In active short conversations, put the
  reply before collapsible audio/processing details; keep microphone state and
  End conversation visible. Empty command results show the actual bound key and
  a path to examples or shortcut configuration, even when history is off.
- Voice input owns the shared Chat/dictation transcription model and spoken language;
  Chat has no voice editor of its own. Do not duplicate preference editors. Returning to the
  Dictation tab restores work, never a preference page.
- Configuration pages still run in the privileged Settings webview. Work pages with
  transcripts remain in Nest; a visual tab never grants powers to another webview.

## Priority and disclosure

1. A decision or failure needing attention.
2. Its project, agent, operation and scope.
3. The next useful action and its alternative.
4. Supporting context, history and metrics.

- Give each decision one primary action. Put maintenance and uncommon actions in
  a labeled disclosure, while keeping them available by keyboard.
- Keep the approval and its actions above the fold in short windows. Reduce the
  flock scene before reducing decision readability.
- Destructive requests emphasize Deny and expose no permanent approval. Show the
  command, folder and scope before the user responds.
- Explanations, suggestions and review verdicts do not answer permissions. Batch
  selection retains each request and leaves unselected requests pending.
- Show the selected session's own stage and status. Do not reuse another session's
  counters or describe a running session as already approved.
- Name the current item once per local region. Avoid repeated titles, identity
  rows, context buttons and identical suggested actions.

## Scroll and responsive layout

- Give the content region `min-height: 0` where it must shrink. Keep the header,
  navigation and Chat composer independent of long content.
- In the proposed Quick widths, initial Flock, Week, quick settings and a small
  agent directory should fit without scrolling. Empty Chat should also fit.
- Long transcripts, lists, editors, evidence and detailed settings scroll in their
  own bounded region. Their actions and a return path stay discoverable.
- Use a list/detail pair only when both remain useful. At narrow widths, open the
  detail in its own view or dialog and restore selection and focus on return.
- Avoid horizontal page scrolling. Truly wide tables and code can have a named,
  local scroll region; wrap long paths and preserve full values in detail.
- Validate both width and height. Nest must remain usable at 480 x 360; compact
  density does not justify a clipped composer or save bar.

## Chat and Zeca

- Use a short header for recipient, executor, conversation history and creation.
  Group source, context and memory controls together; avoid duplicating them above
  and below the transcript.
- In Nest windows at most 760 px wide and 560 px high, keep conversation history,
  recipient, executor and access in one row. Conversation options disclose the title,
  folder, profile context, New and Memory using their existing controls. Opening them
  does not shrink the transcript or composer; Escape closes an inner picker first,
  then the options, returning focus. Taller or wider windows restore the full header
  without changing drafts, recipients or the controls' owners.
- Recent keeps the search and list available while another operation blocks New
  and switching to a different conversation. Explain that wait visibly without
  assuming Zeca is the recipient. When compact Recent hides the history toggle,
  reclaim its header column while preserving recipient, executor and access.
- Keep an editable draft, attachments and Send visible. The Nest and Quick composer is one
  rounded box (16 px): the draft on top, then one quiet footer with the attachment, the executor
  (engine, model and effort), the folder, access and your setup on the left, and the microphone
  and Send on the right. Send is its one filled action. Multiline drafts grow within their bounds
  and files stay above them. The header keeps who it talks to and the conversation (recipient,
  history, New), never the executor. In Quick the folder and access move up to the header beside
  the conversation's actions, so its footer keeps only the message's own controls; Quick keeps Zeca there once the
  conversation has messages: the same animated, dressed perch (the user's own look and species),
  small at the header's left. The
  minimum Nest uses a smaller composer while retaining at least 40 px of transcript space.
- Quick Chat opens with a resting transcript height (200 CSS px), its greeting beside Zeca.
  Actual messages grow it up to the overlay limit. A footer menu (model, folder, access) opens
  above the composer and the chat grows to 330 px while it is open, so the menu is never clipped.
- Suggested prompts fill a draft and leave sending to the user. Show them only
  in Room's empty state; a growing transcript should not compete with a persistent row of
  the same prompts.
- Keep history, context and memory on the existing conversation. Looking at
  another conversation preserves each one's own draft and bound source.
- Show which profile, skills and source were pinned when a run started. Keep
  executor, specialist identity and tool connections distinguishable.
- Zeca's portrait may react to hover, click, work, attachment and voice states.
  Reactions communicate presence and never grant approval authority.
- With Zeca off, preserve the independent flock, records, costs and other surfaces.
  New specialist Chat behavior must follow its agreed capability contract.
- Memory-off guidance opens Settings > Memory, with a return to
  Memory in the Nest and no automatic activation.
  Unknown write or Undo failures describe an unconfirmed result; technical detail
  stays in a disclosure. Recovery refreshes the current memory without replaying
  the change, and stale reads keep mutation controls disabled.
- The inherited Claude Code/Codex setup explanation is a keyboard-accessible Chat
  control. Its panel retains the existing scope explanation and links to Chat
  preferences. In short windows the explanation scrolls while its settings action
  stays accessible; Escape closes the inner panel before conversation options.

## Agents and integrations

- A specialist row explains name, role and executor and offers Chat and Copy/Edit.
  Put full instructions, appearance, skills and scope in its detail or editor.
- Separate immutable presets and user profiles. Copying a preset creates a user
  profile; appearance and a role label do not grant permissions.
- Keep save/discard visible in long editors. Stopping owned work remains an explicit action.
- An integration draft, planned tool, verified capability and active connection
  have distinct states. Show Watch, Answer and Drive separately for CLI support.
- Imported skills retain source and revision. Import, profile activation and
  writing an agent configuration are separate, explicit steps.

## Motion and feedback

- Use the existing clips and director. Motion explains state and never moves a
  command, button or focus target away from the user.
- Prefer brief transitions around 120-200 ms. Preserve sprite phase on ordinary
  redraws; hold a finished pose instead of celebrating indefinitely.
- Respect reduced motion and manual pause. Stop unnecessary animation while a
  surface is hidden or inactive; reuse the existing clock and lifecycle controls.
- Show loading, empty, filtered-empty, failed, stale, disconnected and expired
  states distinctly, with a useful next action when available.
- Combine state text and a shape or icon with color. Keep usage warnings consistent:
  70-89% warns; 90% and above is critical, with an explicit label.
- Active dictation may add a neutral line over the flock and an optional caption
  below it. No idle hint or buttons; the caption takes no focus or mouse input and
  clears within two seconds of completion. Cards retain visible commands, actions
  and their original deadline; the line and caption yield when space is short.
  Feedback respects the fixed overlay and one-surface rule, including a visible Nest.
- Distinguish API estimates, subscription usage, observed cost and missing data.
  Missing measurements are unknown, not zero.

## Accessibility and wording

- Every control has an explicit accessible name. Associate labels with inputs;
  name icon actions by purpose and item.
- Tab lists expose selection and a panel relationship and support arrows,
  Home/End and one Tab entry. Keep existing application shortcuts working.
- Give dialogs a title, usable focus, Escape/close behavior and focus restoration.
  Present validation errors inside the active dialog, next to the relevant fields.
- Retain drafts, scroll position and selection when opening detail. Check that
  fixed or sticky actions do not cover the last row or editor fields.
- Write short, complete English UI sentences and translate them through the
  existing catalogs. Explain effects and scope before advanced implementation
  details. Pair technical identifiers with readable names.

## Prototype fidelity and validation

- Reuse actual renderers, theme roles and existing interaction owners. A prototype
  may add illustrative states without presenting them as shipped capabilities.
- Mark simulated execution and planned features explicitly. Readiness requires
  its real verification; a reference catalog is not a working engine inventory.
- Use controlled data to check production renderers and verify changes in the
  running application. Cover
  empty and populated content, pending and destructive requests, long values,
  errors, disabled Zeca, reduced motion and layout continuity.
- Review the default and narrow/short layouts, keyboard access, overflow and
  visible primary actions. The repository has no browser Lab or screenshot suite;
  keep small regression checks on the production components where useful.
- Record the renderer checks performed and the native checks still required.
