/**
 * The reader of Granola for the Pleasefix Inbox (inbox contract 1, `inbox.json`).
 *
 * Granola has no list of tasks, so a meeting is the Inbox's item: a meeting of
 * the read's window whose notes hold a summary. The app runs this file in a
 * sealed worker, with no network and no files, and calls `read(pf, input)`.
 * `pf.call("granola", tool, args)` reaches only the tools that `inbox.json`
 * names, with only the arguments that it names there, through the person's own
 * Granola connection. The app keeps the clock, the schedule, the store, Done,
 * and the log: this file only reads.
 *
 * `input`:
 * - `settings.counts`: `"attended"`, every meeting the person attended, or
 *   `"recorded"`, the meetings that they recorded.
 * - `since` and `now`: the read's window, ISO text in UTC. The search ends at
 *   `now`, so a meeting to come is never an item.
 * - `held`: each meeting that the app holds, as `{ref, updated_at}`.
 *
 * The answer:
 * - `items`: each meeting whose notes this read read, with a summary, as
 *   `{ref, title, when, updated_at, url, summary, people, more}`. `when` is ISO
 *   text in UTC. `people` are the other participants' names, and `more` is how
 *   many Granola left out.
 * - `kept`: the ref of each meeting that the search named, that the app holds,
 *   and that this read did not read again with a summary. The app keeps the
 *   item that it holds. A meeting that the app does not hold and that this
 *   read did not read is in neither list: the next read reads it.
 * - `meetings`: how many meetings the search named.
 * - `skipped` and `reason`: how many meetings the read left out because their
 *   notes hold no summary, though the search says that they do, and why
 *   (`no_summary`); `""` for none.
 *
 * **What a read asks.** One search, every page of it (`search_meetings`). Then
 * the notes (`get_meetings`) of the meetings alone that the app does not hold,
 * or whose notes changed since (`updated_at`), so a quiet read is one call.
 * Granola answers at most 2 searches and 5 reads at once for a whole account,
 * which the person's agents share, so a read makes one call at a time.
 *
 * **A doubtful answer throws.** The app closes what a read no longer lists, so
 * an answer that this reader does not understand whole throws an `Error`,
 * never a short or an empty list. Granola writes its answers for a model: text
 * with XML-like tags, whose shape nobody promises and whose words the
 * participants of a meeting wrote. So this reader takes only the shape that it
 * knows (measured on 11 December 2026). No XML parser reads it: nothing says
 * that a title or a summary is escaped for one. The error's message is a short
 * code, never a word of an answer:
 * - `unknown_shape`: a tag or an attribute that this reader needs is missing,
 *   or the meetings listed are not as many as the answer says.
 * - `cut_short`: the answer does not end where Granola ends it.
 * - `incomplete`: Granola says that the list is not whole, and gives no next
 *   page.
 * - `too_many_pages`: the search did not end in `MAX_PAGES` pages.
 * - `meeting_missing/<why>`: the search named a meeting, and a read of that
 *   meeting alone did not give its notes. `<why>` is `left_out` (the answer did
 *   not hold it), `block_cut` (its block does not end), `no_summary_tag` or
 *   `no_time`.
 * - `call_failed`: a call had no answer. The app knows why, and says it.
 */

const GRANOLA = "granola"
const SEARCH = "search_meetings"
const READ = "get_meetings"
// Granola's most meetings on a search page, and the pages that one read follows.
const PAGE = 100
const MAX_PAGES = 10
// The meetings that one read asks the notes of at once. Granola takes 10, and
// leaves out what passes its size, which is 3 to 6 meetings.
const AT_ONCE = 4
// A read starts no call for notes after this many milliseconds: the app ends a
// read at 120 seconds, and one call may take 60. The meetings left are read at
// the next read, and until then a meeting that the app holds keeps its item.
const NOTES_MS = 50_000
// The participants that a meeting names.
const PEOPLE_MOST = 20
// Why a read left a meeting out: its notes hold no summary, though the search
// says that they do; or the answer did not hold the meeting at all.
const NO_SUMMARY = "no_summary"
const LEFT_OUT = "left_out"
// What a search's `completion_status` says when the list is whole, and when
// the next page follows. Any other word is an incomplete list.
const WHOLE = "exhausted"
const MORE = "more_available"
const MEETINGS = "<meetings_data"
const MEETINGS_END = "</meetings_data>"
// One attribute of a tag that is a line of its own. The value ends at the
// quote before the next attribute or the line's end, so a quote inside a
// title, which Granola may not escape, stays in the title.
const ATTRIBUTE = /\s+(\w+)="(.*?)"(?=\s+\w+="|\s*\/?>$)/y
const TAG_NAME = /^<\w+/
const PEOPLE = /^<known_participants\b([^>\n]*)>(.*?)<\/known_participants>/ms
const SUMMARY = /^<summary\b([^>\n]*?)(?:\/>|>(.*)<\/summary>)/ms
const ME = /^<connected_user_email>(.*?)<\/connected_user_email>/m
const MEETING_END = /^<\/meeting>/m
// The list of the meetings that a read left out for its size.
const OMITTED = /^<omitted_meetings\b(?:[^>]*\/>|.*?<\/omitted_meetings>)/gms
const LEFT_OUT_COUNT = /\bomitted="(\d+)"/
// One participant: a name, with the address in brackets when there is one.
const PERSON = /\s*(.+?)(?:\s*\(([^()\s]+@[^()\s]+)\))?\s*(?:,|$)/g
const CREATOR = /\s*\(note creator\).*$/
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/
const ENTITY = /&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g
const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

async function read(pf, input) {
    const held = new Map(input.held.map((meeting) => [meeting.ref, meeting.updated_at]))
    const named = await search(pf, input)
    const reading = { items: new Map(), skipped: 0, reason: "", until: Date.now() + NOTES_MS }
    await readNotes(pf, due(named, held), reading)
    return {
        items: named.filter((meeting) => reading.items.has(meeting.id)).map((meeting) => reading.items.get(meeting.id)),
        kept: named.filter((meeting) => !reading.items.has(meeting.id) && held.has(meeting.id)).map((meeting) => meeting.id),
        meetings: named.length,
        skipped: reading.skipped,
        reason: reading.reason
    }
}

function failure(code) {
    return new Error(code)
}

/** Every meeting that the settings count, page by page, once each. */
async function search(pf, input) {
    const asked = searchArguments(input)
    const found = new Map()
    let cursor = null
    for (let page = 0; page < MAX_PAGES; page += 1) {
        const turn = cursor === null ? {} : { cursor }
        const answer = pageOf(await callText(pf, SEARCH, { ...asked, ...turn }))
        answer.meetings.forEach((meeting) => found.set(meeting.id, meeting))
        cursor = answer.cursor
        if (cursor === null) return wholeList(found, answer.total)
    }
    throw failure("too_many_pages")
}

function wholeList(found, total) {
    if (total > 0 && found.size === 0) throw failure("incomplete")
    return [...found.values()]
}

function searchArguments(input) {
    const only = input.settings.counts === "attended" ? "attended_only" : "captured_by_me_only"
    return {
        from_date: input.since,
        to_date: input.now,
        [only]: true,
        limit: PAGE,
        max_participants: 0
    }
}

function readArguments(ids) {
    return { meeting_ids: ids, attachments: "none", max_participants: PEOPLE_MOST }
}

/** One tool's answer, as its text. */
async function callText(pf, tool, args) {
    const answer = await pf.call(GRANOLA, tool, args)
    const text = answer?.outcome === "done" ? answer.result?.text : undefined
    if (typeof text !== "string") throw failure("call_failed")
    return text
}

/** The meetings whose notes a read must ask for: ready, and not held as they
 * stand now. */
function due(named, held) {
    return named.filter((meeting) => meeting.ready && held.get(meeting.id) !== meeting.updatedAt)
}

/** The notes of these meetings, a few at once, until `NOTES_MS`. One that an
 * answer leaves out, as Granola does past a size, is asked for alone; one
 * missing even so fails the read, because its notes may be there. */
async function readNotes(pf, meetings, reading) {
    for (let start = 0; start < meetings.length && Date.now() < reading.until; start += AT_ONCE) {
        const missed = await readGroup(pf, meetings.slice(start, start + AT_ONCE), reading)
        for (const [meeting] of missed) await readAlone(pf, meeting, reading)
    }
}

async function readAlone(pf, meeting, reading) {
    const missed = await readGroup(pf, [meeting], reading)
    if (missed.length > 0) throw failure(`meeting_missing/${missed[0][1]}`)
}

/** Keep the notes of these meetings, from one call: the meetings that its
 * answer left out, each with why. */
async function readGroup(pf, meetings, reading) {
    const ids = meetings.map((meeting) => meeting.id)
    const answer = notesOf(await callText(pf, READ, readArguments(ids)), ids)
    meetings.forEach((meeting) => keepNotes(meeting, answer.notes.get(meeting.id), reading))
    return meetings
        .filter((meeting) => !answer.notes.has(meeting.id))
        .map((meeting) => [meeting, answer.unread.get(meeting.id) ?? LEFT_OUT])
}

/** One meeting's notes as an item, or counted when they hold no summary. */
function keepNotes(meeting, notes, reading) {
    if (notes === undefined) return
    if (notes.summary) {
        reading.items.set(meeting.id, { ...notes, updated_at: meeting.updatedAt })
        return
    }
    reading.skipped += 1
    reading.reason = NO_SUMMARY
}

/** One answer of `search_meetings`: its meetings, the next page's cursor
 * (`null` on the last), and how many meetings Granola says the whole search
 * has. */
function pageOf(text) {
    const { head, opening, lines } = meetingsOf(text)
    const paging = head.find((line) => line.startsWith("<pagination "))
    if (paging === undefined) throw failure("unknown_shape")
    const pages = attributes(paging)
    const meetings = lines.filter((line) => line.startsWith("<meeting ")).map(namedOf)
    if (meetings.length !== count(opening.get("count"))) throw failure("unknown_shape")
    return { meetings, cursor: cursorOf(pages), total: count(pages.get("total_count")) }
}

/** The meetings of `asked` that one answer of `get_meetings` holds whole
 * (`notes`), and why each other block that it holds for a meeting asked for
 * does not read (`unread`), by id. A meeting in neither, the answer left
 * out. */
function notesOf(text, asked) {
    const { head, lines } = meetingsOf(text.replace(OMITTED, ""))
    const me = ME.exec(head.join("\n"))
    const starts = startsOf(lines, asked)
    const notes = new Map()
    const unread = new Map()
    starts.forEach((start, index) => {
        const end = index + 1 < starts.length ? starts[index + 1] : lines.length
        const [id, found] = blockOf(lines.slice(start, end), me === null ? "" : me[1])
        if (typeof found === "string") unread.set(id, found)
        else notes.set(id, found)
    })
    return { notes, unread }
}

/** The lines before the meetings, the attributes of the tag that opens them,
 * and the lines between that tag and the one that closes them. */
function meetingsOf(text) {
    const lines = text.trim().split("\n")
    const start = lines.findIndex((line) => line.startsWith(MEETINGS))
    if (start === -1) throw failure("unknown_shape")
    const whole = lines.slice(start).join("\n")
    if (!whole.includes(MEETINGS_END)) throw failure("cut_short")
    const inner = whole.slice(0, whole.lastIndexOf(MEETINGS_END))
    const close = inner.indexOf(">")
    const opening = close === -1 ? inner : inner.slice(0, close)
    const inside = close === -1 ? "" : inner.slice(close + 1)
    return { head: lines.slice(0, start), opening: attributes(`${opening}>`), lines: inside.split("\n") }
}

/** The attributes of a tag that is the whole of its line. */
function attributes(tag) {
    const named = TAG_NAME.exec(tag)
    let at = named === null ? tag.length : named[0].length
    const found = new Map()
    for (;;) {
        ATTRIBUTE.lastIndex = at
        const match = ATTRIBUTE.exec(tag)
        if (match === null) break
        found.set(match[1], unescapeHtml(match[2]))
        at = ATTRIBUTE.lastIndex
    }
    const rest = tag.slice(at).trim()
    if (rest !== ">" && rest !== "/>") throw failure("unknown_shape")
    return found
}

function count(value) {
    if (value === undefined || !/^\d+$/.test(value)) throw failure("unknown_shape")
    return Number(value)
}

/** The next page's cursor, `null` when Granola says that the list is whole. */
function cursorOf(pages) {
    const hasMore = pages.get("has_more")
    const status = pages.get("completion_status")
    if (hasMore === "false" && status === WHOLE) return null
    const cursor = pages.get("next_cursor")
    if (hasMore !== "true" || status !== MORE || !cursor) throw failure("incomplete")
    return cursor
}

/** One meeting as a search names it. `updatedAt` is when its notes last
 * changed, in Granola's own spelling; `ready` is whether they hold a
 * summary. */
function namedOf(line) {
    const meeting = attributes(line)
    if (!meeting.get("id") || !meeting.get("updated_at")) throw failure("unknown_shape")
    return { id: meeting.get("id"), updatedAt: meeting.get("updated_at"), ready: !meeting.has("summary_status") }
}

/** Where each meeting's block starts: only a meeting that was asked for, so a
 * line of somebody's notes never opens one. */
function startsOf(lines, asked) {
    const opened = asked.map((id) => `<meeting id="${id}"`)
    return lines.flatMap((line, at) =>
        opened.some((opening) => line.startsWith(opening)) && !line.endsWith("/>") ? [at] : []
    )
}

/** One meeting's id, and its notes, or why its block does not read:
 * `block_cut`, `no_summary_tag` or `no_time`. */
function blockOf(block, me) {
    const meeting = attributes(block[0])
    const id = meeting.get("id")
    const body = block.slice(1).join("\n")
    const summary = SUMMARY.exec(body)
    const at = momentOf(meeting.get("meeting_at") ?? "")
    if (!MEETING_END.test(body)) return [id, "block_cut"]
    if (summary === null) return [id, "no_summary_tag"]
    if (at === null) return [id, "no_time"]
    const people = PEOPLE.exec(body)
    const leftOut = people === null ? null : LEFT_OUT_COUNT.exec(people[1])
    return [
        id,
        {
            ref: id,
            title: (meeting.get("title") ?? "").trim(),
            when: at,
            url: linkOf(meeting.get("url") ?? ""),
            summary: summary[1].includes("status=") ? "" : (summary[2] ?? "").trim(),
            people: people === null ? [] : othersOf(people[2], me),
            more: leftOut === null ? 0 : Number(leftOut[1])
        }
    ]
}

/** A moment as ISO text in UTC, or `null` when it does not read as one, or
 * names no offset. */
function momentOf(value) {
    if (!MOMENT.test(value)) return null
    const time = Date.parse(value)
    return Number.isNaN(time) ? null : new Date(time).toISOString()
}

/** A meeting's address in Granola, with no query; `""` for any other. */
function linkOf(url) {
    let parts
    try {
        parts = new URL(url)
    } catch {
        return ""
    }
    if (parts.protocol !== "https:" || !`.${parts.hostname}`.endsWith(".granola.ai")) return ""
    return `https://${parts.hostname}${parts.pathname}`
}

/** The names of a meeting's participants but the person's own: a name, or the
 * address where there is no name. */
function othersOf(participants, me) {
    const names = []
    const collapsed = participants.trim().split(/\s+/).join(" ")
    for (const person of collapsed.matchAll(PERSON)) {
        const name = unescapeHtml(person[1]).replace(CREATOR, "").trim()
        const mine = me !== "" && [(person[2] ?? "").toLowerCase(), name.toLowerCase()].includes(me.toLowerCase())
        if (name && !mine && !names.includes(name)) names.push(name)
    }
    return names
}

/** HTML's character references, as Granola writes them in an attribute or a
 * name: the numeric ones and the five of XML, and `&nbsp;`. Any other stays
 * as it is written. */
function unescapeHtml(text) {
    return text.replace(ENTITY, (whole, name) => {
        if (!name.startsWith("#")) return Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : whole
        const point = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
        return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole
    })
}
