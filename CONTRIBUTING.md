# Contributing

Most changes to this catalog come from a sync that Pleasefix runs. You can also open a pull request by hand. Pleasefix reviews each pull request before it merges.

## The rules

- A change to a plugin raises its version, in the `version` field of the plugin's `plugin.json`. The new version must be higher than each released version of the plugin.
- Do not delete a plugin folder. To remove a plugin, publish a new version that is withdrawn (`"withdrawn": true` in its `ai.pleasefix.client` extension).
- Do not add symbolic links, or files larger than 5 MB.
- Do not add secrets, such as tokens or client secrets.

The `check` workflow runs on each pull request and checks these rules.

## An Inbox reader

A plugin can hold the reader that the Pleasefix Inbox reads its tool with, in `ai.pleasefix.client/inbox/`: `inbox.json` and `read.js`. It is the one kind of code that this catalog holds. The app runs `read.js` in a sealed worker, with no network and no files, and its calls reach only the tools that `inbox.json` names.

- `inbox.json` says the reader's contract (`inbox_contract`), and each tool that the reader calls with the arguments that it may send (`tools`). The app checks these tools against the vendor's own list before it calls one.
- A version that raises `inbox_contract` also raises the plugin's `engines` to the first app that knows the new contract. An older app then keeps the older version.
- A test or an example uses invented meetings and invented names only. This repository is public.

The `check` workflow checks that `read.js` parses and that `inbox.json` states its contract. It also runs the readers' tests in `tests/` (`node --test tests/*.test.mjs`): each test runs `read.js` against a fake of the vendor's server that answers with invented meetings. A change to a reader changes its test in the same pull request.

## Publishing

Do not create tags by hand. When a pull request merges into `main`, the `publish` workflow does these steps:

1. It packs each plugin version that has no tag yet, uploads it to `plugins.pleasefix.ai`, and adds the tag `<name>@<version>`.
2. It generates the index, `marketplace.json`, uploads it, and adds the tag `index-<n>`.

To see what a publish would do, run the `publish` workflow by hand with `dry_run` set. It creates nothing.
