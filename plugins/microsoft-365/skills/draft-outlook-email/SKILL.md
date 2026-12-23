---
name: draft-outlook-email
description: Draft an Outlook email, new or reply, and leave it in Drafts for the user to send. Also builds a link that opens an existing draft ready to send.
---

# Draft an Outlook email

Leave a finished email in Drafts and hand back one link that opens it with a Send button. The user reviews it and sends it. Create every email with `create-draft-email`, `create-reply-draft` or `create-reply-all-draft`.

## 0. Use the firm's email skill first

The firm's own skills win over this one. Before you write, look at the skills named in your context for one about email, an Outlook draft or a signature, for example `write-outlook-draft` or `email-signature`. When none is named, call `find_skills` with `email` and with `signature`.

When the firm has such a skill, load it and follow it. Its rules on font, signature, tone and format replace the rules of this skill. Use this skill only for the steps that it does not cover, such as the tool calls and the compose link.

Done when you know which skills you follow.

## 1. Find the recipient

Look up every address in the directory. Call `list-users` with `search: "\"displayName:<full name>\""` and the header `ConsistencyLevel: eventual`. The inner quotes are KQL syntax, and Graph refuses the search without that header. A request takes `$search` or `$filter`, not both.

Several people can share a first name, and guests appear as `#EXT#` accounts. Match on the full name. When more than one person matches, ask the user which one.

Done when each recipient has one address from the directory, or an address the user typed.

## 2. Write the email

Write in the user's register, and name the real thing the email is about. When the user refers to something by description ("the report he sent"), find it and read it first. When two things could be meant, write for the likelier one and say which you picked.

Sign the way the firm's skill says. When no firm skill covers the signature, sign with the user's first name. Graph cannot add the user's Outlook signature: only the Outlook client adds it.

## 3. Create the draft

**A new email:** call `create-draft-email` with `body.contentType: "html"` and one `<p>` per paragraph. Plain text loses its line breaks.

**A reply:** call `create-reply-all-draft` or `create-reply-draft` on the message being answered, with no `Comment`, because `Comment` flattens line breaks. Then call `update-mail-message` with your text placed right after `<body dir="ltr">`, followed by the quoted history that Graph returned. The server takes a request of up to 1 MB. If it answers that the request is too large, keep less of the quoted history and call `update-mail-message` again.

**A reply when the Microsoft 365 tools do not work:** use this only when those tools are not connected, or a call answers that they cannot be reached. When the mail you answer is an item of the Pleasefix Inbox and the `inbox_act` tool is listed, call `inbox_act` with `act: "draft"`, the item's `item_id` (from `list_inbox` or `read_inbox_item`), and your words as plain text in `text`, one line per line, with no HTML and no quoted history. Pleasefix writes them as the mail's reply draft in the user's Outlook, through its own Outlook connection. The user sees the draft in Outlook and in the reply box of the Inbox. This path gives no draft `id`, so skip step 4, and in the report say that the draft is in Drafts and in the Inbox.

**Font:** when the firm's skill says nothing about the font, wrap the whole message in `<div style="font-family:Aptos, Calibri, sans-serif; font-size:12pt; color:#000000">…</div>`. Graph does not apply the user's Outlook default font, so without the wrapper the client picks one. When the firm's skill says to add no font styling, add no wrapper.

**Accents and dashes:** pass them as `\uXXXX` escapes. A raw `é` in the tool input has failed to parse. If it fails, create the draft in ASCII, then call `update-mail-message` with the escaped body.

**Files:** attach each one with the `outlook-attachments` skill.

Done when the draft exists and you hold its `id`.

## 4. Build the compose link

The `webLink` that Graph returns opens the draft in reading view, with Reply and Forward and no Send. Build the compose link from the draft's `id`:

```
https://outlook.office365.com/mail/deeplink/compose/<id>
```

The `id` is already URL-safe. Write a trailing `=` as `%3D`.

On macOS, no `ms-outlook://` link opens one draft: that form works on iOS and Android only. Tell a Mac user that the draft is also in Drafts in the Outlook desktop app.

## Report

Say that the draft is saved and not sent. Then give the compose link, each recipient with the address used, the subject, and the body quoted so it reads in the chat. If you inferred what the email is about, say what from.
