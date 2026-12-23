# Contributing

Most changes to this catalog come from a sync that Pleasefix runs. You can also open a pull request by hand. Pleasefix reviews each pull request before it merges.

## The rules

- A change to a plugin raises its version, in the `version` field of the plugin's `plugin.json`. The new version must be higher than each released version of the plugin.
- To put a plugin in the app's "Recommended for you", set `"recommended": true` in its `ai.pleasefix.client` extension, with `"engines": ">=26.12.12b1"` or later, and raise its version. To take it out, remove the field and raise the version. The app reads it from the index, so no app release is needed.
- Do not delete a plugin folder. To remove a plugin, publish a new version that is withdrawn (`"withdrawn": true` in its `ai.pleasefix.client` extension).
- Do not add symbolic links, or files larger than 5 MB.
- Do not add secrets, such as tokens or client secrets.

The `check` workflow runs on each pull request and checks these rules.

## An Inbox reader file

A plugin can say how the Pleasefix Inbox reads its tool through the tool's MCP server, in `ai.pleasefix.client/inbox/reader.yaml`. It is data, and nothing in it runs: the calls the app makes, how it splits each answer into records, the fields of a record, and how a record becomes an item. The language is `docs/inbox.md`, "A reader file", in `pleasefixai/platform`.

- When the vendor changes its tools (a tool's name, an argument, a tag, an attribute, a date's format, two fields merged into one), fix the file here and raise the plugin's version. Every app reads the new file within the hour, with no app release.
- `contract` is the version of the language. An app that does not know a file's `contract`, or that cannot read the whole file, reads with the copy it ships instead. A file never runs half read.
- Run `mise run catalog:check <this checkout>` in `pleasefixai/platform` before you open the pull request: it reads the file as the app does (rule `inbox-reader`). The `check` workflow of this repository does not read it.
- An example in a pull request uses invented meetings and invented names only. This repository is public.

## Publishing

Do not create tags by hand. When a pull request merges into `main`, the `publish` workflow does these steps:

1. It packs each plugin version that has no tag yet, uploads it to `plugins.pleasefix.ai`, and adds the tag `<name>@<version>`.
2. It generates the index, `marketplace.json`, uploads it, and adds the tag `index-<n>`.

To see what a publish would do, run the `publish` workflow by hand with `dry_run` set. It creates nothing.
