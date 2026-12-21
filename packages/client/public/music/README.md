# Music

Each Precinct Assault arena's own track, as the original plays it:
`<Mission>.flac` for Conft, Slim, Mp, Joke, Hk and Ovmp. The engine's own samples
— 8-bit unsigned PCM, stereo, 14260 Hz (`snd_music_open` 0x004324a0
creates the buffer so; the RE repo's `extract_music.py` writes the stream's
bytes as they are fed to it).

Packed as FLAC, which is lossless, by `tools/generators/importFcopAudio.ts`: decoded
to 8-bit PCM each file is the original's bytes again. It is two thirds of the size; the arena that
plays each is in `src/audio/fcopAudio.generated.ts`. The music starts when a
match has loaded, loops without a fade, stops in the pause and is ducked under
speech, as the original's does.

Provenance in `CREDITS.md`.
