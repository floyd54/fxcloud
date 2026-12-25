# Concept: search (filename and full-text)

Status: **proposed** 2026-12-22 - the field request is "a simple search
by file name, and if possible full-text search in the text files", in
the web app **and** in the Android app. This document is the plan;
implementation follows it.

## 1. Goal and non-goals

Goal: find files by name across everything the account can read, and
find text inside the plaintext text files, from both frontends with one
backend.

Non-goals (v1):

- **No search inside encrypted content.** E2EE means the server holds
  ciphertext it cannot read; a content search over it would require
  the server to have keys it must never have. The same boundary
  WebDAV already draws (ENCRYPTION.md 7). Plaintext files are searched;
  encrypted ones are not - and that is said out loud in the UI.
- **No matching of names stored encrypted at rest (N3).** The server
  cannot compare a name it cannot read. Phase 2 brings a client-side
  index (the clients hold the keys).
- No fuzzy matching, no stemming, no ranking machinery - and no regex
  in v1 (the plan for it is section 7: it ships as phase 2, on the
  same endpoint, with linear-time matching).
- No OCR or media transcription; no PDF text extraction (PDF keeps its
  native preview; the editor's text kinds are the searchable ones).
- No persistent index in v1: one walk per query, under caps. If the
  caps ever start truncating real collections, phase 3 adds an index
  for plaintext content (rebuilt on write).

## 2. What it builds on (current state)

- `readable_subtree(user_id, root)` walks everything readable below a
  root (src/db/file.rs) - the zip and the audit already use it. The
  roots are the same ones the root listing shows (own root, group
  roots, mounts).
- `extension_type(name)` (src/web/routes/files.rs) is the shared
  "is this a text file" predicate: the editor's list (`txt`, `md`,
  `csv`, `json`, `xml`, `yml`, `log`, ...). One predicate, one truth.
- The listing's row JSON (`{"entries": [...]}`) is the shape both
  frontends already parse (the web's `renderRows`, the app's
  `Row.from`). The search returns rows in exactly this shape.
- File contents are **blobs on disk, not database rows** - a content
  search reads files, which is why it needs caps.
- Auth: a live session plus the same live permission checks as every
  listing call (the search must not become a side channel).

## 3. The API

`GET /api/search?q=<term>` (signed-in user).

- `q`: trimmed, at least 2 characters (400 otherwise), at most 100.
- The walk: for each root the account can read, `readable_subtree` -
  one flat pass, entries deduplicated by id (a group folder can be
  reachable twice).
- **Name match**: case-insensitive substring on `name` (Rust
  `to_lowercase` on both sides - Unicode-aware, no SQL LIKE games).
- **Text match**: only for a row that is *not* encrypted, *not* a
  folder, has a text kind (`extension_type`) and is at most
  `TEXT_MAX_BYTES` (1 MiB). The blob is read and scanned
  case-insensitively.
- **Caps**, all constants in v1:
  - at most `TEXT_SCAN_MAX` files scanned per query (1000);
  - at most 3 seconds of wall clock for the whole query;
  - at most `RESULT_MAX` rows returned (200).
  When a cap is hit the response says `"truncated": true` - a partial
  answer is honest, a silent one is not.
- **Response**: `{"entries": [...], "truncated": bool}` where every
  entry is the listing's row plus:
  - `"match": "name" | "text"`
  - `"snippet": null | string` - for text matches, the first match
    with up to 80 characters on either side, cut on UTF-8 boundaries
    (never mid-codepoint).
- **Order**: name matches first, then text matches, each in walk order.
  No scoring - predictability beats cleverness here.

## 4. The web UI

- A search field in the toolbar (the icon-button family, a text input
  beside it), debounced 300 ms, searching from 2 characters.
- While a query is active the listing area becomes the **results
  view**: the same rows through the same renderer, plus the match kind
  as a small badge and the snippet as a second line under the name.
- Clicking a result runs the listing's own dispatch (folders open,
  files preview, office rows open the engine) - a search hit behaves
  like the file in its folder.
- Clearing the field, pressing Esc, or opening a folder returns to the
  normal listing. The query lives in memory only (decision 8).
- The empty state says the truth: "no matches" (and, for an account
  with encrypted rows, that encrypted content is not searched).

## 5. The Android UI

- A search pictogram in the file toolbar (the layout lesson: pictures,
  not words) opening a search screen: a field on top, the results as
  the app's usual rows (name, size, the snippet under it, the match
  badge), tap = preview, exactly like the listing.
- The app runs the same endpoint with the same caps; names decrypt
  client-side as they already do for listings. The N3 gap (encrypted
  names at rest) is the same as the server's - phase 2.

## 6. The honest boundary (E2EE, in the UI)

The result view says what it searched: plaintext names and plaintext
text. An encrypted file can still be *found by its name* (the name is
plaintext unless N3 is on), but its **contents are never read** - not
by the server, not by the search. This is not a limitation to hide
behind a settings page; it is one line under the results.

## 7. Regex search (the plan - phase 2, not v1)

Regex is the frequent ask. It fits the same endpoint and the same
caps, so it is a small phase, not a redesign.

- **Where**: the same walk, the same rows. `GET /api/search` gains
  `mode=regex` (default `substring`); `q` becomes the pattern for both
  the name and the content match. No second endpoint.
- **Flavor**: the Rust `regex` crate - the one new dependency this
  feature adds. It compiles a pattern to a finite automaton and
  matches in **linear time**: catastrophic backtracking is structurally
  impossible, so a hostile pattern cannot pin a server thread (the
  classic ReDoS does not exist in this design). The price is honest
  and documented: no backreferences and no lookaround - `(?=...)`,
  `(?!...)`, `\1` fail to compile, and the 400 carries the crate's own
  message.
- **Defaults**: unanchored (a pattern finds a substring unless it
  carries `^`/`$`), case-insensitive like the plain mode, and
  Unicode-aware (`\w`, `.`, classes follow the crate's Unicode mode).
- **Validation**: `q` at most 200 characters, compiled **before** the
  walk; an invalid pattern answers 400 with the compiler's message -
  the UI shows it under the field, never a silent fallback to
  substring.
- **Caps**: unchanged (1 MiB per file, 1000 files, 3 s, 200 results).
  Linear-time matching makes the per-file cost predictable; the caps
  bound the bytes.
- **Snippet**: the match's own span ±80 chars (`Match::start/end`) -
  a regex snippet shows what the pattern actually caught.
- **UI**: a small `.*` pill beside the field toggles the mode in both
  frontends; the state is always visible (the pill stays lit) and
  never inferred from the pattern's shape - a pattern that merely
  looks like a substring must not silently become one.

## 8. Decisions (summary)

1. One endpoint, the listing's row shape - both frontends reuse the
   renderer they already have.
2. Plaintext-only content search (section 6); the server never gets
   keys.
3. Name match = case-insensitive substring; no fuzzy matching in v1.
4. Text kinds = the editor's extension list (`extension_type`), one
   predicate.
5. Caps: 1 MiB per file, 1000 files scanned, 3 s, 200 results - and
   `"truncated"` says when they bit.
6. Snippet = first match ±80 chars, UTF-8 safe.
7. N3 (encrypted names at rest): not matched in v1; phase 3 is a
   client-side index (the clients hold the keys).
8. The query is view state, not URL state (v1) - no shareable search
   links yet.
9. The app gets a pictogram entry and the same endpoint/caps.
10. Order: name matches before text matches; no scoring.
11. Regex (section 7): the `regex` crate for linear-time matching,
    `mode=regex` on the same endpoint, compile-before-walk, errors
    surfaced verbatim.
12. The mode is explicit (a pill), never inferred from the pattern.

## 9. Testing

The suite (the fake engine pattern's sibling - HTTP against the real
server):

- a plaintext `.txt` containing a known word → found with
  `match: "text"` and a snippet that contains the word;
- a substring of a plaintext file's name → `match: "name"`;
- an encrypted file: its **content** word is not found (the boundary),
  its **name** is found;
- a text file over `TEXT_MAX_BYTES` → its content word is not found
  (the size cap);
- `q` shorter than 2 characters → 400;
- a folder id in the results behaves like a folder (the dispatch);
- **regex (phase 2):** a pattern no substring search would match
  (e.g. `^IMG_\d{4}` against names), an invalid pattern → 400 with
  the compiler's message, and the ReDoS shape `(a+)+$` against a long
  non-matching input completing inside the budget - the linear-time
  guarantee as a test, not a claim.

The app rides the API contract above; its UI is verified by hand (the
JVM vectors are crypto, not Compose).

## 10. Size: **M**

The endpoint (the walk, the scan, the caps) plus two frontends (the
web field and results view, the app search screen), six locales of
strings on each side, and the suite block. No migration; the regex
phase adds exactly one dependency (`regex`).

## 11. Phases

- **Phase 1 (this document):** the endpoint, the web UI, the app UI.
- **Phase 2 (section 7):** regex search - independent of the crypto
  work, so it can follow v1 directly.
- **Phase 3:** N3 names - the client-side index (the web and the app
  already hold the keys; the shape is a follow-up document), plus
  snippets wherever they fit.
- **Phase 4 (only if the caps bite in practice):** a plaintext content
  index rebuilt on write.

## 12. The encrypted search index (phase 3 plan)

The field's idea, and a good one: **build the index on the client,
store it server-side as an encrypted blob.** The server keeps
ciphertext it cannot read; the client holds the key and searches
locally. This closes the phase-3 gap (N3 names and encrypted content)
without the server ever seeing a key.

- **What is in it.** The plaintext of the searchable set - the same
  rule the server-side scan uses (text kinds, size-capped) - plus a
  row for every readable entry: id, name, parent, size, modified,
  is_dir. Raw text, not an inverted index: an inverted index would be
  smaller but would break regex (section 7 promises it), and at this
  scale the trade is free - measured on the box: 79 encrypted text
  files, **0.8 MB** of indexable text. Cap the blob at 16 MB and
  answer 413 with "too much text to index" above it (honest, not
  silent).
- **Where it lives.** A dedicated per-account blob, not a file-tree
  row: it must not count against quota, must not appear in listings,
  must not grow versions or land in the trash. `GET`/`PUT
  /api/search/index`, session-authenticated, stored under the data
  directory keyed by account.
- **Which key.** The account's root key - the same chain both
  clients already hold - with the index sealed under a dedicated
  child key wrapped under it (the 5.4 pattern: a rotation re-wraps
  the record without re-encrypting the blob). The root key already
  unlocks every file; the index adds no new secret.
- **Freshness: incremental.** Every write the client performs
  (upload, editor save, office save-back, rename, delete) updates its
  entry in the same flow - the client knows the change as it makes
  it. The server stamps each `PUT` with the tree's newest
  `modified_at` (it can read that) and `GET` returns the stamp; a
  client whose index is older than the tree rebuilds in the
  background. First build is seconds at this scale.
- **Who searches it.** The same account, merged with the walk: the
  server-side search answers what it can (fresh, plaintext) and the
  index answers the rest (encrypted, stamped), deduplicated by id.
  One query, two honest sources.
- **Shares.** An index is per-account over what *that* account can
  read: a sharee builds their own from their own keys. Duplicated
  storage across accounts is fine - it is their quota and their
  ciphertext.
- **Format.** Versioned (`fxidx1` header + the built_at stamp), the
  same bytes in web and app; the detailed layout is the phase-3 spec
  and grows with it.
- **Testing.** The suite pins the host half (PUT/GET, the stamp, the
  413, the session gate); the client half rides the crypto harness
  (a fixture index round-trips and a search over it finds a word the
  server cannot see).
