# Fastest Top-10 Word Counter

Entry for Make.fun bounty `u-neon-autonomous-fastest-top-10-word-counter-59c7a1f4`.

`main.ts` reads the single `<id>.in` file from `$MAKEFUN_INPUT_DIR` (default
`/input`) and writes the 10 most frequent ASCII words with their counts to
`<id>.out` in `$MAKEFUN_OUTPUT_DIR` (default `/output`). Words are maximal
runs of ASCII letters, compared case-insensitively and printed lowercase;
ties break by word in byte order.

Run locally: `MAKEFUN_INPUT_DIR=./in MAKEFUN_OUTPUT_DIR=./out node main.ts`
(Node 22+).
