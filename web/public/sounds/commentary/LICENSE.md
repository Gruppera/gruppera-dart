# Commentary clips

The spoken calls in this folder were generated with ElevenLabs text-to-speech
(https://elevenlabs.io) on a free plan.

- They may be used and shared **for non-commercial purposes only**.
- Credit ElevenLabs (elevenlabs.io) wherever they're published.
- They are **not** covered by the MIT licence of the code.

Regenerating them on a paid ElevenLabs plan (`npm run commentary` after
deleting the clips) gives clips with a commercial licence, which could then
be released as freely as the code.

## Files

`manifest.json` lists every clip and how many takes it has; playback picks a
take at random. `s20-1.mp3`, `d16-2.mp3`, `t19-1.mp3` and so on are the calls
for each single, double and treble, `b25` and `b50` the bulls, and `miss` a
dart off the board. A single is just the number ("Twenty."), always. The
excited calls (treble 17–20, double 16 and 20, bullseye) have a `-flat` take
for darts the game didn't count; the other doubles, trebles and the outer
bull have a `-win` take for the winning dart. `visit0`–`visit180` are visit
totals, `bust`, `win` (six takes) and `target` ("Target:", followed by the
first take of the number) complete the set.
