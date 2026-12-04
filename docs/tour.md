# A tour of Enver

What you get when you deploy your own copy. Every screenshot shows the demo account: made-up
data created by `make demo` and retaken with `make screenshots`, never a real person's.

The interface is in Spanish. Each area has its own colour, which always means that area: blue
for the agenda, red for training, green for meals, amber for money.

## Hoy

The home screen is the day in order, drawn as a line with a stop for each appointment and meal
and a marker for now. Below it: what to train today (each routine with its own "Registrar"),
what is pending, the daily habits, and a glance at the month's spending and the latest weight.

<p>
  <img src="screenshots/hoy-movil.png" width="30%" alt="Hoy on a phone" />
  <img src="screenshots/hoy-movil-oscuro.png" width="30%" alt="Hoy on a phone, dark theme" />
</p>

On a wide screen the areas move to a side rail and the day sits next to the lists:

<img src="screenshots/hoy-escritorio.png" width="90%" alt="Hoy on a wide screen" />

**Añadir**, in the bar on a phone and in the rail on a wide screen, writes down a task, an
appointment, an expense, a workout or a weight from anywhere. Where the installation has an
assistant (README, "Deploy"), it starts with a field, "Dime qué apunto": a sentence such as
"12 euros en la frutería" is enough, typed or said into the microphone next to it, and the
answer lists what was written down.

## Agenda

The week with its plans and the tasks due each day; every task, grouped by when it is due; and
the habits you want to keep, every day or on some weekdays, each with its streak and its last
weeks.

<img src="screenshots/agenda-movil.png" width="30%" alt="Agenda: the week" />

## Deporte

Routines are planned on weekdays and each is logged on its own: pausing one (an injury, a
physio's advice) never touches the others. An exercise of a routine is chosen from a catalog
by its picture (a few letters, a muscle, a kind of equipment), or named by hand; one named by
hand that the catalog seems to have offers to link to it. The week is a meter of sessions done
and a strip of seven days marked done, to do, on hold or not logged; today's routine is a card
with its exercises' pictures and one button to start the guided workout. "Cuerpo" follows weight
and waist against a target.

<p>
  <img src="screenshots/deporte-movil.png" width="30%" alt="Deporte: the week's plan" />
  <img src="screenshots/cuerpo-movil.png" width="30%" alt="Deporte: weight over time" />
</p>

## Comida

Plan the week from your recipes (or free text, like "Cena fuera"), or start from another week:
copy the days you choose from two weeks back (or any week), copy them to the next one, or save a
week as a template ("Semana A", "Semana B") to alternate menus. A copy arrives still to cook and
asks before replacing what is planned. The shopping list is computed
from the menu: servings times each recipe's ingredients, minus what the pantry has in the same
unit. A recipe's amounts are for one serving, and yours may be bigger or smaller: set it in
Ajustes ("Tu ración"), where your profile suggests one and explains how, and every meal you plan
starts with it. A recipe can also say how to stretch it if it falls short ("Si se queda corta"),
and cooking it shows what of that is at home. Portions already cooked add nothing, and what is already at home stays visible. It comes
grouped by the sections of your supermarket, in the order you walk it: file a thing under a
section once and it goes there every week. What you tick goes to the end of its section, a bar
shows how far you are, and "Compartir lista" sends what is left to buy as text. The pantry keeps
up without being typed in: tick a line as bought and it offers to add it (in the same unit, with
the amount you really bought), mark a meal as prepared and it offers to take what the recipe used.
Nothing changes until you accept, and "Revisar despensa" goes over everything at once and says
when you last did.

<p>
  <img src="screenshots/menu-movil.png" width="30%" alt="Comida: the week's menu" />
  <img src="screenshots/compra-movil.png" width="30%" alt="Comida: the shopping list" />
</p>

<img src="screenshots/menu-escritorio.png" width="90%" alt="The week's menu on a wide screen" />

## Dinero

The month against its budgets, category by category, with every movement; and the net worth
over time, from the value of each account. Writing down a movement never changes an account's
value, and nothing in the app moves money.

Whoever shares a flat can turn on shared expenses in Ajustes ("Módulos"): an expense split in
equal parts keeps its total and counts only one's own share, and the month shows what is shared,
what is owed to you and what you owe, with a tick to mark each one settled.

<p>
  <img src="screenshots/dinero-movil.png" width="30%" alt="Dinero: the month against its budgets" />
  <img src="screenshots/patrimonio-movil.png" width="30%" alt="Dinero: net worth over time" />
</p>

## Ajustes

Your profile, a copy of all your data as one file (to keep, or to move to another installation),
and how to give a script or a coding agent a revocable key to read and write as you, through
the API or as MCP tools in Claude, Codex and other agents ([agents-api.md](agents-api.md)).

## Try it

```bash
make setup   # dependencies, a local PostgreSQL, migrations
make demo    # a demo account with made-up data; prints how to sign in
make dev     # http://127.0.0.1:5173
```

To run it for real, see "Deploy" in the [README](../README.md#deploy).
