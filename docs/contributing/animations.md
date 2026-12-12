# Animations

Zeca and the vults are black vultures (*Coragyps atratus*). Every clip is built from something a
real black vulture does, so the bird reads as a vulture before it reads as a status light.

## What a black vulture looks like

- Matte black plumage with a faint blue sheen; a short, square tail.
- A bare, wrinkled, dark gray head on a short neck; a dark brown eye under a brow ridge; a slender,
  dark bill whose pale horn tip hooks down at the very end.
- Pale gray legs.
- In flight, broad short wings whose primaries are silvery-white underneath, splayed like fingers.

## How it moves

| Behavior | What it looks like |
|---|---|
| Flapping flight | Three or four quick, shallow, stiff beats, then a short glide on flat wings (no "V", unlike the turkey vulture) |
| Soaring | Wide circles in a thermal, gliding, drifting upward |
| Take-off | A crouch and a hop, then deep, heavy downstrokes |
| Landing | Wings up and forward to brake, feet out, wings folded only after touching down |
| Perched | Hunched shoulders, head forward; it turns its head to watch and tilts it to inspect |
| Sunning | Wings spread wide, facing the sun: wrists highest, the hand hanging with its primaries splayed, the body round between them |
| Threat | Feathers raised, a hiss with the bill open |
| Sleep | Fluffed up, the head turned back and laid on the back, under the feathers |

## Clips

| Clip | Activity or state | Behavior it borrows |
|---|---|---|
| `idle` | idle | Watching, blinking, a breath now and then, a shuffle of the feet, a look back over the shoulder |
| `think` | think | Head drawn up and still, slow blinks |
| `read` | read (a shell `cat`, `head` or `git diff` too) | Head down, scanning along a line and dropping to the next |
| `search` | search (a shell `grep`, `find` or `ls` too), web and connector tools | Neck out, quick head turns, a tilt to look closer |
| `edit` | edit (a shell `sed -i`, `mv`, `rm`, `git commit` or `> file` too) | The feeding motion: lean in, strike, tear back |
| `run` | run: builds, tests and every other command | Quick tugs at the wire, feet shuffling for grip |
| `approval` | approval | Sunning pose: it looks at you most of the time, turns its head to one side and the other between looks, and the spread wings settle and lift again |
| `question` | question | The curious head tilt, held |
| `done` | done | A hop that lands with a small squash, a wing-and-leg stretch, settle, then the species' signature (see below) |
| `fail` | fail | Feathers up, a hiss, a shake; then slumped, head hung and a wing let down |
| `listen` | live typing in the chat or its mic is open | The head cocked toward you, small nods as you speak |
| `dance` | music playing (Now playing on), Zeca on his own | A bob on every beat, swaying, a foot tapping |
| `sleep` | sleep | Fluffed up, the head turned back onto the back so only the crown shows over the shoulders |
| `swallow` | a file dropped on him | Down to the wire, pick it up, toss the head back and gulp |
| `gape` | a file dragged over the island | Head up, bill open, waiting for it to drop in |
| `preen` | the pointer resting on Zeca | A bout of grooming, head into the wing |
| `startle` | a click on Zeca | A jump with the wings flung up, head high |
| `threat` | a squabble on the wire | The perch dispute: feathers up, the shoulders raised, the neck thrust low and forward with the bill open in a hiss, a short lunge, then it settles; never a slump, so it never reads as a failure |
| `hello` | the app starting | A landing squash, a bounce up stretched tall and a softer landing; then he turns his head to you and waves a wing |
| `speak` | new reply text arriving in Chat, briefly again when the turn completes | Facing the chat, the bill opening and shutting in an uneven beat, a blink between phrases |
| `fly` | a long rest | A full sortie: take off, flap-flap-flap-glide out, glide home, flare, land, turn; each downstroke lifts the body a row |

The `idle` clip includes a preening bout (head into the wing, quick nibbles), and `done` stretches
one wing down and back, with the leg on that side, before the species' signature: the stretch birds
make when they finish something.

Four more clips are built for every species from its own frames: `doze` (the head grows heavy twice, a jerk awake, then it turns onto the back and
the bird sleeps), `wake` (an eye opens on the back, the head comes round, the wing-and-leg stretch
(the king vulture, whose done clip stretches both wings, skips it) and a shake of the feathers), `court` (wings half open, head low, a hop every other beat and a look
to each side; both condors open the wings fully, hold the head high and bow) and `fed` (after the
swallow, the crop bulges under the band and empties in three sizes, in the bird's own plumage, on
the perch only).

The island plays them so:

- **doze**: a bird resting on a perch where it does not soar nods off with it after 90 seconds,
  ±12% by its session, then sleeps: Zeca on the island's empty wire and in the chat, the Nest's
  flock and the corner widget (the island's own idle flock soars instead). With reduced motion the
  scene keeps a static pose.
- **wake**: work wakes a sleeping bird, which stretches before its work clip (or before it takes
  off). A permission, a question or a failure cuts straight in, with no stretch.
- **court**: with a song playing (Now playing), the flock's idle birds court on the wire instead of
  soaring, and go back up when it stops. Zeca on his own still dances.
- **fed**: when Zeca swallows a file in the chat, the swallow runs on into the full crop, which
  goes down while he rests; thinking, listening or another file cuts it short.

In Quick and the Nest, actual conversation events drive the same portrait. Typing keeps
`listen` for 1.5 seconds after the last input; restoring or filling a draft does not trigger
it. Reported tool starts and ends drive `search`, including concurrent CLI calls and API
reads. With no active tool, new reply text keeps `speak` for 1.6 seconds; a quiet stream
returns to `think`, and successful completion gives one final short reaction. Saved replies
never replay it. Recording uses `listen`, transcription uses `think`, and every unanswered
permission outranks files, voice and later text. Closing, hiding, disabling Zeca or replacing
the conversation clears brief reactions. Active Chat states interrupt a greeting or cosmetic reaction immediately. These poses
never create speech, execute a tool or answer a permission. Reduced motion and the manual still mode draw the current pose once,
including its head mark, without a repeating frame timer; hidden scenes stay stopped.

## Zeca notices you

On the focus card and in the chat, a resting Zeca looks toward the pointer: over his shoulder when it
is behind him, at you (with a blink) when it is on him. Rest it on him and he preens; click him and he
startles; three clicks in a row and he puffs up and hisses. When the app starts he drops straight
down onto his wire, lands with a squash (fluffed, sunk onto bent legs) and a bounce, and waves hello;
the island folds once he is done. The squash is drawn with his own parts, so every species and every
seasonal look lands the same way. With reduced motion there is no hello.

The flock notices you too, each by its temper: with the pointer (or the keyboard, on the open
island) over a session's bird, a timid one starts, a restless one fusses with its feathers, a bold
one plays its signature, a regal one holds your look and a condor does not even look. Rest the
pointer on it and it preens; a condor nods off; a sleeping one wakes (`wake`). The front spot
(Zeca, or the session in front) notices the pointer in the pill too, and the Nest's flock as the
island's; a touch only opens. Each reaction comes at most every 8 s (petting,
every 6 s), never with reduced motion, and never over work, a flight or a card.

And the birds notice each other: now and then a restless, bold or timid bird and its neighbor on
the wire look at each other a moment (one turns its head back over its shoulder), and when a new
session's bird flies in, its neighbors turn their heads to watch it land.
In the air, a restless or bold bird that takes off while another circles joins that one's thermal:
the same lap, a little behind it, at its own height, as vultures find a thermal by watching each
other. The timid, the condors and the regal ones circle on their own.
Now and then a bold or regal bird threatens the neighbor it faces (`threat`): a timid or restless
one starts, a bold or regal one turns and stares back, a condor takes no notice. A regal bird also
threatens a bird that lands right beside it, once it has landed. A species whose bare skin
flushes red when agitated (the condors, the hooded vulture) flushes in its threat, and a long neck
stays low in it, thrust forward as when it feeds, never stretched up.

## Marks over the head

A small pixel mark over a bird's head says its state at a glance, in the island's state colors. It
sits over whatever head pose the bird is in, and loops on its own.

| Mark | State | Motion |
|---|---|---|
| A thought bubble | thinking | its dots fill in one by one |
| `!` in amber | a permission waits | it hops |
| `?` in cyan | a question | it sways |
| Green sparkles | finished | they twinkle and trade places |
| `#` in red | failed | it shakes |
| A drop of sweat | rate limited | it runs down |
| `z` | asleep | they drift up |

They show on the focus card and in the chat (Zeca at 3x) and in the habitat (1x); the compact
pill has no room over the heads and keeps its badges.

## The flock on the wire

- Zeca is never a session's bird: he sits on the empty wire and in the chat. The session in front (the one that needs
  you, the one you picked, or the first to arrive) takes his spot in its own bird; every other session is a vult.
  With Zeca turned off (Settings → Zeca) an empty wire stays empty: no idle Zeca, no signature of his.
- A new session's vult glides in from the right and lands; a session that ends takes off and flies away.
- Each running subagent sends out a scout: a Cathartes (the vultures that find food by smell)
  takes off from its session's perch and circles low beside it, and flies off when the subagent
  ends. Three a session at most, six in all; only in the open island (the folded pill has no room),
  none with reduced motion. The flock and its scouts pass behind a connector's card (the GitHub
  card), never over its text.
- Rare visitors: every ten to twenty minutes while sessions are open, a vulture nobody on the wire
  is (an Old World vulture or a condor) glides in from the right, rides the island's thermal once
  and goes on its way, never landing; it passes behind the cards and rows, never over their text.
  Off in Settings → Flock; none with reduced motion or while the island is hidden.
- An idle or successfully finished session keeps a green circle for 30 seconds, then loses the
  mark and dozes on the wire: a sleeping bird has nothing to do. By day, after four minutes at rest,
  it flies two laps of the shared sky below the island and comes back to sleep, then again every 8
  to 12 minutes (by its key) while it rests. Core owns the monotonic rest deadline;
  metadata, navigation and returning from the Nest never restart it. The done clip and species'
  signature play on the perch during that grace period; the finished reply stays available.
  Each session keeps its bird across compact/open transitions, at its own phase and lap speed.
  The flock circles indefinitely while idle, by day. Work brings only that session's bird down;
  opening the island leaves the other birds in flight. No sessions means no decorative flock.
- **A vulture's day**, by the local clock: no sun, no thermal. At dawn (6 to 9) the idle birds stay
  on the wire warming up in the sun, seen from the side with one wing half raised and the head lifted
  (its own `sun` clip, never the frontal spread of `approval`, so it never reads as a card that needs
  you); from 9
  to 5 p.m. they soar; at dusk (5 to 7 p.m.) they come down, and at night they sleep on the wire,
  nodding off within seconds of resting. Zeca on his own suns himself at dawn too. The rare visitors
  come only by day, above the flock's highest.
- **Each species at its height**: the Cathartes circle low, the black vulture in the middle, the
  condors, the king and the Old World's high, in the pill as on the open island.
- Flights update at 30 fps using the desktop-compatible timer. Curved climbs and returns preserve
  orbital velocity, with subtle banking. In the thermal each species beats its wings as its own fly
  clip does (the Cathartes keep rocking on their V between bursts), and the wider the wings, the
  rarer the bursts: every 3.6 s for the black vulture, about every 10 s for a condor. A bird
  leaning into a turn is drawn, not rotated: in five steps the high wing lifts and the low one
  drops and loses a few columns, in whole cells the same size as level flight.
  Flight frames use the existing bitmap cache and nearest-neighbor rendering.
- The sky is a transparent, pointer-free canvas inside the existing 880 by 640 desktop surface;
  it does not enlarge the input region or remap the Linux layer-shell window.
- With reduced motion (including changes while flying), birds return to their static scenes and
  keep their pose: none of them dozes off. With motion, an idle bird on a perch where it does not
  soar dozes after 90 seconds, ±12% by its session, scaled by its temper. The core's 30-second rest
  stays exact; a slow temper (a condor, a king) stays on the wire past it for the rest of its own.
  Flight phases and lap speeds vary per session. Calling a soaring bird down keeps it perched for
  its temper's rest without changing core's deadline. Hidden scenes stop their drawing timers.
- The agent shows as a small band at the base of the neck (Claude orange, Codex teal, OpenCode pink, Qwen indigo, Copilot blue, Antigravity gold, Cursor silver, Droid lime, Kimi cyan, Hermes red, any other tool violet: `agent-tint.ts`), never as the
  bird's color.
- A clip plays at least 600 ms before a calmer one replaces it; approval, question and failure cut in
  at once. A flight always lands before the next clip starts.

## The species

Zeca is a black vulture unless you pick another species for him in **Settings → Zeca**. The flock
draws from the vultures of Brazil by default; the same page widens it to the Americas (with both
condors) or to every vulture in the world. Every species is built
from Zeca's rig in `ui/src/character/flock/` (a palette, a size from the real bird's measurements,
a few pixel details, and only the clips where the real bird behaves differently), so all of Zeca's
clips work on every bird.

- **Size**: the wingspan follows the real average (Zeca's 37 cells are 150 cm, so a condor spans
  73). The extra span spreads evenly along the arm and hand of each wing, so a big bird keeps the
  wrist, the curve and the fingers instead of a stretched flat bar. The sunning pose is drawn at
  each species' size, rows and columns added inside the wing and the body's outline drawn again, so
  a big bird is bigger all over, never a longer torso; the raised wing and the stretch grow with
  the bird too. The hand's feather tips are pale only where the real bird's are (the black
  vulture's white primaries, the Cathartes' silver), spread, raised or in flight, and the Andean
  condor shows its white panel. The body length is compressed so the biggest birds still fit the island. Griffons, condors,
  the cinereous, lappet-faced and bearded vultures have a tall body of their own, with shoulders
  and a long neck that sinks into the ruff at rest and stretches when alert. Its outline is drawn in
  `zeca.py` (`TALL_OUTLINE`: the folded wrists hunched high behind the neck, the primaries hanging
  past the tail); the shading inside follows fixed rules, because the species paint on it (the
  condor's white bars on the feather rows, a chest down the right side). The shoulder's wing-flick
  is a piece drawn on Zeca's body; a species with a body of its own lifts its own shoulder a row
  instead (`shoulder_lift`), so no outline of Zeca's scars its back. The Egyptian vulture's back is a cell slimmer than Zeca's
  (`slim`), over its own white wedge of a tail. A body too dark to keep its black outline on the
  island (the condors, the cinereous, red-headed and white-rumped vultures) draws its outer edge a
  few shades lighter than itself (`darkRim`); Zeca's black vulture keeps its own. The griffons are
  told apart by their field marks: the Cape vulture's blue breast patches, the Himalayan's near-white
  plumage, the slender-billed's greyer body against the Indian's buff.
- **Heads**: every species wears Zeca's head with its own skin, eye and bill. Facing you, the eyes
  sit at the edges of the face with the bill between them. The eight biggest (a perch of 26 rows or
  more: both condors, the bearded, griffon, Cape, Himalayan, cinereous and lappet-faced vultures)
  get a head one row deeper and, in profile, one column longer, or facing you a cheek column wider
  on each side, grown up and back so the bill tip and the neck stay put: Zeca's head on a condor's
  body read as a small bird's. The brow ridge goes on after a species has drawn its skin, so a
  feathered forehead or a red head keeps its own color over the eye.
- **Wings in flight**: one wing is drawn at the glide, and the up- and downstrokes bend it at the
  shoulder, more in the hand than in the arm, so the beats read as one wing moving. Before each
  upstroke the wing folds at the wrist (`fly_fold`), the span shortened into an "M", as a real
  bird's does to lift it with little drag. Seen from below,
  its leading edge is lit, the flight feathers behind it are a paler band (silver on the turkey and
  yellow-headed vultures), the trailing edge is serrated and the primaries splay into fingers.
  Where the real bird's flight feathers are dark under pale coverts (the Egyptian and palm-nut
  vultures, and every griffon), the back of the wing is dark; the California condor's white is a
  triangle on the coverts, and the bearded vulture flies with its orange underparts and its long
  diamond tail. Every flight part also has a `:molt` copy with one flight feather missing on each
  wing, which the flight shows from December to March (the summer molt, by the local calendar).
- **Plumage at rest**: the turkey vulture is the brownest of the three Cathartes, the lesser
  yellow-headed the palest, with pale primary shafts streaking its folded wing, and the greater
  yellow-headed the blackest, with a blue-green sheen. The Egyptian vulture's white tail is a short
  wedge, and the white-backed and white-rumped vultures show their white rump only as a strip at
  the back's edge, under the folded wing.
- **Who is which**: Zeca is the species you picked. The core (`crates/core/src/flock.rs`) gives
  every other session a species from the pool you chose by a hash of its id and the season, a
  number the app picks at start-up: a session keeps its bird while it lives, and the flock changes
  each time the app starts. A project with three or more sessions crowns its oldest session king
  (the king vulture), and the crown stays there as the focus moves. The king is never drawn at random, so it stays rare.
- **Signatures**: every species has one clip of its own, from something the real bird does. A
  finished session's bird plays it right after its done clip, before it takes off; Zeca alone on
  an empty wire (not in the chat) plays his twenty seconds after he settles, then once a minute
  until he dozes. A signature that leaves the perch (the lesser yellow-headed, Rüppell's,
  white-backed and white-rumped vultures) happens in the sky instead: once a lap, while the bird
  soars, it plays its flight frames at its own point of the lap (growing from the glide and back,
  never past the island's top), and the lesser yellow-headed skims down toward the island's floor. With
  reduced motion, Zeca does not play his on his own.

| Species | Signature |
|---|---|
| Black vulture (*Coragyps atratus*) | Cools off: urohidrosis, which is why its legs look white |
| Turkey vulture (*Cathartes aura*) | Sunning, wings spread (the horaltic pose); in flight, a V that rocks |
| Lesser yellow-headed vulture (*Cathartes burrovianus*) | Low over the grass, rocking fast |
| Greater yellow-headed vulture (*Cathartes melambrotus*) | Waits for the king to open the carcass |
| King vulture (*Sarcoramphus papa*) | Opens the carcass with the strongest bill |
| Andean condor (*Vultur gryphus*) | Its head flushes red: dominance |
| California condor (*Gymnogyps californianus*) | Courtship: red head, wings spread, a bow |
| Egyptian vulture (*Neophron percnopterus*) | Throws a stone at an egg |
| Bearded vulture (*Gypaetus barbatus*) | Drops a bone to break it |
| Palm-nut vulture (*Gypohierax angolensis*) | Walks the beach |
| Hooded vulture (*Necrosyrtes monachus*) | Its face flushes red when agitated |
| Griffon vulture (*Gyps fulvus*) | Stretches its neck out of the ruff |
| Rüppell's vulture (*Gyps rueppelli*) | Climbs higher: the highest bird flight on record |
| Cape vulture (*Gyps coprotheres*) | Feels the heat with the blue patches on its neck |
| Himalayan vulture (*Gyps himalayensis*) | Shakes off the snow |
| White-backed vulture (*Gyps africanus*) | Lands in a crowd, braking with its wings |
| Indian vulture (*Gyps indicus*) | Reaches into the carcass with its bare neck |
| Slender-billed vulture (*Gyps tenuirostris*) | Probes with its long, thin bill |
| White-rumped vulture (*Gyps bengalensis*) | Takes off, showing the white back |
| Cinereous vulture (*Aegypius monachus*) | Looms over rivals |
| Lappet-faced vulture (*Torgos tracheliotos*) | Charges |
| Red-headed vulture (*Sarcogyps calvus*) | Shakes its head and lappets |
| White-headed vulture (*Trigonoceps occipitalis*) | Hunts live prey |

### Temper

Each species has a temper (`ui/src/character/flock/temper.ts`), from how the real bird spends the
time it is not feeding. It sets when an idle bird nods off by day, how long it rests on the wire
before it soars, how slow its laps are, and how often, idle on the wire, it does something of its
own (a preen, its signature, a glance or a squabble with a neighbor), at a time of its own so a
wire never moves in step. Its first two come within the core's 30 s of rest, so a resting bird is
seen at them by day before it soars, and each bird starts its temper's turn at its own place.
Nothing of it plays with reduced motion, while the bird works or sleeps, up in the sky, or over a
card; the front session's bird has its temper too.

| Temper | Species | On the wire |
|---|---|---|
| Restless | Black, Egyptian, palm-nut and white-headed vultures | Stays up, soars soon on quick laps, preens and plays its signature every 20 to 40 s |
| Timid | The Cathartes, the hooded vulture | Little display: a preen every 45 to 75 s |
| Bold | The griffons, the bearded and red-headed vultures | Shows its signature and preens every 35 to 60 s |
| Lazy | The condors | Dozes soon, rests long, slow wide laps, a preen every 90 to 150 s |
| Regal | The king, cinereous and lappet-faced vultures | Unhurried, rests longer, plays its signature every 60 to 100 s |

Within a temper a species keeps its own ways (`TWEAKS`): the solitary bearded vulture neither
squabbles nor follows another's thermal, the Himalayan griffon is the slowest and sleepiest of the
griffons, and Rüppell's, the highest flier, circles quicker.

## Looks

Zeca alone wears a look, for the season or for good; the vults keep their species' feathers. The
core picks it from the user's date and the setting (`crates/core/src/looks.rs`), and the view
carries it.

| Look | When (Auto) |
|---|---|
| `witch-hat` | October 1 to November 1 |
| `santa-hat` | December 1 to 26 |
| `party-hat` | December 31 to January 2 |
| `bunny-ears` | Good Friday to Easter Monday (Easter by the Meeus/Jones/Butcher computus) |
| `sunglasses` | Never: only when picked in the settings |
| `west-coast` | Never: a blue paisley bandana tied at the back, its tails down the nape, and wraparound shades |
| `fitted-cap` | Never: a black fitted cap, brim forward, a white wordmark across the front, and wraparound shades |
| `mountain-hat` | Never: the tall felt hat with a dented crown, a dark band and a wide brim |
| `headband` | Never: a white headband and a plaster under one eye |
| `dreads` | Never: twisted locks down the nape and by the face, past the jaw, with gold cuffs, and a gold grill |
| `front-knot` | Never: a red bandana knotted at the forehead with its ends up, and a gold cross on a thin chain |
| `durag` | Never: a white silk durag with its tail down the back, a gold grill, a chain with a medallion |
| `crown` | Never: a gold crown with red stones, a little tilted, and a chain with a medallion |
| `bucket-hat` | Never: a red bucket hat with a soft brim, and a thick gold rope chain |
| `clock-chain` | Never: big white-framed shades and a clock on a chain, swinging when he dances |
| `headphones` | Never: big silver headphones, the cup over the ear, and a gold chain |
| `shutter-shades` | Never: white slatted shades and a medallion |
| `chrome-chain` | Never: a thick chrome chain with a big square medallion |
| `eye-patch` | Never: an eye patch with a gold strap, and a stack of gold chains |

A seasonal look is drawn twice in `zeca.py`, in profile and facing you, with where it sits on the
resting head and on the front head. The other poses follow from where their crown and eye moved; the
look back wears the profile mirrored, and in flight it sits on the small flight head. The other
looks are composed of pieces (`HATS`, `EYES`, `GRILL`, `NECK` in `zeca.py`): an outfit is one line
naming a hat, eyewear, a grill and what hangs from the neck, and `looks()` stamps the head pieces
into a grid per pose (the grill sits on the lower beak, which moves more than the crown), so the
renderer reads them like any look. No look rises more than 5 rows over the head; `zeca.py` refuses
one that does.

The neck slot is the body's: a chain hangs from under the agent's band (the band, the agent's
mark, stays whole) and a lowered head covers it the way it would. A pendant hangs from the strand and lags a cell
behind when the body sways forward (the dance, the shake of a failure); the chest holds it on the
way back. The sunning pose wears the front view; flight has no band, so nothing hangs there.
Asleep, the head turned back under the feathers wears what covers the crown (a hat, a bandana,
locks, headphones) and none of what sits on the face; the chain hangs on the fluffed breast.

`ui/src/character/looks.ts` bakes a look into a copy of the set's heads and flight frames: every head
grows by the same rows on top and its layers move up as much, so a pose swap mid-clip keeps the hat
in place and every clip, species and frame cache works unchanged. A look may also run below a head's
last row (the locks hang past the jaw): the grid grows down, which moves no layer. On another species the look
follows its eye (the Andean condor's comb moves it down a row).

A right-click on Zeca opens his looks on the island (`ui/src/island/looks.ts`), grouped as above:
the four seasonal ones, the head-only ones (sunglasses and the five drips with nothing at the neck)
and the nine with a chain. Each tile is his idle frame wearing it; the one under the pointer goes
on the perch as a live preview. The groups live in `LOOK_GROUPS` (`ui/src/character/looks.ts`),
shared with Settings; a core test checks every look has one place there.

## Zeca in the tray

In *Panel* mode (Settings) Zeca lives in the tray icon instead of the top island. The icon has two
frames per state, chosen from core's attention: idle, working, needs you (the loudest: a card
waits), done and failed. Each frame is drawn at 22, 24 and 32 px, and the icon carries all three,
so the panel picks the closest to its own (22 px on Plasma's default) and shows it unscaled. At 32 px he
is the island's own frame (when he needs you, a narrower spread than the island's, which is too wide
for the icon); at 22 and 24 a smaller Zeca drawn for them: perched, his head lowered as
he works, puffed up and hissing when it failed, wings spread when he needs you. Every state but
idle also wears a round badge at the top right with a dark glyph: working dots on white (the last
one blinks), needs you a bang on amber that flashes dark and back, done a check on green, failed a
cross on red. Frames change slowly (a 0.2 s blink, otherwise holds of 0.5 to 4 s), none with
reduced motion. A click opens the island by the panel; the icon only calls for attention, it never
answers a card. The frames are drawn by `zeca.py` into `app/icons/tray/<size>/`, never at run time.

## Drawn characters

The Vults Warriors (Settings → Flock → Type) are drawn whole in a design page
(`design/mascots/warriors/v3/`), not built from Zeca's rig. They are one *cast*: a folder in
`ui/src/character/casts/<id>/` with a `cast.json` and one sheet per member. A new cast is a new
folder and nothing else; the Type control, the specialists' and routines' editors, Zeca's looks and
the core (`crates/core/build.rs` reads the same `cast.json`) all list it from there.

The folder is also a pack: its `pack.json` pins `cast.json` and every sheet by SHA-256
(`crates/packs` reads it). The app builds each pack in, compressed (`app/build.rs`), and serves a
sheet to the UI only after checking it against its pin and the size caps (`cast_sheet`,
`app/src/packs.rs`), the same checks a pack from outside will get. A sheet that fails them is never
drawn: the bird stays in its place. The Warriors' exporter writes `pack.json`, and
`check-warriors` fails when it is out of date; a `pack.json` that does not read stops the build.
A re-exported sheet reaches a running `npm run tauri dev` only once the app rebuilds (save any Rust
file or restart it): the sheets are in the binary, not in Vite's reach.

- `cast.json` holds the cast's `id` and `label`, `crowns` (whether its oldest session becomes the
  king vulture), its `groups` (the Warriors' eras) and its `members`: each one's `id` (its sheet's
  file name), `look` (stored in a profile's or Zeca's look), `species` (the flock's species it
  stands for), `group` and `label`. The labels are English and need their translations in
  `ui/src/i18n/`, like any sentence. The Warriors' members are written by their exporter from the
  page's sources. `retired` lists the looks a cast no longer has, each with `now`, the member in its
  place (without it, the bird, bare): a profile saved with one still loads. A look id is saved, so it is
  never a member's again; `build.rs` refuses a cast that breaks this, or whose `now` is not a member.

- The page's exporter writes one JSON per character (`DrawnSheet` in `ui/src/character/drawn/sheet.ts`):
  the drawing as made, a `small` copy resampled to 32 rows over the wire (the island's pill holds 33),
  every clip the island plays, `plan`, `subagent` and `web` (a bird has none and plays `read` or
  `search`: `NEAREST_STEP` in `ui/src/character/director.ts`), the later clips a character has
  (`heavy` over its step when the context is 85% full, `waiting` at a usage limit, where a bird
  sleeps, `yawn` for its doze, `crew1` to `crew3` while its subagents run, its company working beside it, one for each, up to three, and `stumble`, `stopped`, `celebrate`, `cops` and `hurry`, not played yet), `takeoff` and `land` when it turns into a bird to fly, and `bird`, the
  flight parts of that bird drawn its own way. `node design/mascots/warriors/v3/export.mjs` writes the
  warriors' into `ui/src/character/casts/warriors/`. The clip names are in one list,
  `ui/src/character/drawn/clips.json`, which the exporter, its checks and the core's tests read.
- `node scripts/check-warriors.mjs` (CI) runs the page's sources headless and fails on a missing clip, a
  frame with no time, an effect or mark the page cannot draw, a cell with no colour, a body cut by
  its tile, a weapon that changes between frames, or a sheet that is not what the sources make now.
  Frames that predate it are listed in `scripts/warriors-baseline.json`, to fix and never to grow.
- `drawnPack` (`ui/src/character/drawn/pack.ts`) lists the characters and loads each sheet on first
  use; the bird stands in until it arrives, and `onReady` tells a page to draw again.
  `ui/src/character/casts/index.ts` makes a pack of each cast folder; pages ask it what a figure is
  drawn as (`figureSet`), never which cast is on.
- `wear` makes a sheet a sprite set like a bird's. The scenes lay it out in the small cells and draw
  the drawing as made, as large as the room over the wire allows (`fineScale`): every character shrinks
  alike, so the brutes stay a third taller, never past the drawing nor under its small cells. A moment
  the page has no clip for borrows its nearest (a doze is its yawn or its sleep, a wake its hello).
- The director plays `takeoff` before a flight and `land` after it; in the air it is its own bird,
  with the wingbeats of its species.

### A cast from a folder

With the Lab *Packs from a folder* on, **Settings → Flock** has **Install a cast from a folder**: a
cast made outside the app, as a pack, joins the Type list without a new build. The folder holds a
`pack.json` (kind `character`) and the files it pins. Before anything is shown, the app reads the
whole pack and checks it (`app/src/user_packs.rs`): every file against its pin and the caps, no link or junction on the
way to a file, an id that is not a built-in pack's, and its `cast.json` (`crates/packs`,
`character.rs`): the cast's id is the pack's, each member's look is `<pack id>-<member id>` and its
sheet is `<member id>.json`, plain labels, no `retired` list. The core then refuses a cast or a
look another cast already has (`vults_core::flock::check_cast`). The card shows the title, the author,
the license, the members and the size; **Install** copies only the checked bytes to
`<data>/packs/<id>/<version>/`, whole or not at all (a step that fails takes the copy away, so the
install can be tried again), keeps the consent to that exact `pack.json` and a line in the audit
log, and the cast joins every open window at once. At each start the installed packs are checked
again, before the settings are read; one that no longer checks, or whose consent is gone, is left out
and its saved looks fall back to the bird. A pack's labels are its own words: no catalog translates
them. Removing or updating a pack is not built yet.

`design/mascots/natal/` is such a pack, drawn on the Warriors' engine and kept out of the app: its
`bodies.js` and `clips.js` are the three Christmas vultures, and `node design/mascots/natal/export.mjs`
checks every clip as `check-warriors` does and writes the pack to `design/mascots/natal/pack/`.

## Where the art lives

- `design/mascots/zeca/zeca.py` is the source: palette, parts (body, head poses, flight frames) and
  clips, the seasonal looks and the pieces the other looks are made of. Run it after a change; it
  writes `ui/src/character/zeca/zeca.json`, the tray frames in `app/icons/tray/`, and the review sheets `design/mascots/zeca/clips.png`
  and `design/mascots/zeca/looks.png`.
- A frame stacks parts at integer offsets, so a head pose or a blink is drawn once and reused.
- `ui/src/character/flock/` turns Zeca's rig into every other species at run time (`rig.ts` holds
  the transforms, `species.ts` the 23 species); nothing is generated or checked in for them.
- `ui/src/character/sprites.ts` draws frames and picks one by time; it knows nothing about vultures.
- Validate clips and the full sortie in the running application.
