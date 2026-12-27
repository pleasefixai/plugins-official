# Contributing

Most changes to this catalog come from a sync that Pleasefix runs. You can also open a pull request by hand. Pleasefix reviews each pull request before it merges.

## The rules

- A change to a plugin raises its version, in the `version` field of the plugin's `plugin.json`. The new version must be higher than each released version of the plugin.
- To put a plugin in the app's "Recommended for you", set `"recommended": true` in its `ai.pleasefix.client` extension, with `"engines": ">=26.12.12b1"` or later, and raise its version. To take it out, remove the field and raise the version. The app reads it from the index, so no app release is needed.
- Do not delete a plugin folder. To remove a plugin, publish a new version that is withdrawn (`"withdrawn": true` in its `ai.pleasefix.client` extension).
- Do not add symbolic links, or files larger than 5 MB.
- Do not add secrets, such as tokens or client secrets.

The `check` workflow runs on each pull request and checks these rules.

## A row that runs a Python program

A row that runs a program with `uvx` names the program at a fixed version, and also pins every package the program brings, each as one `--with=<name>==<version>` argument before the program's name. A fixed version alone does not fix those packages: `uvx` resolves them again at each start, so a new release of any of them changes what runs on people's computers. Google Workspace does this. The `check` workflow does not check it, so the review does.

When you raise the program's version, resolve its packages again with the app's own settings (Python 3.12, uv's 7-day wait, pypdf exempt), and replace every pin:

```
echo 'workspace-mcp==2.3.0' > program.in
uv pip compile program.in --universal --python-version 3.12 --exclude-newer "7 days" --exclude-newer-package pypdf=false --no-header --no-annotate
```

Write each line it prints as one `--with=` argument, in the order it prints them, without the program's own line. Keep a condition that names Windows (`; sys_platform == 'win32'`). Leave out a line whose condition is `sys_platform == 'emscripten'`, and drop a condition that only rules out PyPy or emscripten: the app runs neither. Then scan the lines with osv-scanner, and start the program once.

## Publishing

Do not create tags by hand. When a pull request merges into `main`, the `publish` workflow does these steps:

1. It packs each plugin version that has no tag yet, uploads it to `plugins.pleasefix.ai`, and adds the tag `<name>@<version>`.
2. It generates the index, `marketplace.json`, uploads it, and adds the tag `index-<n>`.

To see what a publish would do, run the `publish` workflow by hand with `dry_run` set. It creates nothing.
