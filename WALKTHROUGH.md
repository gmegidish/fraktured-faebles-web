# Walkthrough

**Spoilers.** A 120-move winning route, worked out from the puzzle rules in `text/rules.js`. It also wins on the
original 1985 program.

## Route

1. **Rip (S, W):** search him, take the key, turn it, say WENDI, then wake him.
2. **Beggar (E, N, E, E):** give him the key; you get a card.
3. **Gramma's (E):** take the NO-DOZ. Give it to Rip (W, W, W, S, W) and take the comb.
4. **Goldilocks (E, N, W):** give her the comb and take the packet.
5. **Treetop (E, up, up):** open the packet and use the salt on the bird. Go down, take the egg, say ARACADARA,
   take the hive.
6. **Golf (down, drop the card, N):** give the pig the egg and take the sign. Go N, take the pole, give the rabbit
   the watch, then take the string and letter.
7. **Baby Bear (S, S, W, N, N):** give him the hive, put honey on the letter, push him, take the pin.
8. **Wolf (S, S, E, E):** put the letter on the sign and show it to the wolf. Search the basket, drop the sign,
   take the apple.
9. **Gramma (E, E):** give her the apple, then take the worm and the apple.
10. **Pond (W, W, W, S):** string on pole, pin on string, worm on pin. Fish, and take the fish.
11. **Papa Bear (N, W, N):** give him the fish.
12. **Branch (S, E, take the card, up, out on the branch):** drop everything; it lands in Gramma's backyard.
    Take the bug.
13. **Frog (W, down, S):** give it the bug, then kiss it. You're now a frog.
14. **Password (N, N, N, into the hole):** read the etchings. The last three characters are random each game.
15. **Prince (up, S, S, S, swim, E):** say the password.
16. **Backyard (N, W):** take the pole, apple and card.
17. **Tea party (E, E):** give the Hatter the card, drop the apple, blow out the candle.
18. **Brambles (W):** search them, eat the mint, vault with the pole, and kiss Beauty.

## Ways to get permanently stuck

- **Meeting the beggar without the key:** he leaves for good once you walk away.
- **Giving him the key before saying WENDI:** you still get the card, but the mint never appears.
- **Jumping in the pond while human:** the frog is scared off for good.
- **Leaving the apple out of the tea party:** there's no mint when you search the brambles.

Kissing Beauty without eating the mint gets you thrown out.

## The same route as typed commands

Replace `???` with the password from the etchings.

```
S, W, SEARCH RIP, GET KEY, TURN KEY, SAY WENDI, WAKE RIP, E, N, E, E, GIVE KEY, E, GET NO-DOZ, W, W,
W, S, W, GIVE NO-DOZ, GET COMB, E, N, W, GIVE COMB, GET PACKET, E, UP, UP, OPEN PACKET, USE SALT,
DOWN, GET EGG, SAY ARACADARA, GET HIVE, DOWN, DROP CARD, N, GIVE EGG, GET SIGN, N, GET POLE,
GIVE WATCH, GET STRING, GET LETTER, S, S, W, N, N, GIVE HIVE, PUT HONEY, MOVE BABY, GET PIN, S, S, E,
E, PUT LETTER, SHOW SIGN, SEARCH BASKET, DROP SIGN, GET APPLE, E, E, GIVE APPLE, GET WORM, GET APPLE,
W, W, W, S, PUT STRING, PUT PIN, PUT WORM, CATCH FISH, GET FISH, N, W, N, GIVE FISH, S, E, GET CARD,
UP, GO BRANCH, DROP ALL, GET BUG, W, DOWN, S, GIVE BUG, KISS FROG, N, N, N, ENTER HOLE,
LOOK ETCHINGS, UP, S, S, S, SWIM, E, SAY ???, N, W, GET POLE, GET APPLE, GET CARD, E, E, GIVE CARD,
DROP APPLE, BLOW CANDLE, W, SEARCH BRAMBLES, EAT MINT, VAULT BRAMBLES, KISS BEAUTY
```
