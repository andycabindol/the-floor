Design Style

The visual language of this Family Feud build, written so a new game can reuse it. It's a simplified, black-and-white, light-mode style with strong type hierarchy, two screens (a big shared screen and a phone controller), and sound that does most of the emotional work.

1. Principles





Black on white, nothing else. Color is reserved for one signal: the red strike X. Everything else is ink, paper, and grey.



Remove before you add. If a control, label, or line doesn't help the person in the moment, cut it. The TV shows only the question, the board, and the scores. The phone shows only the next action.



Hierarchy comes from weight and size, not decoration. No shadows, gradients, rounded corners, or icons for decoration. Borders are 1–3px solid black.



The shared screen is for the room; the phone is for the operator. The TV is large, centered, and readable from across a room. The phone is dense, thumb-sized, and never shows anything the audience shouldn't see yet.



Every state change gets a sound and a motion cue, not just a text change. Keep both short.

2. Tokens

Copy these into :root:

:root {
  --ink: #000;        /* all text, borders, filled states */
  --bg: #fff;         /* page and surfaces */
  --dim: #666;        /* secondary text, sub-labels */
  --line: #000;       /* default border */
  --soft: #eee;       /* pressed / completed states */
  font-family: 'DM Sans Variable', 'DM Sans', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif;
  color-scheme: light;
}

Disabled controls use #aaa for text and border. The only accent is #e3000f (red), used only for strike marks.

Borders are 1px on controls and surfaces, 2px on board tiles and cells, and 3px on the one "question" box on the TV.

Spacing: 10px gap is the default; 14px phone padding; 2vh / 3vw on the TV board. Corners are square (border-radius: 0) everywhere.

3. Typography

One family: DM Sans (self-hosted variable font via @fontsource-variable/dm-sans). Never mix in a second family.







Role



Size



Weight



Case / notes





Hero title (TV pre-game, "FAST MONEY")



clamp(3rem, 11vw, 10rem)



800



UPPERCASE, line-height 1





Team names / subtitle under hero



clamp(2rem, 6.5vw, 5.5rem)



400



line-height 1.1, tight tracking





"vs" between names



same



300, dim



never bold it





Question on TV



clamp(1.4rem, 3.6vw, 3rem)



800



centered in a 3px box





Board tile (face)



clamp(1.4rem, 3vw, 2.4rem)



800









Board tile (answer, revealed)



clamp(1rem, 2.4vw, 2rem)



800



UPPERCASE on black





Scores



clamp(1.2rem, 3vw, 2.4rem)



700



number is 1.5×





Phone heading (question)



1.25rem



700









Phone list item



1.1rem



600









Section label (h3)



0.8rem



700



UPPERCASE, 0.06em tracking, dim





Secondary / helper text (small)



0.85rem



400



dim

The hierarchy rule: on any pre-game or title screen, the name of the thing is bold and uppercase, and the supporting names beneath it are light (400). Don't bold both. Don't change the weight of separators.

Text alignment is centered on TV screens and left-aligned on phone and form screens.

4. Layout

TV (shared screen)





Full viewport, min-height: 100dvh, padding 2vh 3vw.



Use vw/vh and clamp() for every size so it scales to any TV.



Pre-game and intermission screens center the content both ways (.center.hero).



One primary focal point per screen. The question box is the focal point during a round.

Phone (controller)





Max width 560px, centered; body padding 14px.



Sticky top bar: team A score | context label | team B score.



Content is a vertical stack of full-width, 56px-minimum tap targets.



Primary action sits in a fixed bottom bar (min-height: 52px, flex: 1).



Collapse secondary things into <details> (summary padded 8px). Hide advanced options until asked.

Forms and setup pages





Max width 720px; bottom "start bar" fixed to the viewport.



Labels sit above inputs in dim 0.85rem text.

5. Components

Buttons





Default: white, 1px black border, 600 weight, 10×14px padding.



Primary: solid black, white text. One primary per screen.



Pressed: --soft background.



Disabled: grey text and border, no fill.



Link-style: no border, underlined, regular weight.

Inputs





Square, 1px black border, 16px font (prevents iOS zoom). Phone inputs are 52px tall, 18px font.



Checkboxes and radios use accent-color: #000.

Lists and rows





Phone items (h-item): number on the left in 800 weight, text in the middle, value on the right. Completed items get --soft background, grey text, and a line-through.



Setup/picker rows: 1px top border between rows, no card backgrounds.

Messages and toasts





Inline notice: 1px bordered box, 0.9rem text.



Toast: solid black bar, white text, floats above the bottom bar, auto-dismisses after about 4.5s.

Modals





Full-screen overlay at 90% white, centered box with 1px black border, 16px padding.



Always two buttons: Cancel (autofocused) and the confirm action. The confirm action states the outcome ("Restart", "New game"), not "OK".

Board tiles (TV)





Two-sided: face shows the number or blank; back is solid black with white uppercase answer text and points on the right.



Flip is a 0.5s rotateX, 180°. Reduced-motion users get no transition.

Strike X (TV)





Full-screen overlay at 75% white, big red X in SVG with a black outline underneath.



Motion: scale from 0 → overshoot 1.3 → 0.88 → 1.07 → 0.98 → 1 (a bounce), hold, then shrink to 0.85 and fade out over 1.5s.

Points takeover (TV)





Full-screen, two equal columns with a 2px black divider.



Team name in dim regular weight; winner turns bold black.



Score is huge, tabular numerals, counts up to the new total, then the page fades out over 4.6s.

Fast Money grid (TV)





Columns: question (2fr), player A (1.4fr), player B (1.4fr). Filled cells are black with white uppercase text.

Mute / sound toggle





Small 12px text button, top-right, 50% opacity (100% on hover). Never a big icon.

6. Motion





Only transform and opacity. No layout animation.



Durations: flips 0.5s, strike 1.5s, takeover 4.6s, fades 1s.



Use easing that overshoots for the strike, linear-ish ease for fades.



Respect prefers-reduced-motion: turn off flips, keep the strike's background fade.



Sequence reveals with a 2s gap between items when several answers are revealed after an award.

7. Sound

Sound is part of the style. Keep clips short, trimmed to the moment the sound starts, and lightly faded out.







Event



Sound





Wrong answer / strike



Buzzer





Correct answer revealed



Ding





Reveal text (before points)



Flip





Zero points



Zero sound





Repeat / try again



Buzzer-style





Waiting screen and intro screen



Looping theme





Fast Money answering



Looping Fast Money music

Rules:





Browsers block audio until the first tap, so unlock audio on the first pointer or key event.



Music fades in over 0.4s and out over 1s, and sits at 60% gain under sound effects.



Mute state persists in localStorage.



Sound plays on the TV only. The phone stays silent.

8. Copy





Short, plain verbs: "Start round 1", "Reveal answers", "Award to Team 1".



Button labels name the outcome, not the mechanism.



Helper text is one short sentence in dim text.



Use plain, neutral statements and no exclamation marks. Write "Wrong PIN." not "Oops, that's not right!"



Show what the audience sees and what the operator sees as different things. Say which one in the helper text when it matters.

9. Do / Don't

Do:





Use one family, one color (black), one accent (red, strikes only).



Use weight and size to rank things.



Keep TV text large enough to read from across the room.



Keep phone tap targets at least 52px tall.



Put one primary action per screen.

Don't:





Add gradients, shadows, rounded corners, emoji, or icons for decoration.



Bold two lines that are meant to read as a pair.



Show answers on the TV before the operator reveals them.



Use a second accent color for "success" or "error".



Use modal dialogs for anything that isn't destructive or irreversible.

10. Checklist for a new game





Tokens copied; font-family set to DM Sans.



Hero title is bold, uppercase; subtitles are regular weight.



TV sizes use clamp() with vw/vh.



Phone primary action is a fixed bottom bar, 52px+ tall.



Only one primary button per screen.



Destructive actions open a confirm modal.



Every reveal and strike has a sound and a motion cue.



Audio waits for the first tap; mute toggle is top-right.



prefers-reduced-motion is respected.



Nothing the audience shouldn't see is rendered on the TV.

