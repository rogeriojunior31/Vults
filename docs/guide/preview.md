# The preview window

A browser window of Vults for the pages you open from it: a session's local server, a GitHub
row, an alert's link. It has an address bar, back and forward, reload, **Open in browser**, and
**Screenshot into the chat**, which adds what the page shows to Zeca's chat draft. It is a Lab:
turn on **Preview window** in **Settings → Labs** first.

## Opening links in it

**Settings → General → Links → Open links in** chooses where links open:

- **System browser** (the default): your own browser, as without the Lab.
- **Preview window**: offered only while the Lab is on. Links from the island's cards and alerts,
  from Connections (an issue's **Open in GitHub**) and a session's local servers on its card
  (**Open**, in the Nest) open in the preview window.

A **Ctrl+click** (Cmd+click on macOS) always opens the system browser, whatever you chose. Turning
the Lab off closes the preview window and sends links back to the system browser; your choice is
kept for when you turn it on again.

On Linux the island does not take the keyboard while you only point at it, and on Wayland a window
without the keyboard is not told that Ctrl is held. A Ctrl+click on the island's cards can then
read as a plain click and open where you chose. In the Nest, or once the page is in the preview,
**Open in browser** takes it to the system browser.

## The bar

- **Back**, **Forward** and **Reload** act on the page. Back and Forward are greyed out while the
  page has no history that way, and follow every step it takes, its own in-page ones too.
- The **address**: type one and press Enter. A bare local address (`localhost:5173`,
  `127.0.0.1:8080`) opens on `http`, anything else without a scheme on `https`. Esc puts back the
  page's own address.
- **Open in browser** opens the page's address in the system browser.
- **Screenshot into the chat** takes what the page shows as a PNG and attaches it to Zeca's chat
  draft, the Nest's when the Nest is open, else the island's, as a pasted image would be. Nothing
  is sent: you write the message and send it. Zeca must be on.

## What it shows, and what it never does

- Only `http` and `https` pages, on your computer or anywhere else. A `file:`, `data:`,
  `javascript:` or any other address is refused, and so are Vults' own pages: the bar says why.
  The same rule holds for every link the page follows, its redirects and the windows it asks to
  open (those open in the preview itself).
- The page gets nothing of Vults: it cannot call the app, read your sessions or answer a card.
- It keeps no cookies, storage or cache after the window closes, and it downloads nothing: use
  **Open in browser** for a download.
- No agent drives it. An agent opening pages, clicking or typing in the preview is planned as a
  separate Lab, never on by default.

See [Safety](../safety.md) for how this is enforced.
