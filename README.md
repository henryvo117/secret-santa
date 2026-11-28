# Secret Santa — a draw you can't spoil

A tiny, dependency-free Secret Santa generator for groups where the organizer is also playing. The page draws the names, then seals each match into its own private link or ticket. It never displays the full mapping.

## Quick start

1. Open `index.html` in a browser (double-click works).
2. Add at least 3 people.
3. In **I'm participating as**, choose yourself. Your link will be highlighted later.
4. Optional: add pairs who shouldn't draw each other (couples, roommates, etc.).
5. Optional: collect wishlists. Click **Create wishlist links**, send each person their own link, then paste the codes they send back into **Import wishlist codes**.
6. Click **Draw names**.
7. Send everyone their private link or ticket. Open only your own highlighted link.

The rules are enforced automatically:

- No one draws themselves.
- No mutual swaps. If Alice draws Bob, Bob won't draw Alice.
- With only 3 people, any exclusion makes the draw impossible. Add a fourth person or remove the exclusion.

## Two ways to share

### 1. Private tickets (works offline, no hosting)

On the results page, click **Download all tickets (.zip)**, unzip it, and send each person only their own `.html` file.

- Each ticket is self-contained and works offline in a browser.
- **Do not send the ZIP to the group.** It contains every ticket.
- Some chat apps make HTML attachments awkward. If that happens, use links instead.

### 2. Private links (easiest for groups)

Host this folder on any static host, then open the hosted URL and do the draw there.

- Vercel Drop: drag the `secret-santa` folder onto the page, or upload `secret-santa.zip`.
- [Netlify Drop](https://app.netlify.com/drop): drag the `secret-santa` folder onto the page.
- GitHub Pages, Cloudflare Pages, or any HTTPS static host also work.
- After hosting, draw again on the hosted URL. Links generated from `file://` or `localhost` only work on your device.
- Send each person their own link. Do not open anyone else's.

No build step, server, accounts, or external dependencies are needed.

## Wishlists (optional)

Participants can add a wishlist before the draw without a backend:

1. Click **Create wishlist links**.
2. Send each person only their own link. It opens a short wishlist form.
3. They click **Create my private code** and send the code back to you.
4. Click **Import wishlist codes** and paste one or more codes.

The app stores each wishlist as a sealed code and does not display its contents. When you draw, the wishlist is sealed into the ticket of the person who draws that participant. It appears only when that person opens their ticket.

Wishlist links need the hosted URL (or the app files) to work for other people. Like the assignment links, links created on `file://` or `localhost` only work on your device. If someone doesn't want a wishlist, they can leave the form blank; the code still tells you they're done.

**Privacy limit:** because you run the draw and hold the codes, a determined organizer could decode a wishlist. The app prevents accidental spoilers, not a determined organizer.

## How the privacy works — and its limits

The draw happens in your browser. Each assignment is encrypted with AES-GCM and stored in its own link or ticket. The results page only renders the sealed links, never the plaintext mapping. Wishlists are stored as sealed codes, opened in memory when you draw, and sealed again into the matching ticket. The app does not display wishlists on the setup or results pages.

**The honest limit:** anyone who opens a person's link can see that person's match. Since you generate the links, you could deliberately open them all. The same goes for wishlist codes: because you run the draw and hold the codes, a determined organizer could decode them. This tool prevents accidental spoilers, not a determined organizer. For a draw no one can peek at, have a non-participant run it, or hand out the links without looking.

Tickets and links are self-contained: once sent, they keep working even if you start a new draw. Treat them like sealed envelopes.

## Files

- `index.html` — the app.
- `styles.css` — styles.
- `app.js` — draw, encryption, ticket generation, and UI logic.

## Browser support

Current Chrome, Edge, Firefox, and Safari. The page needs JavaScript and Web Crypto (`crypto.subtle`), which is available on `file://`, `localhost`, and HTTPS. Opening the page over plain HTTP on a LAN IP may disable drawing because browsers do not expose Web Crypto in insecure contexts.
