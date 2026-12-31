# Undo of a large import is not refused on a busy server

24 Dec 2026 · branch `v2/c-undo-of-a-large-import-2`, from `v2/c-finance-points-before-real-data` (9782b213), which holds
`v2/c-typed-invoice-beside-import` · from the third go-live rehearsal, where 7 of 219 steps of one Undo were refused · no pull
request of its own. Decision V830; V831 and V832 were not used. It takes the place of `v2/c-undo-of-a-large-import` (6adffac0),
which started from an older view and can't be joined.

## What was wrong

- **Too slow, 4 of the 7.** Each Undo of a Finance entry asks twice whether anything now counts twice, over the whole company
  (V544). One join of `finance.counts_twice` compared every sale with every other one, and right after a load the database
  still believed the tables were nearly empty and compared all with all elsewhere too. The time grew with the square of the
  number of sales. On a busy machine a step passed the 8 seconds the app is given.
- **"Changed since", the other 3.** Not a fault of its own: a step is not undone while a newer step on the same rows still
  stands, and the newer one had just been cut off. The rehearsal's script went on after a refusal.

The rehearsal kept no log, so this is what made-up data shows, not a reading of that run. It gives the same two refusals.

## Measured

A local copy, made-up data: 568 organisations, three files read twice (4,400 stored rows, 2,700 sales).

| Undo of the same load                             | 446's code before | This base before                                          | This base after     |
| ------------------------------------------------- | ----------------- | --------------------------------------------------------- | ------------------- |
| One Finance step, quiet machine                   | 1.0 to 2.6 s      | over 7 s; 3 of the first 20 steps cut off, 3 more held up | 0.1 to 0.3 s        |
| First 520 steps, 32 other heavy queries beside it | 22 refused        | not run, refused already when quiet                       | none; slowest 2.1 s |

So the two Finance changes under it should not go live without this one. The check alone, with 12,000 sales just loaded: 0.2 s.
Finance's Checks page reads the same list without the setting: 2.6 s until the database has counted its tables again (it does so
by itself, normally within a minute or so of a load), 0.3 s after.

## What it finds is the same

The OR of the join became two joins that can never both hold. On 1,500 made-up units with many shared and empty numbers the old
and the new give the same 4,514 pairs. TWC-01 to TWC-04 stay green, and their breaks are still caught.

## If an Undo stops partway all the same

- Nothing is half undone: a refused step is taken back whole, and the same step can be pressed again.
- The client file's page stops at the first refusal, says why, and its Undo goes on from there.
- Finance imports have no one Undo for the whole load: each file of each organisation is a line in Activity with its own Undo.
  A refused line keeps its Undo. Begin with the newest line.

## Database

`20261225211000_finance_the_double_count_check_stays_fast.sql`: one view and a setting on two functions. No table, right or row
changes. It may stand before or after a registry sync. Whoever writes `finance.twice_now` or `finance.refuse_twice` again has
to give them `enable_nestloop = off` again; TWC-05 goes red if the join is put back.
