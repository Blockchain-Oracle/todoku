# Todoku in an AI chat (loop)

GOAL:    a visitor sees, without sound or words to read, that you ask an AI in plain words, the real Todoku card appears in the chat, you change it right there, it gets Delivered; the same chat bridges to QIE; a terminal app gets the same answer as text.
OUTPUT:  HyperFrames, 1600 x 1200 (4:3: the chat column and its card fill the frame, so a card stays legible in a GIF), 30 fps. Deliverables: MP4 + WebM loops (landing), GIF 800 x 600 at 15 fps under ~4 MB (README, docs, MCP home), poster PNG. Light first; the dark loop after the dark captures exist.
TIME:    18.6 s x 30 = 558 frames. Silent on purpose: it loops muted on web pages and as a GIF (the check's film_silent warning is expected).
LOOK:    the product's own medium, Payday Paper: paper ground #f2efe9 (flat, no texture); one app window #ffffff, 1536 x 936 at (192, 72), radius 28, 1 px #ddd7cc, shadow 0 30 80 rgba(22,22,23,0.10). Ink #161617, body #454340, muted #66635e. Accent #ff5a1f only on the composer's caret, the live dot and the prompt mark. Funnel Display 600 for the one greeting (46 px, -2% tracking); Funnel Sans 400/500 for chat text (25 px user, 25 px assistant); Geist Mono 22 px in the terminal.
OBJECTS: the app tabs (Claude, ChatGPT, Codex: real logos on a paper track, the active one on a white pill); the composer (880 x 92, radius 24, placeholder "Ask anything", ink send button); the user's bubble (#efe9df, radius 22); the "Using Todoku" line (the Todoku mark, a 16 px spinner that becomes a tick); the Todoku cards as real 2x captures shown 600 px wide (bill quote, inline edit, edited to N1,000, Delivered; bridge quote); the terminal (#161617 panel 1100 px wide, radius 20).
MOTION:  arrivals expo.out 0.45 s with blur 8 -> 0 and y 18 -> 0; card swaps are a blur swap (out 0.14 s, in 0.16 s) on one stage; the thread scrolls power2.inOut 0.5 s; the tab pill slides power3.inOut 0.35 s; typing 30-34 ms a character; words of the assistant line 70 ms apart; exits 0.2 s.
SHOTS:
  0.0-0.5    the empty chat (Claude tab, greeting, composer) = the loop's first and last frame
  0.5-2.15   the ask types into the composer; send presses at 2.15
  2.2-3.9    the greeting blurs out, the bubble lands, "Using Todoku" spins then ticks, the assistant line arrives word by word
  3.9-5.6    the bill card arrives and holds (read: MTN, N500, Mum's line, QR)
  5.6-7.8    the amount opens in place (5.6), N1,000 is picked with "Edited · Update link" (6.6); the thread scrolls to keep the card whole
  7.8-9.0    Delivered (thread scrolls back)
  9.0-10.1   the second ask types: "Bridge 25 USDC from Base to QIE"
  10.1-13.2  the thread scrolls a page, "Using Todoku", the line, the bridge card (two routes, Connect wallet) holds 1.6 s
  13.2-13.4  the chat blurs out to the empty window
  13.4-13.75 the tab pill slides to Codex
  13.7-16.6  the terminal: the ask types, "Called todoku.quote", the real text answer line by line, holds 2 s
  17.8-18.6  the terminal blurs out, the pill slides back to Claude, the greeting and composer return (= frame 0)
BANNED:  the defaults in the skill's list; a redrawn card (only captures); a cursor, click rings or a hand; anything floating or pulsing while it's read; the logo docked in a corner; a dark void.
QA:      0.0 and 18.5 match; 4.5 (bill card whole and sharp); 6.9 (N1,000 and Update link readable); 8.5 (Delivered); 12.5 (bridge card whole); 16.0 (terminal answer readable); no clipped text at any sampled frame.
NOTE:    the Delivered capture predates the edit beat (N500, "Airtime for Mum"); after a real Test bill is paid on the v2 card, swap bill-delivered.webp for that capture (the cards are variables).
