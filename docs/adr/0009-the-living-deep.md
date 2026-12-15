# ADR 0009: The living Deep — families, hunters and a chronicle

- Status: accepted (owner direction, 2026-12-15)
- Extends: ADR 0008 §2 (The Deep)

## Context
The owner found the Deep "still very boring" next to a video of a week-long
evolution simulation ("I Simulated Evolution for a Week, and the Plants Grew
Teeth"), which they called extremely addictive, and asked for the pull that
makes people come back.

Why the video holds attention: named individuals whose families might be gone
in two minutes or last the week; an open question ("which family is still here
at the end?"); unscripted surprises (a plant has a child with jaws, hunters eat
a meadow from the inside, bodies start to spin); visible pressure (family
counters, boom and bust, extinction); the author only changes the world and
watches; a payoff that traces a creature back thousands of generations.

Why v0.3's Deep does not: evolution already runs (genomes, fitness by depth,
crossover), but invisibly. One birth per 20 minutes, the least fit leave
quietly, nothing has a name, nothing competes, nothing happens that you hear
about.

## Decision
1. **Families.** Every hatched founder starts a named family (a short name,
   deterministic from the seed). Offspring belong to the family of the parent
   that bred. Families compete for the tank's space and food; their sizes are
   recorded after every block (a census), so they rise, crash and can collapse
   back to the founder alone. Founders are never eaten and never crowded out
   while their line lives. A founder whose line has died out may retire to the
   reef once it has settled (it is not one of the six newest) and the tank is
   full, oldest first; it stays in the chronicle and the field guide. Without
   this a long-lived tank fills with lone founders and nothing can breed.
2. **Hunters can evolve.** A new gene, `bite`. Below 0.5 a creature grazes on
   the food focus brings; above it, it hunts smaller creatures of other families
   and breeds from what it catches, and goes hungry, and may starve, when it
   catches nothing. Sharks, eels, anglers, squid and octopus are born biting;
   anything else can get there by mutation, so a family of reef fish can grow
   teeth.
3. **Mutations are events.** Besides small drift, a child sometimes has one gene
   rolled again from scratch. When that gives a trait neither parent had
   (teeth, luminous, giant, swift, tiny, albino, recoloured), the newborn gets a
   name and the moment goes into the chronicle; a first in your tank says so.
4. **Life runs in ticks during the block it is fed by.** A block's focus is
   lived in 5-minute ticks at its end: food scales with focus quality (a murky
   block feeds less), grazers breed from food, hunters hunt, the hungry starve,
   and a crowded tank sends the least fit young out to the open ocean, those of
   the largest families sooner. Each species shares its own niche, so a common
   species does not out-breed the rest, and scarce prey is hard to find, so
   hunters cannot eat the tank empty. Pure and seeded in foci-core
   (`reef::life`), never continuous.
5. **The chronicle.** What happened is written as short entries ("Ivy's family
   doubled to 9", "A Sunny Tang was born with teeth. Call it Chomp", "Rex's
   hunters took 3 of Pip's", "Pip's line is down to Pip"), kept in the store.
   The hatch screen shows the block's episode under "While you focused"; the
   Deep shows the families (size now, a census sparkline, generations, how they
   live) and the chronicle.

## Retention without harm
The owner asked for an app people do not want to leave. The pull here is the
honest kind: something happened and you want to know what. It is aimed at the
moments foci already owns (block ends, breaks), not at keeping the panel open:
- the tank changes only when you focus, so wanting to see more means focusing more;
- nothing new appears mid-block (life is computed at the block's end), so there
  is no reason to peek during focus;
- no streak punishment beyond ADR 0008's shields, no timers that expire, no
  notifications, nothing for sale that changes life in the tank: pearls still
  buy decorations only.

## Consequences
- Migration 5: `family`, `name` and `fate` (crowded, eaten, starved, retired) on
  creatures, `chronicle` and `census` tables.
  Existing tanks are given families once (each line traced back to its founder).
- `Genome` gains `bite` (serde default keeps old rows valid).
- More events mean more strings; the chronicle text is written in foci-core so it
  is tested with the rules.
- Later (not in this change): choices that change the world at level-ups, a
  weekly "back a family" pick and season recap, a time-lapse of the block.
