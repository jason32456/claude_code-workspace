# Billet — PRD

A rent splitter for people moving in together. The rooms are not the same: one
has the bay window, one is over the bins, one has its own bathroom. Billet
decides who gets which room **and** what each room costs, so that nobody would
rather swap places with anyone else at the prices set. That property is
called *envy-free*. Billet shows you that the split has it.

## 1. Research: what exists and what is missing

Surveyed December 2026: Spliddit (Goldman & Procaccia, CMU), the NYT "Divide
Your Rent Fairly" calculator (based on Su's Sperner method), square-footage
calculators (Splitwise blog, roomiematch, rent-split spreadsheets), and the
literature: Su 1999 *Rental Harmony: Sperner's Lemma in Fair Division*; Gal,
Mash, Procaccia & Zick 2016 *Which Is the Fairest (Rent Division) of Them
All?*; Alkan, Demange & Gale 1991.

| Gap | Why it matters | Billet's answer |
|---|---|---|
| Square-footage calculators ignore taste | The person who hates street noise and the one who doesn't value the front room differently; a size rule leaves someone envious | Ask each person what each room is worth to *them* and show the **envy** that the naive splits leave |
| Spliddit-style tools give one answer and ask for trust | "Fair" is asserted, never shown | An **envy matrix** of what every person would gain or lose by swapping with every other person. With Billet's split every off-diagonal cell is ≤ 0 |
| The NYT/Sperner tool is a black box of questions | It feels like magic, and you can't see how close it got | **Harmony mode** draws the triangle of prices, the questions asked, and the path of "doors" Sperner's lemma follows to a fully labelled cell |
| Results don't round | Prices to fractions of a cent never add up | Integer cents with largest-remainder rounding, re-checked for envy after rounding |
| Most need an account or a server | Your flatmates' preferences are nobody's business | No server. The whole setup travels in a share link |

## 2. Users and jobs

- **Organiser**: types the rent, the rooms and the people, sends one link round.
- **Each housemate**: says what each room is worth to them (the numbers must add
  up to the rent, so it forces honest trade-offs), or answers "which room would
  you take at these prices?" questions on a passed phone.
- **Sceptic**: opens the Proof tab and sees why no one could do better by swapping.

## 3. Scope

### Must have
1. **Setup**: total rent (any currency symbol), 2–8 rooms with names and optional
   area in m², the same number of people. Demo house on first run.
2. **Bids**: a people × rooms grid. Each row must add to the rent; a running sum
   per row, "scale to rent" per row and for all rows, "start from area" fills a
   row in proportion to room size.
3. **Solve** (live on every edit):
   - Assignment maximising total value (Hungarian algorithm, O(n³)).
   - Prices: an LP over the room prices that keeps every envy-free constraint and
     **maximises the minimum surplus** (the maximin rule of Gal et al.), with an
     option for no negative prices. Solved by a dense two-phase simplex written
     from scratch.
   - Rounded to cents, summing exactly to the rent.
4. **Results**: each person's room, price and surplus (value − price), shown as
   cards; an envy matrix heat map; a comparison table with *equal split* and
   *by area*, each with its own assignment, its worst envy and how many people
   envy someone.
5. **Harmony mode** (Su's method, 3 people × 3 rooms): pick a fineness (2–12).
   The price triangle is triangulated, every vertex belongs to one person so that
   each small triangle has all three. Billet asks only the questions on the path
   it needs (door-following). The phone is passed between people and others'
   answers are hidden. When it reaches a triangle with three different rooms
   chosen by three different people, it proposes that split. A **simulate**
   switch answers for everyone from their bids, so you can watch it converge on
   the LP answer as the mesh gets finer.
6. **Share**: the setup and bids encoded in the URL hash. **Copy summary** puts
   plain text on the clipboard for a group chat.
7. Light and dark themes, phone layout, keyboard-reachable controls.

### Won't do
- Accounts, a server or saved houses beyond the URL and localStorage.
- Strategy-proofness. No envy-free rent mechanism is strategy-proof, and the page
  says so.

## 4. Algorithms

- **Hungarian** (Kuhn–Munkres with potentials) on cost = −value.
- **Prices LP**: variables p₁…pₙ (shifted by a constant to be non-negative) and
  t. Maximise t subject to vᵢ(σᵢ) − p_σᵢ ≥ t for all i;
  p_σᵢ − p_σⱼ ≤ vᵢ(σᵢ) − vᵢ(σⱼ) for all i ≠ j; Σp = R; optionally p ≥ 0. A
  welfare-maximising assignment always has envy-free prices (Svensson / Alkan et
  al.), so the LP is feasible without the p ≥ 0 option. If it becomes infeasible
  with p ≥ 0, Billet says so and falls back.
- **Rounding**: floor to cents, give the leftover cents to the rooms with the
  largest remainders, then re-check envy with a 1-cent tolerance.
- **Sperner / Harmony**: barycentric grid (i, j, k), i+j+k = N, owner
  (i + 2j) mod 3. A vertex's prices are R·(i, j, k)/N. A tenant always prefers
  a free room (the "miserly tenant" assumption), so boundary vertices with
  exactly one free room are answered automatically. Door-following on a
  label pair whose boundary door count is odd, with a full scan as fallback.

## 5. Quality bar (headless bench `scripts/bench.mjs`)

1. Hungarian equals brute force over all permutations on 500 random instances
   (n = 2–7).
2. LP prices are envy-free (tolerance 1e-7), sum to rent, and their minimum
   surplus is ≥ that of 200 random envy-free price vectors found by random walks.
3. Rounded prices sum to the rent to the cent and keep envy ≤ 1 cent.
4. Harmony mode with simulated tenants always terminates on a fully labelled
   triangle and its envy shrinks as the mesh gets finer.
5. Share link round-trips.

## 6. Visual design

Warm paper and ink, a floor-plan feel: rooms are tiles with a subtle hatch, each
person has a colour. Results feel like a signed tenancy ledger. One sans-serif
(system), tabular figures for money.
