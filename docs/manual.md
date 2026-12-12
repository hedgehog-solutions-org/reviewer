# Reviewer: the manual

## Opening a folder

A book is a folder that holds the scans and a transcript named `t.json`:

```
1946 births/
  120645240_00316.jpeg
  120645240_00317.jpeg
  ...
  t.json
```

Press **Open folder…** and choose such a folder, or drag the folder from Finder onto
the window. To review several books in one sitting,
choose a folder that contains such folders at any depth; each folder with a transcript
is one book, and you move between them in the book list.

A transcript that is being worked on is named `t.json`. One that belongs to a published
collection is named after the `id` inside it, `<id>.json`, and opens the same way. A
folder holds one transcript; with both in it, `t.json` is the one opened. The scans are
optional: a book opens without them.

- Folders you have opened are listed in the **Recent** sidebar, the last ten, newest
  first. Click one to open it again. ✕ (shown when the pointer is over an entry) takes it
  off the list and does not touch the folder. A folder that no longer exists is greyed.
- Opening a folder again brings you back to the book and the record you were on.
- **← Folders** in the header of the review screen goes back to this screen.
- **Settings**, at the bottom right, has the **theme** under Appearance (Light, Dark, or
  System, which follows the computer's setting), the **language** of the interface
  (English or Ukrainian; until you choose, it follows the computer's language), and the
  **repositories** the app knows (see
  [The repositories, and the address beside each](#the-repositories-and-the-address-beside-each)).
  A theme or a language takes effect as soon as you choose it. The version is at the
  bottom left, with the highest version of the spec this version of the app reads, and,
  when there is a newer version of the app, a link to it (see [Updating](#updating)).
- The window is small on this screen and grows to nearly the whole screen when a folder is
  opened.

## Reviewing

Text is black when the transcriber was sure of it. Doubt is marked inside the text of
`t.json` and shown in colour:

| In `t.json` | Meaning | On screen |
|---|---|---|
| `__Слабко__` | uncertain reading | yellow |
| `~~Сират~~` | barely legible, the text is a guess | red, struck through |
| `[unreadable]` | nothing could be read | red |

Click any value and type to correct it. Enter, or leaving the field, saves; Esc cancels.

| Action | Button | Keys |
|---|---|---|
| Next / previous issue | ▼ ▲ | Alt+↓ / Alt+↑, or F7 / Shift+F7 |
| Dismiss: the reading is right, remove the mark | the tick | ⌘D (Ctrl+D) |
| Next record not reviewed yet (a book from a repository) | | Alt+N |
| Mark the selected text as uncertain | the question mark | ⌘U (Ctrl+U on Windows) |
| Mark the selected text as a guess from a few strokes | the wave | ⌘G (Ctrl+G) |
| Insert `[unreadable]` at the caret, or in place of the selected text | the crossed eye | ⌘R (Ctrl+R) |
| Pull / open Push (a book from a repository) | ↓ ↑ in the top bar | ⌘P / ⌘K (Ctrl+P / Ctrl+K) |
| Find a text in the book | | ⌘F (Ctrl+F) |
| Previous / next scan of the current record | 1 2 | Ctrl+← / Ctrl+→, or Alt+1, Alt+2 |
| Zoom the scan in / out | | Ctrl+Plus / Ctrl+Minus |
| Fit the scan to the pane | | Ctrl+0, or a double click on the scan |

Alt+N goes to the next record that no moderator has
accepted yet, after the one you are on, and round to the start of the book; see
[Not reviewed and accepted](#not-reviewed-and-accepted).

On a Mac, Cmd works in place of Ctrl for the scan keys, and is the one to use where
macOS keeps Ctrl+← / Ctrl+→ for switching desktops. Cmd+← / Cmd+→ therefore do not jump
to the start or end of the line while you type in a value.

Each record has a **Done** checkbox in its upper right corner. Tick it when the record is
checked against the scan: the card turns grey and the list moves down to the next record.
Unticking brings it back. A done record can still be edited.

- `[unreadable]` cannot be dismissed. Jumping to it selects it, so typing replaces it
  with the reading; or delete it.
- Dismissing keeps you on the same record; ▼ then moves to the issue after the dismissed one.
- After the last issue of a book, ▼ moves on to the next book that has issues.
- Drag the line between the scan and the transcript to give either more room; a double
  click on it sets half and half. The app remembers where you left it.
- Scan: the wheel zooms, dragging pans, a double click fits the page to the pane. The
  scan keys work while you are typing in a value too.
- Going back to the folders or closing the window saves the value you are editing. If
  it cannot be saved (the file changed on disk, for instance), the app asks whether to
  go back to the edit or discard it.
- A book is shown part by part (births, marriages, deaths; or its one part), each under
  a heading with the part's title, its place and years when the part has its own, and
  how many of its records are ticked as done («5 / 182»). The heading of the part you are
  in stays at the top while its records scroll under it, so that you always see which part
  it is and can fold it; a part that is folded, or that you have scrolled past, does not
  stick, and headings never pile up.
- Parts are folded when a book is opened: only the headings show. Click a heading (or
  press Enter on it) to unfold or fold its records. A part also unfolds by itself when
  you land in it: ▼ / ▲ to an issue, the next record after a Done tick, or the place
  where you stopped last time. A book with a single part opens unfolded.
- **⌘F** (Ctrl+F) finds a text in the book that is open, as a browser finds one in a page. A
  bar opens above the transcript with the caret in it; type, and every place the text stands
  is drawn in violet, the one you are at in a stronger violet, with «3 of 17» beside the
  field. It looks in every value of every record (the number and the date too), in folded
  parts as well, whatever the case of the letters, and reads a value as it is shown: through
  a coloured word, not by its `__` or `~~`. The search starts from the record you are on.
  Enter or ▼ goes to the next place and Shift+Enter or ▲ to the previous one, round the book;
  while the bar is open ⌘G and ⇧⌘G do the same from anywhere on the page (with the bar closed
  ⌘G marks a guess, as before). Going to a place selects its record, shows its scan and unfolds
  its part. Esc or ✕ closes the bar and leaves the place selected in its value, so that
  typing replaces it. Text selected when you press ⌘F is what is looked for; otherwise the
  bar keeps the text of the last search. The other books of the folder and the texts of
  the dialogs are not searched. Where the system's web view is older than Safari 17.2 (an
  older macOS), the places are counted and gone to but not drawn.
- **Draft / Done** beside a part's heading is the status of that part, written to
  `t.json` as the part's `status`. A new transcript is a draft; set Done when every
  record of the part is checked. A book whose parts are all done has a ✓ in the book
  list. It is your statement, not a count: the tool does not change it when you tick
  records.
- The panel's first row has the **book select**, where you move to another book, and the
  gear of **Book details** beside it. Its second row shows how many records of the book are ticked
  as done out of all of them («12 / 47 done», green when the book is finished), with ▲ ▼
  for the issues and the four marking buttons, each an icon whose tooltip says what it does and
  its key. The book select lists every book with its done count and its issues.

## Working with a repository

A repository is a shared collection of transcripts on the internet. Anyone can find a book
there, find a record in it by a name, and download it; people who sign in can publish their
own books, correct them, add records and suggest corrections to any book; the repository's
moderators review what was written. The app knows one repository from the start, the
Hedgehog Solutions Repository, and you can add others. While it knows only that one, its
name is not shown anywhere.

Your scans never leave your computer. A repository keeps only transcripts.

### Not reviewed and accepted

A repository reviews a book piece by piece, not as a whole. Each record is reviewed on its
own, and so is each part's Draft / Done and the book's description (its title, place,
years, archive, authors and the rest of its details, with the parts' titles and fields).
Each of these is in one of three states:

- **not reviewed**: it is in the book and anyone can read and download it, but no moderator
  has looked at it yet. It has an **author**, the person who wrote this text. Everything a
  book has when it is published is not reviewed, its publisher the author; so is every
  record someone adds later.
- **accepted**: a moderator has read it and accepted it, or approved a correction of it. It
  stays accepted for good.
- **rejected** (records only): a moderator refused it, with a note saying why. It leaves
  the book: nobody downloads it, and only its author sees it, to rework it.

Only the repository's moderators decide; the app shows what they decided. A part marked
Draft needs no review: only a Done waits for a moderator, since Done says someone checked
every record of the part.

### What goes in at once, and what is a suggestion

When you push, each of your changes goes one of two ways. The commit dialog does not say
which; the line after the push does:

- **At once**: a change of something you wrote that is still not reviewed (a record
  you published or added, your own book's description, your own part's Done set back to
  Draft), a record you add, and a rework of a record of yours a moderator rejected. The
  repository's text changes at once; the item stays not reviewed, you its author.
- **As a suggestion**: a change of anything already accepted, or of
  anything someone else wrote. The repository keeps its text until a moderator approves
  your suggestion; your copy keeps your version meanwhile.

So a book you have just published is yours to correct freely: every record of it goes in at
once, record by record, until a moderator accepts that record. From then on your change of
it is a suggestion like anyone's. If a moderator accepts a record just as you push a change
of it, nothing is lost: the change is taken as a suggestion instead, and the line after the
push says so.

A moved record of yours that is not reviewed yet goes in at once with its new place, within
its part or to another. Anything else cannot be moved by a push: the commit dialog shows
the move as not sent («only its author can move a record that is not reviewed; the order
stays here») and **Undo** puts the record back. If its content changed too, that content is
sent as a suggestion all the same.

A record a moderator rejected belongs to its author: nobody else can change it, directly or
by a suggestion.

### Finding and downloading a book

On the home screen, press **Find a book or a record…**, and choose the repository at the
top. With **Books**, type part of a title, a place or a description: the list follows as
you type, newest first, with **Load more** at the bottom when there is more. Each book
shows its place and years, its archive reference, how many records it has, how many of
them are accepted («38 / 121 accepted»), and who published it.

Press **Download…** beside a book and choose a folder: an empty one, or the folder that
already holds this book's scans. The transcript is written there under the book's own name
(`<id>.json`), and the folder opens. If you have the scans, put them in that folder; the
book works without them too. A book that is already in one of your recent folders also
has **Open**, which opens it there.

The app refuses a folder that already holds a book, or another book's `.repository.json`
or `.publishing.json`. It also refuses a folder with book folders inside it («this folder
holds other books; choose an empty folder inside it») and a folder inside another book's
folder («this folder is inside another book's folder»): either way two books would become
one.

### Finding a record

With **Records**, type a name, or a few words of one, «Бугай Марія»: the app lists the
records of every book of the repository whose values hold every word you typed, each word
the start of a word there. The records are grouped by book, each with its number, date
and type (none for «other»), its line (date, what was done, who wrote it), and the values the search found, the matching words marked; a
record no moderator has accepted yet says **not reviewed**. **Download…** beside a record
downloads its book and opens it at that record; **Open** does the same for a book already
in one of your recent folders. A search shows at most 200 records: past them, the list says
to narrow the search.

What matches is the spelling, not the form of a name. Old and new spellings, and the letters
that sound or look alike, are the same to the search: «Сергій» finds «Сергей», and «Иван»
finds «Іванъ» and «Йван». Case, apostrophes («Мар'ян» and «Марян») and the doubt marks
(«Хлиборо__б__» is found as «хлибороб») make no difference either. Different forms of one
name stay apart: «Марья» does not find «Мария», and «Микола» does not find «Николай». Try
each form you know.

Only the values of the records are searched: not their numbers or dates, not the book's
title or place, and not suggestions. A record added or changed in the repository is found a
few minutes later, once the repository has indexed it.

### The repositories, and the address beside each

**Settings** at the bottom of the home screen lists, under Repositories, the repositories
the app knows.
To add one, type its address (`https://…`) and press **Add**. A repository chooses its own
name, so its address is shown beside the name: it is the address, not the name, that tells
you which repository you are dealing with. Check it when you add one, and whenever two
repositories have similar names. **Remove** takes an added repository off the list; books
downloaded from it stay on your disk but cannot be pulled or pushed until you add it again.
The built-in repository cannot be removed.

### Messages from repositories

The admin of a repository of protocol 1.1 may send a message to everyone who uses it
(maintenance, a change of rules, news). The app reads them from every repository it knows, signed
in or not, when it starts, and again on a pull and when you add a repository or sign in to one; a
repository that is offline, or does not answer, is passed over without a word. A repository of 1.0
has none.

The **bell** on the home screen, beside the GitHub button, opens them, newest first, each with the
repository's name, the date, who sent it, its title and its text, which is plain text (its line
breaks are kept, nothing in it is ever treated as markup). A dot on the bell says there are
messages you have not seen, and its tip says how many. Opening the list counts them seen, though
they stay marked **New** until you close it. With no message the bell is still there, without a
dot, and the list says there are none. In the review top bar the bell is there only once there is a
message to read, so that the bar stays free of an icon that has nothing to open.

A message the admin marked **Important** opens the list by itself, once, when it arrives: not over
another dialog, and not while you are typing in a record, but at the next quiet moment. Which
messages you have seen is kept on this computer, in `settings.json`, for each repository.

### Signing in

Reading needs no account. Publishing and sending changes do: press **Sign in** beside a
repository, or simply press Push or Publish, and the app asks when it needs to. There is
no password. Type your e-mail address and press **Send code**; the repository mails you a
six-digit code, which you type under **Code from the e-mail**. A code works for ten
minutes, and a repository mails at most a few codes an hour to one address. **Send a new
code** asks for another; **Use another address** goes back.

A repository of protocol 1.1 has **rules**, a page of its own that **Rules** (beside its name in
the sign-in and in Settings) opens in your browser. Reviewer asks everyone to tick **I have
read the rules of … and accept them** before every sign-in. The repository records when you
explicitly confirm the rules. It rejects a sign-in without confirmation unless your account
already has the moderator or admin role, but Reviewer still asks for the tick each time and
never remembers it. A repository of 1.0 has no rules page, no link and no box.

The first time you sign in to a repository it asks two things more:

- **Your name, as others will see it**: it is shown with everything you write, suggest and
  decide, and your e-mail address stands beside it.
- Your agreement, by ticking the box, to what the repository does with your name and
  address (see [What is sent, and what never is](#what-is-sent-and-what-never-is)).

After that the list says **Signed in as** your name, with your role: **contributor**, or
**moderator** or **admin** if the repository has made you one. A session ends by itself
a fixed time after you signed in, however much you use it (a week, at the Hedgehog Solutions
Repository); the app then asks you to sign in again, which is normal. **Sign out** ends it
at once. If the repository cannot be reached at that moment, you are signed out on this
computer, and the app says that the session there will end by itself.

Signed out, your book stays yours: what you wrote is still your own on this computer, and
nothing of it is taken out. You only cannot push until you sign in again.

When someone else signs in on the same computer with another account, no text goes under two
names: everything changed in a book while you were the one signed in, sent or not, stays
yours. The commit dialog shows it as **Not sent: made under another account on this
computer**, and it goes when you sign in again; the other account may undo it, and what it
changes further is its own. So is everything it changes from its first edit on, even before
it pulls: its push sends that under its own name. An edit of the book's description stays
yours as long as it says what you changed, whatever a pull brings to the rest of the
description.

### The bar of a book from a repository

When the open book belongs to a repository, the top of the review screen shows:

- the repository's name (when the app knows more than one);
- **↓** with a number, in blue: records changed in the repository since your last pull;
- **↑** with a number, in amber: your changes that a push would send. Each number is shown
  only when it is above 0; point at it for the full sentence. A change that cannot be sent
  as it is, or one already sent, is not counted;
- four icon buttons, each with its words and its key in its tooltip: the speech bubble,
  **Discussion**, which opens [the book's discussion](#the-books-discussion), with the number of
  comments beside it and a dot while some are new to you; the document icon,
  **History of changes**, which opens [the book's log](#the-books-log); the arrow down, which
  pulls («Take in what changed in the repository», ⌘P, or Ctrl+P on Windows); and the arrow
  up (⌘K, Ctrl+K), which pushes and opens [the commit dialog](#the-commit-dialog). Pull and
  Push are filled stronger, in the colours of their counts, when there is something to pull or
  to push, and quiet when there is not; Push has a warning tone while a conflict stands, and
  its tooltip says so;
- the buttons that stay worded, because they are rare and say what they do: **Publish**,
  **Sign in** and **Keep as a local book**.

While the computer has no network connection, the bar says **Offline** in place of the four
icon buttons: the discussion, the log, Pull and Push all need the repository. What you would send is still
counted (**↑**), and your edits are saved here as always. When the connection is back the
buttons return, and the app asks the repository at once what is new.

The bar no longer counts the accepted records: the count is in the title line of the book's
log, and the way to the next record not reviewed is the key Alt+N. How many suggestions of
yours were sent from another copy is in the commit dialog.

You do not need to press Pull to learn whether there is something new: while a book of a
repository is open, the app asks the repository by itself when you open the book, every
5 minutes after that, and when you come back to the window after a while. It only asks: it
never pulls and never changes a file, and when the repository cannot be reached nothing
changes on the screen. When there is something new, **↓** with a number appears and Pull
stands out. While what you pushed is not confirmed yet, the bar says **pull to confirm it**
instead of a number: your own changes would be counted among the repository's.

After each pull or push a line under the toolbar says what happened («Pulled: 2 records
updated · 37 of your items were accepted · 1 of your records was rejected: see Push»,
«Pushed: 3 changes sent · 2 went in at once · then pulled: 1 record updated»), or why nothing
did («Not pulled: the repository cannot be reached»). A push that pulls straight after says
what that pull did too: records others changed, conflicts, a part whose Done it took back, a
record of yours a moderator rejected. A push that has to pull first (another account signed
in on this computer last, or the book is still to be brought up to date with the repository)
says what that pull brought before what it sent, as Pull says it, and the book is read again;
a conflict that pull brings stops the push, and nothing is sent until it is resolved.
Nothing you typed is lost when the repository cannot be reached: work on, and pull or push
later. A repository that is closed for a while (for
maintenance) says so, and for how long when it says («The repository is closed for a while:
try again in 10 minutes»); nothing was sent then, and the next push sends it all.

### A book published or downloaded earlier

A book you published or downloaded earlier may say, in its bar, **Sign in to bring this book
up to date with the repository** (or, once you are signed in, **Pull to bring this book up to
date with the repository**). Its link to the repository does not know yet which records,
parts' Done and description are reviewed, nor which of them are yours. Opening the book and
leaving it open changes nothing: no file is written until you pull.

Press **Sign in** (or the pull arrow). The first pull reads every record's review and line
from the repository, takes the account you signed in with as the book's, and changes nothing
in your transcript: what you changed and have not pushed stays as it is, and is listed in the
commit dialog. The book is then read again, as after any pull, and pushing sends your changes
as usual.

### The line on an item, and its history

Every record of a book from a repository shows, at the top right of its card, a **line**:
when its text was last written, what was done, and by whom («27 Nov 2026 · changed · Olena»).
The line names no address: the address of who acted is in the item's history and in the
book's log, beside each entry. A part's heading
has the line of its Draft / Done, and **Book details** has the description's under its
title. The date is the day the text became what it is; what was done is **created**,
**changed**, **removed** and the like.

The line names who **wrote** the text, not who accepted it. When a moderator accepts a
record, the line does not change: it still says who created or changed it. When a moderator
approves a suggestion, the line says **changed** by the one who suggested it, on the day it
was approved. A suggestion that waits is not on the line at all: it is not yet what the item
says. The line is always the repository's, also while you have changed the item here (the
blue or green edge says that); a record you added here has none until it is pushed and
pulled.

A click on the line opens the item's history.

A record that is not reviewed yet has a dashed edge on its left. One written by someone
else also says **not reviewed**; yours does not, to keep a book you are working on quiet.
An item of which you have a suggestion waiting for a moderator has an **amber** edge, beside
the blue and green ones of [Changes on the records](#changes-on-the-records): point at it to
read **Your suggestion waits to be reviewed**. There is no «suggested» chip any more.

The **history** of an item is a dialog in the middle of the window, titled **History of
record …**, **History of the status of «…»** or **History of the book's description**. It
lists everything that happened to the item, **newest first**, a row each: the date, what
happened (created, changed, suggested, approved, accepted, rejected, withdrawn, outdated,
removed), and who, with the address. A row that has more to say unfolds when you click it
(or press Enter): the version, the moderator's note, and each change as what it was and what
it became; any number of rows may be open. A suggestion's rows are quieter. Esc, or ×,
closes it. Everyone sees the same, signed in or not, but the content of a record that a
moderator rejected is shown only to its author and the moderators.

### Pull and push

**Pull** takes in what changed in the repository since your last pull: records others added
or changed, what moderators accepted, approved and rejected, a part marked done, the book's
description. Your own changes are kept. Where the same record was changed both here and in
the repository, the pull keeps yours and shows the record as a conflict.

**Push** sends your changes, and opens [the commit dialog](#the-commit-dialog) first, where
you see every change and choose which to send (signing in first, if you are not). Edit the
transcript as usual, here or in a text editor (records added or removed in a text editor
count too); the app compares your copy with the text the repository has and sends each
difference you left ticked, going in at once or as a suggestion as
[What goes in at once, and what is a suggestion](#what-goes-in-at-once-and-what-is-a-suggestion)
says: one per record, one per part's Draft / Done, and one for the book's description. A
push that sent anything that went in at once pulls straight after, so the book is the
repository's again.

**Why a push may say «pull first».** A change is made against the text you last pulled. If
someone changed the same record (or the description, or a part marked Done) in the repository
since, the repository refuses that change («1 refused: pull first»). Pull, look at the record
again (it may now be a conflict), and push again. Pushing a part's Done needs the part's
records to be as the repository has them: push your changes of the part first, pull, and
then push the Done.

**«Sent, not confirmed yet».** If the connection is lost after a push left your computer,
the app cannot know what the repository took. It shows those changes as **sent** and asks you
to pull: the pull says what arrived, and nothing is sent twice. When the push never reached
the repository (it could not be connected to at all, or it answered that it is closed for a
while), nothing was taken: the changes stay as they were, to push again.

A large push goes in several requests, one after another: at most 500 changes, and under
2 MB, each. A single change larger than that (a record with a very long text) is not sent:
the commit dialog says **Not sent: too large to send in one push**. A repository may limit
how often one account pushes; when it says so, the app says when to try again (in minutes,
or in hours for a long wait) and keeps everything.

### Rejected records and suggestions

When a moderator rejects one of your records, the pull says so, and the record stays in your
copy with a red **rejected** mark and the moderator's note on it; it is gone from everyone
else's copy. The commit dialog lists it at its top, under «N of your records rejected by a
moderator» (unfold it to see them), with the note and the record as you have it:

- **Edit** selects it in the transcript. Correct it and push: it goes in at once, and it is
  not reviewed again.
- **Send again** sends it unchanged at the next push, to ask the moderator to look again;
  the moderator sees the earlier note. It asks once before it does.
- **Remove** takes the record out of the book. It asks once; the removal goes in at the next
  push, and **Undo** puts the record back until then.

When a moderator rejects one of your suggestions, its change stays in your copy with a
**suggestion rejected** mark and the note, listed there too. It is
not sent again by itself, since the moderator would get the same text back: change it
further and push (a new suggestion), press **Send again** to send it as it is, or **Undo**.

### Changes on the records

A record you changed here and have not pushed yet has a coloured edge on its left, as an
editor colours a file you modified: **blue** when you edited or moved it, **green** when you
added it. Point at the edge to read what it means («Changed here, not sent yet», «Added here,
not sent yet»). A record or part of which you have a suggestion **waiting** for a moderator
has an **amber** edge («Your suggestion waits to be reviewed»), unless you have changed it
here again, when the blue or green edge shows. An edge takes the place of the dashed edge
while both apply. A part whose Draft / Done you changed has the blue edge at its heading, and
**Book details** shows the description's line with it when you changed the description.

A record that needs you, or that a push alone does not settle, also shows a small mark
beside its number, in the same colours as in the commit dialog: **conflict**, which comes
before any other, **held back** (it cannot be sent as it is: point at it to see why),
**sent** (sent, not confirmed yet), **suggestion rejected** (point at it to read the
moderator's note), **outdated**, **rejected**, **not reviewed** (written by someone else), or
**review not known yet**. A part's heading shows the same marks for its Draft / Done. The
edges and marks follow your work as you go: after each edit is saved, and after a pull, a
push, an undo or a choice in a conflict. Click a mark (or press Enter on it) to open the
commit dialog at that change.

### The commit dialog

**Push** opens a dialog, **Push to** and the repository's name, as large as the book's log.
It shows every change you have not pushed and lets you choose which to send. (A mark on a
record, or on a part's heading, opens it at that change.) Everything that a push can send is
ticked at first.

At the top are what needs you first: the conflicts (see [Conflicts](#conflicts)) and your
records a moderator rejected (see
[Rejected records and suggestions](#rejected-records-and-suggestions)). Under them, on the
left, are your changes part by part, in the book's order, each with a tick: **The book's
description**, if you changed it; then each part with its changed records (**Edited**, **New
record**, **Removed**, **Moved**), and the part's **status** (Draft / Done) last. Click a
row to see the change on the right, as what it was (**Before**) and what it is (**Now**);
**Show all fields** shows the whole record, and **Undo** puts back what the repository has
for that record, part or description. Arrow keys move through the rows, Space ticks one.

- A part's tick ticks or unticks all of its changes at once. It shows partly ticked when only some
  are.
- What cannot be sent has no tick, and says **Not sent:** and why («sent, not confirmed yet:
  pull», «this id was removed from the book and cannot be used again», «made under another
  account on this computer», «too large to send in one push» and the like).
- A part's status goes only with the records of its part: a push sends the records first,
  and a «done» would otherwise say that someone checked records that are not in the
  repository. So the status cannot be ticked while a changed record of its part is not;
  unticking such a record unticks the status, and its tooltip says **A part's status
  goes only with every changed record of the part: tick them first**.
- A record you add and leave unticked is not sent, and a record after it that you tick goes
  where it belongs after the nearest record the repository has, or that is ticked; the order
  survives a later push.
- A conflict stands in the way: while one is not settled, **Push** is disabled and says
  **Settle the conflicts first: a push waits for them**.
- A suggestion you sent earlier that still waits for a moderator is not listed: there is
  nothing to send of it, and its record keeps its amber edge in the transcript. Change the
  same record here again and that change is yours to push; it replaces the waiting one in
  the repository, and the change says so. A waiting suggestion whose change you put back by
  hand is withdrawn from the repository at the next push, whatever you tick, and the foot of
  the dialog says how many («1 suggestion you took back will be withdrawn»). The dialog also
  says how many suggestions were sent from **another copy** of this book (on another computer,
  or a download of it into another folder): this copy neither withdraws them nor counts them
  as its own.
- Under the list is a box for **what this push is**: a few words, at most 500 characters,
  new lines allowed, never required. It goes to the repository with the push, and everyone who
  reads the book's log sees it, with your name and address. What you typed and did not send
  (you closed the dialog, or the push failed) is there when you open the dialog again, until
  you leave the book; once the repository has taken the push the box is empty.
- **Cancel** closes the dialog and sends nothing. **Push N changes** sends exactly what is
  ticked.

What you leave unticked stays a local change, as it was before: the record keeps its blue or
green edge, and it is in the dialog the next time you push. The line under the toolbar
says what was sent.

When a moderator approves a suggestion, it leaves the dialog at your next pull: it is now the
repository's text too. A change already sent says what became of it: **suggestion rejected**
(see [Rejected records and suggestions](#rejected-records-and-suggestions)), or **outdated**:
another change to the same record came first in the repository, so this one can never be
approved. Pull; the record then shows as a conflict, and once you have chosen, push again.

### Conflicts

A conflict is a record changed both here and in the repository since your last pull. It is
listed at the top of the commit dialog, under «N conflicts: settle them before pushing»,
with **Mine** and **In the repository** side by side and the differences marked. Nothing is
pushed until every conflict is settled.

- **Keep mine**: your version stays, and is sent at the next push against the repository's
  new text (at once if the record is still yours and not reviewed, else as a suggestion).
  A record the repository removed cannot get its id back, so keeping yours adds it again as
  a new record, with a new id, in the same place, and still ticked Done if it was.
- **Take theirs**: the repository's version replaces yours in your copy, and there is
  nothing left to send for that record.

To combine the two, take theirs and then make your correction again.

### The book's log

The document icon in the top bar, **History of changes**, opens the log of the whole book: a
dialog in the middle of the window, as large as the commit dialog, titled **History of
changes** and the book's name, with how many records are accepted («212 of 340 accepted»).
It is what anyone did in the book, newest first, like `git log`. It is open to anyone who can
read the book, signed in or not.

Each row is one **commit**: what one push, or one decision of a moderator, wrote in the book,
newest first. It shows when, who (with the address; a click on it copies it), the message
that was written with the push or, where there is none, what was done in words («accepted 12
records», «changed 3 records, added 1», «published the book: 340 records»), and how many
changes it holds. Click a row, or move with the arrow keys (Home and End go to the ends), to
see below the list who and when, the whole message and what was done. **Show the changes**
(or Enter, or a double click) opens the commit: its changes are listed oldest first, as the
log of a repository without commits lists them (below), and **‹ Back to the list** (or Esc)
returns to the commits as you left them. A publication's commit has a change for every record,
so its list loads in pages as you scroll.

A repository that does not keep commits yet (one of protocol 1.0) shows the log as it was:
each row is one thing done, the date, what happened (created, changed, suggested, accepted,
approved, rejected and so on), what it is about («14 · Дунай Володимир» for a record, with
the number its card shows and its doubtful readings marked as on the card; **A record not in
this copy** when your copy does not hold it;
the status of a part; **The book's description**), and who did it, with the address (a click
on it copies it). A record's rejected content is not shown to anyone but its author and the
moderators, and its row has no title.

Click a row, or move with the arrow keys (Home and End go to the ends), to see its details
below the list: the whole line, the version, the moderator's note, and what the change
changed. **Show in the book** closes the log and selects that record in the transcript; it is
offered only for a record this copy holds.

The lists load in pages: more rows come as you scroll near the end, until the whole history
is read. Close the log with Esc or ×. A book that a moderator removed has no log.

### The book's discussion

The speech bubble in the top bar, **Discussion**, opens the book's comments: questions about a
reading, notes on a part, anything to say about the book to the people who work on it. Beside
the bubble is the number of comments, and a dot while some are new to you; the app asks the
repository for them when you open the book, and again when it checks for changes.

The discussion opens in the right-hand pane, in place of the records, so the scan stays in
sight on the left. Press the bubble again, or × or Esc, to go back to the records, as you
left them.

The comments are in threads: each answer is under the comment it answers, indented, and each
thread reads from the oldest. A comment shows who wrote it and when; **new** marks the ones
written since you last opened the discussion (opening it marks them read), and **by e-mail**
the ones written as a reply to an e-mail. Anyone can read the discussion, signed in or not.

To write, type in the box at the bottom and press **Comment** (or ⌘Enter, Ctrl+Enter on
Windows). **Reply** under a comment opens a box under it for the answer; Esc closes it. A
comment is plain text, at most 5,000 characters: no formatting, no pictures, no files. Type
`@` to tag someone: a list of the people you can tag appears (the person who published the
book, and everyone who has written in the discussion); pick one with the arrows and Enter, or
with the mouse. If you are not signed in, the app asks you to sign in when you send your
first comment.

**Remove** under your own comment takes it away after asking; a moderator can remove anyone's.
A removed comment keeps its place, so the answers to it stay in their thread, and says
**This comment was removed.**

The repository tells people by e-mail. The person who published the book gets an e-mail about
every comment; everyone else gets one when someone answers their comment or tags them. A reply
to that e-mail, sent from the same address, goes into the discussion as an answer to the
comment the e-mail was about; write it above the line the e-mail starts with. Each e-mail has
a link that stops the e-mails about that book.

### The book's details

**Book details**, the gear beside the book select, opens the book's details in a form: its
title, description, place, years, languages and licence; its archive (archive, fonds,
inventory, file); its authors, each with a name, an e-mail address, a web page and a role;
and its parts' titles, places and years. Fields marked with a red star are required.
**Save** writes them into the transcript unless they give the book a problem the spec's
validator finds; otherwise the form marks what is wrong. Problems the book has already (a
record still being worked on) do not stop a save: the form lists them at the top, and refuses
only what your edit adds, or makes worse (years that leave another record outside them). The
book's id and its dates are shown under the title and cannot be changed here.

In a book from a repository the details are its description: a change of them goes to the
repository with your next push, at once while the description is yours and not reviewed,
else as a suggestion. An author the repository credited (see below) stays among the authors,
with its address, whatever you change.

### Publishing a book

**Publish** at the top of the review screen sends a book of yours to a repository, for
anyone to read and download. It first opens **Check the book’s details before publishing**:
the same form as Book details, so the title, description and authors are right before
anyone sees them; **Continue** goes on. If the app knows several repositories, it then asks
which. Before publishing, it looks there for transcripts of the same archive file (the same
archive, fonds, inventory and file). If there are any, it shows them: rather than make a
second transcript of one file, you can close the dialog, download that one and work there.
**Publish mine anyway** publishes yours as a separate book.

Before it publishes, the dialog asks you to confirm, and says what becomes public: anyone
can read and download the book, and its authors, their names and e-mail addresses as the book
has them, are published with it.

The book must pass the spec's validator: if it does not, the dialog lists the problems
(`check_books.py` gives the same list). Only a book whose transcript is `t.json` can be
published. After publishing, `t.json` is renamed to the book's name in the repository,
`<id>.json`, and the book shows the repository's bar: every record, Done and the description
is not reviewed, you their author, and the book's log says «0 of 121 accepted». A repository may limit how many
books one account publishes a day (10, at the Hedgehog Solutions Repository), and how large
one may be; a larger book grows by pushes.

**«An earlier attempt to publish this book may have reached it».** If the connection was
lost while a book was being published, the app cannot know whether the repository got it.
The next time you publish, it shows the books there that could be that earlier attempt. If
one of them is yours, press **This is my book**: the folder is linked to it, and nothing is
published twice. If none is, press **None of these: publish again**. If the earlier attempt
went to a repository that is no longer in your list, the app says so and cannot show its
books; **Publish anyway** then publishes to the repository you chose, and forgets that
attempt.

### A book removed by a moderator

A moderator may remove a book in which nothing was ever accepted: a duplicate, say, or one
published by mistake. When you pull such a book, the bar says **This book was removed from
the repository**, with the moderator's note (point at it to read it all), and the book is
neither pulled nor pushed again. Nothing in your copy changes. **Keep as a local book**
makes it a book of your own again: its transcript is called `t.json` once more, and its
link to the repository is set aside as `.repository.removed.json`. Nothing is deleted. You
may then publish it again, to that repository or another.

### What is sent, and what never is

- **Sent**: the transcript (the book's text, its parts and records) when you publish; each
  change you push; and your display name and e-mail address when you first sign in, and, at each sign-in
  to a repository of 1.1, that you accepted its rules. The
  transcript includes its own `authors`: the names and e-mail addresses written in the book
  become public with it, in every download of it. The publish confirmation says so.
- **Your name** is shown with everything you write, suggest and decide: in the histories, in
  the book's log, on the line of every item you changed or decided, in the lists, and with
  your comments in a book's discussion. A comment is public: anyone who reads the book can
  read it. Your e-mail address is not shown with your comments; the repository uses it to
  e-mail you about answers to them and comments that tag you.
- **Your e-mail address** is shown beside your name in the histories and the log of every
  book you write in (the lines on the items name you alone), to anyone who reads them, signed
  in or not, as a public repository shows who wrote what. The repository's admin sees it too. It
  is also published when one of your suggestions is approved, or a record or other item
  you wrote is accepted in a book you did not publish: the repository then adds your name and e-mail
  address to the book's authors, and both appear in every download of that book. This is
  what you agree to at your first sign-in, and the consent sentence says so; use an address
  you are willing to make public.
- **Never sent**: the scans, the Done ticks, the backups, your settings and your list of
  recent folders.

## Updating

Each time it starts, once its window is up, the app asks GitHub's API about the latest
release of Reviewer
([the releases](https://github.com/hedgehog-solutions-org/reviewer/releases)). That one
request is all it sends: it names the app and its version, and nothing about you, your
books or your computer. Without a network, or when GitHub does not answer, nothing is said
and the app works as always. The check cannot be turned off, but nothing is ever installed
unless you ask.

When the release is newer than your copy, a dialog shows it on the home screen (never over
another dialog or while you review), with what is new in it:

- **Update** downloads the release's file for your system, showing how far it has got
  (**Cancel** stops it), checks that it is exactly the file the release describes (its
  size and its SHA-256), puts the new version in place of this one and starts it. **Cancel**
  is taken until the new version is ready. The window closes as it does when you close it, so
  nothing you are editing is lost; if it cannot close, the dialog offers **Restart now**, and
  closing the dialog keeps your copy as it is. If anything goes wrong, the dialog says what
  happened and offers the release page, where you can download the new version yourself; your
  copy of the app is left as it was.
- **Later** closes the dialog; it is shown again at the next start.
- **Skip this version** keeps it from being offered again; a newer one is.

The version at the bottom left of the home screen also shows that a newer version is out,
skipped or not; click it to open the same dialog.

The app replaces itself only where it can: not when it runs from source or in a browser,
not on macOS while it runs from where macOS put it before it was moved (move it to
Applications first) or from the dmg, not from a folder you cannot write to, and not while
another copy of it is open from the same place. On Windows and Linux an update replaces the
whole folder the app is in, so the app replaces itself only when that folder holds the app
alone, as it was extracted (`Reviewer` or `Reviewer.exe`, and `_internal`): keep your books
elsewhere. Otherwise the dialog says why and offers the release page instead.

While updating, it keeps beside itself, in the same folder, `.Reviewer.app.download` and
`.Reviewer.app.update` (on Windows and Linux, `.Reviewer.download` and `.Reviewer.update`),
and afterwards the old version as `.Reviewer.app.old` (`.Reviewer.old`). The first start of
the new version removes them; it removes only what is recognisably the app, and if it
cannot, the next update says so. These names start with a dot, so macOS and Linux hide them:
in Finder press ⌘⇧. to see them.

If the new version does not start, the old one is still there until a new version has
started once:

1. Quit Reviewer if it is open.
2. Rename or delete the new `Reviewer.app` (on Windows and Linux, the folder `Reviewer`).
3. Rename `.Reviewer.app.old` (`.Reviewer.old`), beside it, to `Reviewer.app` (`Reviewer`),
   and open it.

Then download the version you want from
[the releases](https://github.com/hedgehog-solutions-org/reviewer/releases), and skip the
new one in the dialog until a later version is out.

## What it writes

Inside the book's own folder:

- The transcript (`t.json` or `<id>.json`): rewritten on every edit (UTF-8, two-space indent, keys in a fixed order).
  The file is replaced in one step, so a crash cannot leave half a file. An edit that
  changes a value also sets the book's `updatedAt` to today; ticking Done does not.
- `.backup/t.<date>-<time>.json` (`.backup/<id>.<date>-<time>.json` for an `<id>.json`):
  a copy of the transcript as it was before the first edit of each time the folder is
  opened. Delete these when you no longer need them.
- `.done.json`: the records ticked as done, as a list of record ids. It is kept beside
  the transcript and not in it, so `t.json` stays a plain document of the spec. Delete
  the file to start a book's review over. Adding, moving or removing records in a text
  editor does not disturb the ticks of the others.
- `.repository.json`, beside a book that belongs to a repository: which repository and
  which book there, the account you last signed in with there, the text the repository has
  (what your changes are compared with), each item's review state and line, your rejected
  records, and what became of the changes you sent. It is kept beside the transcript and not
  in it, so the transcript stays a plain document of the spec. Do not edit or delete it:
  without it the app no longer pulls or pushes the book.
- `.repository.removed.json`, beside a book its repository removed that you kept as a local
  book: the link as it was, set aside. The app no longer reads it; delete it when you like.
- `.publishing.json`, only while a publication is unsettled: the repository it was sent
  to, until the app knows whether it got there. The app removes it itself. While it is
  there, publishing again first asks whether the earlier attempt reached the repository; a
  file the app cannot read counts as such an attempt, until you choose to publish anyway.

Outside the book folders, in `~/Library/Application Support/Reviewer/`:

- `settings.json`, the app's own settings: the theme, the language, the list of recent
  folders and where you stopped in each, the repositories you added, which of their
  messages to everyone you have seen, and the version of the app you chose to skip.
- `tokens.json`: your sign-in sessions, one per repository. Only you can read it (the
  file's permissions allow no one else). Signing out removes the session from it.
- `tokens.lock`: an empty file that two copies of the app open at once take turns on, so
  that neither overwrites the other's sessions. It may be deleted while the app is closed.

If `t.json` changes on disk while the book is open (another editor, a sync tool), the
next save is refused and the app reloads the file instead of overwriting it.

## The transcript format

`t.json` is a document of the
[Genealogical Document Spec](https://github.com/hedgehog-solutions-org/genealogical-document-spec),
version 1. The spec describes every key; this is what matters while reviewing:

- A book is made of `parts`. Each part has its own `fields`, `records` and `status`.
- A part's `fields` declares the columns of its records, in display order. The first is
  a record's headline and must be filled in every record of the part. Labels are shown
  in the interface language when the book has it, otherwise in English, otherwise in
  the book's own.
- Every record has an `id`, unique in the book. The app names a record by it when it
  saves a value, ticks Done or remembers where you stopped, so the id must not change.
- A record's `scans` are image file names in the same folder, without the extension
  (`.jpeg`, `.jpg`, `.png`, `.webp`, `.gif`). Use `[]` for a record with no scan.
- `updatedAt` is the day a value was last changed; the app keeps it itself.
- A part's `status` is `draft` (a machine reading no person has checked) or `done`.
- A record's `type` is shown when it has one; a record needs neither `type` nor `year`.
- You can edit record text, `no` and `date` in the app. Adding or deleting records and
  changing the book header or a part's fields are done in a text editor. A record you
  add by hand needs an id of its own: any 12 lower-case Latin letters and digits that
  no other record of the book has, for example `k3f9x2mq7a1c`.
- Keys the app does not know (`x-…`) are kept as they are.

### Books the app lists but does not open

A book the app cannot safely edit stays in the book list, greyed out, and is never
changed. The other books of the folder work as usual.

- **«record ids are missing or repeated: run check_books.py»**: a record has no `id`, or
  two records (or two parts) share one, usually after a record was copied in a text
  editor. With ids as addresses an edit could land on the wrong record, so the app
  stays out. `check_books.py` says which records; give each an id of its own.

### Which versions of the spec the app reads

Every version of the app reads the spec up to one version and no further: `SPEC` in
`src/reviewer/version.py`, shown beside the app's version on the home screen («Version 1.1.0 · spec
1.0»). A transcript says which version it follows in its `spec` key.

- A later minor version of the same major one (`1.3` in an app that reads `1.0`) opens:
  a minor version only adds keys, and the app keeps the keys it does not know.
- A later major version (`2.0`) is not opened and never changed: the app does not know
  its structure, and a guess could damage the file. The book stays in the list, greyed
  out, with its version and the one the app reads («… — spec 2.0, this app reads 1.x and
  earlier: update the app»). The other books of the folder work as usual, and
  `check_books.py` reports the book the same way.

## Checking transcripts

```
python3 check_books.py path/to/folder
```

Prints `N books, M records, K issues OK`, or one line per problem: anything the spec does
not allow (a missing or unknown key, a field that is not declared, an empty headline, a
year outside the book's years), and a scan that is not an image in the folder.

## Known limits

- One person at a time. There is no locking beyond the changed-on-disk check.
- Text typed right after a coloured word joins that word's mark. To add plain text
  there, dismiss the mark first.
- A literal `__` or `~~` in the source text is read as a mark.
- Undo (Cmd/Ctrl+Z) works while you are in a field, not after it has been saved.
