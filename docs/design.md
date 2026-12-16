# Design

Why Enver is built the way it is. `AGENTS.md` says how to work on it; this says what it is for
and which decisions shape it. Update it when a decision changes.

## What it is for

One person runs their days with it: what today holds, what to train, what to cook and buy, where
the money goes. It replaces an earlier private app that only worked inside an AI assistant's
hosting and kept its owner's data inside the code. Enver is an ordinary web app that anyone can
deploy for themselves.

Goals:

- **Glanceable and quick to write in.** It is opened many times a day on a phone. Seeing today
  and writing something down both take seconds.
- **The code is public and holds nothing personal.** Data lives in a private database, one user
  per row, and can leave as a document at any time.
- **Other people can use it.** A new person gets an account (or their own deployment) and starts
  from an empty app with sensible defaults, without editing code.
- **Coding agents can work on it and with it.** The codebase is explicit and checked by machines;
  the same API the visor uses is open to agents with a revocable key.

How it is offered: as code to deploy for yourself. Each person runs their own private
installation (their database, their address); the documentation shows the app with made-up data
so that anyone can see what they would get. A hosted version that others could sign up to, with
its own authentication service, is a possibility for later, if the app proves useful to more
people; nothing in the data model stands in its way, since every row already belongs to a user.

Not goals, for now: collaboration between users (shared lists, households), native apps, and any
automation that moves money or acts outside the app.

What would make it a failure even if it works: personal data committed to the repository; an
agent or a default silently inventing amounts, dates or medical allowances; a screen that needs
a manual to be used.

## Decisions

### Data

- **Relational tables, one user per row.** Every table carries `user_id` or hangs from a parent
  that does, and every query filters by it. A row of someone else is indistinguishable from a
  missing one (404). `tests/test_isolation.py` exercises every resource with two users.
  *Considered:* one JSON document per user and section (what the earlier app did): simple to
  save, but nothing can be queried, validated or charted without loading everything, and every
  shape change needs a hand-written migration of blobs. *Considered:* PostgreSQL row-level
  security on top: worth adding if the app ever gets more than one writer of SQL.
- **Catalogs are data.** Recipes, routines, categories and habits belong to the user. The only
  defaults in code are the starting spending and income categories (`defaults.py`) and the exercise catalog
  (`exercises.py`, `docs/exercise-catalog.md`): exercises from free-exercise-db with their pictures, the
  same for everyone, kept in code and never in a table, which a routine's exercise can link to
  without the link changing its name or its history. Demo content is a made-up backup
  (`demo.py`), never a real person's.
- **A whole account is one document** (`api/backup.py`): export, import (merge or replace), the
  demo data and migrations from other apps all use it. A migration from another system is a
  private script that produces this document; it does not belong in the repository.
- **Backups leave the database encrypted** (`backups.py`, `docs/backups.md`): every night a
  background job writes that document, per account and encrypted with a key the deployment
  holds, to a storage it chooses, and keeps the last N. A table indexes the copies by user, so a
  person restores only their own, from Ajustes. *Considered:* relying on Neon's history alone:
  it covers a bad migration but lives with the database it protects, and restores everyone at
  once.
- **Money is cents; a day is a date.** No floating point for money, no timestamps for things that
  are calendar days. "Today" is computed in the profile's time zone, which the visor reports once.
- **Derived things are computed, not stored.** The shopping list is the week's menu minus the
  pantry (`shopping.py`, pure and unit-tested); only the person's own ticks and extra lines are
  stored. Net worth is computed from valuations.
- **What was put into an investment is read from the movements, never typed.** An investment
  or a withdrawal can point to the account it went into or came out of (`transactions.account_id`);
  an investment, pension or crypto account adds them up as what was contributed and shows it
  against its value. Linking a movement changes no value: values are only entered on their own,
  one account at a time or all of them in one sheet (`PUT /api/account-values/{day}`).
- **History is kept where it has value.** Account values are a valuation per day, so the net
  worth has a past; weight is a measurement per day.

### Rules the code keeps

- Recording a movement never changes an account's value, and nothing moves money.
- Only expenses minus refunds count as spending; investments, withdrawals and transfers do not.
- An expense shared in equal parts keeps its whole amount, and only one's own share (rounded to
  the cent) counts as spending, everywhere spending is counted. Unsharing it makes it count whole
  again. Sharing is an optional module, off until turned on in the profile: off, the visor shows
  nothing of it, and a movement already shared keeps counting only one's share.
- A planned amount (a fixed expense, a subscription, planned income) is shown in the months it
  falls in and never counts as spent, paid or collected: only a movement does. A yearly one
  falls once a year, in the month it started; none falls before its first month or after its
  last.
- Without planned income for a month, that month's budget is unknown, never zero: income
  already collected is not taken for a plan.
- A savings goal only reads what is saved (its account's latest value, or what the person notes
  by hand) and says what is left and what to put aside each month; it never moves money.
- The year shows, month by month, the same figures as each month's summary. A month without
  movements has no real figures and one with nothing planned no planned ones: they stay empty,
  never zero.
- The pantry is subtracted from the shopping list only when the unit matches: no conversion is
  guessed. A portion marked as prepared adds nothing to the list. Covered lines stay visible.
- The pantry follows shopping and cooking only when the person says yes (`pantry.py`). Ticking a
  line as bought offers to add it, and marking a meal as prepared offers to take its
  ingredients; ticking, marking or unmarking alone never changes the pantry. Only the same thing
  in the same unit is touched, a quantity never goes below zero, and an amount nobody gave is
  never invented: an ingredient "to taste" takes nothing, and an item kept as "there is some"
  stays so. What cannot be taken is listed, untouched. A review of the pantry saves its day.
- The shopping list is grouped by the sections of the supermarket, in the order of the person's
  route. A thing goes in the section its name was filed under (ignoring case and spaces), for
  every recipe and week; a section is never guessed, and what has none goes last. Deleting a
  section takes nothing off the list. Within a section, what is bought goes last, and back to
  its place when unticked. The progress and the shared text leave out what is at home.
- Routines are independent: each is planned, paused and logged on its own. Pausing one (an
  injury, a physio's advice) never touches the others, and logging one never completes another.
- A workout's sets (reps and load per exercise) are optional: a workout is logged without them
  too. An exercise is followed by its name, ignoring case and spaces, in every routine. The load
  offered when writing them down is the last session's, set by set, never a higher one: nothing
  raises a load by itself, and an exercise without history offers its plan and draws no chart.
  Deleting a workout deletes its sets.
- Deleting a recipe or a routine keeps the meals and workouts that used it, with their name
  (and the meals of menu templates).
- An external calendar (an iCal address, `api/calendars.py`) is read, never copied: its events
  appear in the agenda and on Hoy next to one's own, marked and read-only, and are read again
  every few minutes. Its address is a secret: it stays in its owner's row, the API never returns
  it once saved, it is not part of an account's copy, and nothing logs it. A calendar that
  cannot be read leaves one's own events in place and the screen says which one failed.
  Recurrences, exceptions and cancellations are the feed's own; times are shown in the profile's
  time zone (an all-day event keeps its days), clock changes included (`ical.py`).
- A recipe's quantities are for one serving; a person's serving is their `portion_factor`
  (Ajustes, "Tu ración"), and a meal planned for them starts with that many servings, changeable
  in the form. The profile suggests a factor (`portions.py`: Mifflin-St Jeor energy at rest,
  times the activity level, against the 2,000 kcal a serving is taken to be for; rounded to a
  tenth, between 0.5 and 2; none under 18 or without every piece of data) and shows how it got
  there. It is guidance, not medical advice, and says so. Only the person saves the factor (one decimal,
  as a meal's servings): a new weight, a birthday, loading a copy made before it existed or the
  suggestion never change it, and meals already planned keep their
  servings.
- What stretches a recipe that falls short is a list of things to add for one more serving. It
  only reads the pantry (cooking mode says what is at home of each, by name, without converting
  units): it never goes on the shopping list nor is taken from the pantry.
- A recipe is drawn with an emoji nobody has to choose: the one saved with it (exactly one emoji,
  checked by the API) or, when it has none, one the visor picks from its name. It is decoration,
  never read out (except in a native list of options, after the name), and a name the visor cannot draw gets a neutral mark. Each meal of the day has
  a colour of its own in the menu, always next to its name: colour alone never tells anything.
- Copying a menu (from a week or a template) keeps each meal in its slot, arrives unprepared,
  and never replaces a planned meal without asking: the API refuses with a 409 unless the
  request says `replace`. Meals in slots the copy leaves empty stay.
- The installed app opens without a connection because a service worker keeps it on the device
  (`frontend/src/sw.ts`). It keeps the app, never data: it does not answer or store a request
  to `/api`, one that is not a GET, or one for another origin. Opening the app asks the network
  first and uses the stored page only when the network does not answer, so a new deploy always
  reaches a phone that is online, whatever version of the worker it has; and whatever goes
  wrong inside the worker ends in the network, never in a blank page. The exercise catalog's
  pictures are static files of the app too, but too many to store them all: the worker keeps
  each one when it is first asked for, up to a limit, and the app asks ahead for those of the
  person's routines (`frontend/src/offline/warmup.ts`), so a guided workout shows them offline.
- Without a connection the app shows what the device last saw and saves nothing but ticks
  (`frontend/src/offline/`). The copy on the device belongs to one account: it is erased when
  the person signs out, when the server says the session is over (a 401 to any request) and
  when another account signs in, and it is not used after the API changed shape. The app opens
  from it without asking the server only while the server confirmed the session less than a
  week ago, which is how long an idle session lasts. What only the settings read (context
  notes, backups, the export, the suggested serving with the body data behind it) is never
  kept. An erase that fails is finished at the next start, and until then nothing kept is
  read. Signing out is what the server says: without a connection, or if the server refuses,
  the person stays signed in and is told.
- Whether there is a connection is what the requests find: an answer means there is one, a
  request without an answer means there is not. What the device claims is only a hint, which
  the next request confirms or corrects. A change that cannot be sent is not held back to be
  sent later behind the person's back: it fails at once and says "Sin conexión: no se ha
  guardado."
- A tick is the one change that waits for the connection: a task done or not, a habit ticked
  on a day or not, a line of the shopping list bought or not. Only what sets one thing to one
  state and is harmless when repeated may wait; nothing that adds (the pantry) or creates a
  row does, so a line ticked without a connection never offers to add to the pantry. A waiting
  tick shows at once, is kept on the device, and is said to be waiting until the server took
  it. It is never mixed with what the server said: it is laid over it when a screen reads it,
  so one the server refuses just stops showing, and is told by its name until the person has
  read it; none is dropped in silence. The last tick to one thing replaces an earlier one
  that has not left yet, and they are sent in the order they were made. A server that fails
  has not refused anything: everything waits behind the tick it failed to take and is tried
  again later, by itself, and only one that waited a whole day for a failing server is given
  up on and told. A tick belongs to the account that made it: if its session ended, it waits
  on the device (with the name of what was ticked) for that person to sign in again, and
  another account drops it. Signing out waits for the ticks to be sent.

### Interface

- **Phone first.** A bottom bar with the five areas, one "Añadir" button always in reach, forms
  in sheets with native date, time and number controls. Wide screens get a side rail.
- **A sentence before a form.** Where the installation has an assistant, "Añadir" starts with
  one field, "Dime qué apunto": a sentence is enough, and the forms stay below for whoever
  prefers them. Under the field, the assistant's answer and, apart from its words, the list
  of what was really saved; a question from it is answered in the same field. A microphone
  next to the field says the sentence instead: one tap to start, one to stop and send, half a
  minute at most, and what was understood is shown. Without an assistant the field is not
  there, and nothing else changes.
- **The day is a line.** The home screen is not a dashboard of cards per area: it is the day in
  order, drawn as a transit line with a stop per appointment and meal and a marker for now.
- **Colour means area.** Agenda, training, meals and money each have a colour, used only to say
  which area something belongs to. Everything else is ink on paper, in light and dark.
- **Spanish, plain.** Sentence case, the same verb on the button and in the confirmation,
  empty screens that say what goes there. Another language is a matter of extracting the strings.
- **Ajustes holds the escape hatches**: profile, context notes for assistants, a copy of the data
  and the automatic ones, API keys, signing out.

### How it is built

Generated from [full-stack-blueprint](https://github.com/ebotiab/full-stack-blueprint) and kept
updatable with `copier update`: FastAPI with plain SQL (asyncpg, numbered migrations), a React
visor typed from the API's OpenAPI schema, accounts and API keys in the project's own
PostgreSQL, one `make check` that the CI also runs. On top of the template:

- One API module per area (`backend/src/enver/api/`), one screen per area
  (`frontend/src/features/`), the same names on both sides.
- Rows are replaced whole (`PUT`), so a form, a script and an agent all do the same thing: read,
  change, send back. No partial updates to reason about. A tick is the exception: marking a
  task done (`PUT /api/tasks/{id}/done`), like checking a habit or a line of the shopping
  list, says that one thing and never the rest of the row, so that it can arrive late or twice
  (a retry, another device) without undoing an edit or doing anything a second time.
- The visor refetches what is on screen after every change instead of tracking dependencies
  between areas: the data is small and the areas feed each other.
- Agents also reach the areas as MCP tools (`api/mcp.py`, `POST /api/mcp`), with the same API
  key and only with it. Each tool calls the route it mirrors, so the rules and the isolation
  between users are the API's; the tools read and add (and correct what a day holds once, a
  meal or a weight, and change a routine), and none deletes or touches backups, keys or the profile. The protocol is
  the part a server of tools needs, each request answered as JSON without sessions, as
  serverless functions want. *Considered:* the official MCP SDK: a dependency with its own
  session manager and transports, for features (streams, resources, prompts) the tools do not
  use.
- The assistant (`agent/`, `POST /api/assistant`) turns a sentence into changes: a Pydantic AI
  agent whose tools are those same MCP tools, called in process, so it keeps the API's rules
  and acts only as the signed-in person. It is the one place where a person's words leave the
  installation: the sentence, and what the tools answer, go to the model's provider (through
  the Pydantic AI Gateway by default), which the deployment chooses and pays for; without a
  key the assistant is off and nothing leaves. What it must keep:
  - It asks instead of inventing. A sentence that lacks an amount, a quantity, a day or a
    time, or that could mean two things, writes nothing and gets a question back; the answer
    continues it. What was said waits in its owner's row for a few minutes and is deleted
    when answered or expired; a client sends only the id of the question, never the
    conversation.
  - It only adds: it does not edit or delete, and does not replace the meal or the weight a
    day already has. Each change is its own transaction. None of its tools moves money,
    changes an account's value, a guideline or a routine's pause.
  - It gets fewer tools than an MCP client: not the context notes, the notes for assistants
    or the shopping list, and not the events of external calendars, which are other
    people's words and never reach the model.
  - What it reports as changed is what the API saved, read from the saved rows, whatever the
    model says; and when a run fails after saving something, the answer still says so.
  - A run has a ceiling (requests, tool calls, tokens, an estimated cost, seconds) and a
    person a number of sentences an hour.
  - A sentence can be said instead of typed. The recording is transcribed by a model that
    reads audio, with no tools and none of the person's data, and the assistant works on the
    text, which the answer shows ("He entendido…"). The recording is kept nowhere: not in
    the database, not in the conversation that waits for an answer (text only, by
    construction), not in a trace. It exists in one request and goes only to the model's
    provider, to be transcribed. A recording without words runs nothing, and leaves a question waiting.
  - Logfire keeps a run's metadata (model, tokens, which tools, how long), never the
    sentence, what a tool received or answered, or the reply; a recording never, and the text
    only where a deployment asks for it (`ENVER_AGENT_TRACE_CONTENT`, for a local look).
  *Considered:* one model that hears the recording and calls the tools: one request fewer,
  but the sound would travel inside the conversation and have to be taken out before keeping
  it. *Considered:* the browser's own speech recognition: it does not work in an app
  installed on an iPhone's home screen, and sends the voice to the browser's maker.
  *Considered:* letting the model's tool calls wait for the person's approval (deferred
  tools): a sentence should be enough, and a question when something is missing is simpler
  to answer than a list of calls to approve. *Considered:* streaming the reply (AG-UI, the
  Vercel AI protocol): the client would hold and send the conversation, for an answer of two
  lines.

## Roadmap

The issues of the repository are the roadmap. The larger ones: importing bank movements from CSV,
a guided workout with timers and languages other than Spanish.
