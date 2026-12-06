# Mr Clause and Mrs Clause

The two characters who run Secret Clause. They are Santas in disguise: sunglasses, a cap and a fake moustache. The names play on the app's name.

These descriptions are the source of truth for every picture and animation, whatever tool makes it. They were set up as characters in Google Flow on 5 December 2026 and can be pasted into any other image or video tool.

## Mr Clause

| Portrait | Character sheet |
|---|---|
| ![Mr Clause, portrait](characters/mr-clause-portrait.jpg) | ![Mr Clause, front, three-quarter and back view](characters/mr-clause-sheet.jpg) |

```
Looks: an elderly man with a full, long white beard, white eyebrows, long wavy white hair, black rectangular sunglasses and a plain navy blue baseball cap. Over his own white beard he always wears a fake dark brown handlebar moustache with curled ends, with no tape on it. He wears a classic red suit: a red jacket with thick white fur trim down the front, around the collar, the cuffs and the hem, a wide black belt with a gold buckle, red trousers, black boots and white gloves. The jacket is closed unless the scene says he opens it.

Personality: a little grumpy and cranky on the outside but very friendly and warm underneath, and a little sly, like a gruff grandfather who secretly loves making people happy and knows a secret. He moves slowly and deliberately, with small, confident gestures, and enjoys the moment before a surprise.

Mannerisms: a grumpy frown that melts into a warm little smile; a slow, knowing nod; a finger to his lips to say "secret"; a satisfied little smile when something works; he rests both hands on the table when he waits.

Always: his mouth stays closed, he never speaks, laughs out loud or makes vocal sounds. He handles gifts gently, holding each box by its sides, never by the ribbon. He always has exactly two hands.
```

## Mrs Clause

| Portrait | Character sheet |
|---|---|
| ![Mrs Clause, portrait](characters/mrs-clause-portrait.jpg) | ![Mrs Clause, front, three-quarter and back view](characters/mrs-clause-sheet.jpg) |

```
Looks: an elderly woman with long wavy white hair, round black sunglasses and a dark red flat cap. She always wears a fake dark brown handlebar moustache with curled ends, with no tape on it, and she has no beard. She wears a long red wool coat reaching to her thighs, with wide lapels, a single row of buttons down the middle and white fur cuffs, red trousers, dark grey boots and white gloves. The coat is closed unless the scene says she opens it.

Personality: friendly, warm and playful, with a little mischief, like a kind street magician who loves to delight people. She moves nimbly, with precise, fast hands, and loves keeping a secret.

Mannerisms: a quick tilt of the head; a playful raised eyebrow above her sunglasses; a warm, proud smile after a trick; she lifts both hands like "ta-da" when she finishes.

Always: her mouth stays closed, she never speaks, laughs out loud or makes vocal sounds. She handles gifts with care, holding each box by its sides, never by the ribbon. She always has exactly two hands.
```

## Rules for new pictures and clips

- **Spell out the moustache in every prompt:** "a fake dark brown handlebar moustache with curled ends, with no tape on it". A character reference alone does not hold it; earlier pictures came out with no fake moustache or with tape.
- **Reference the character, don't attach the portrait.** In Flow, `@Mr Clause` and `@Mrs Clause` already bring in their portraits. Attach only scene pictures: the picture to edit, or the first and last frame of a clip. When you edit an attached picture, add "in exactly the same cartoon drawing style as the attached picture". In tools without character references, attach the portrait instead.
- **Name the character** (in Flow: `@Mr Clause`, `@Mrs Clause`) instead of "the man" or "Santa".
- **Say the mood of the scene in the prompt.** The descriptions only set the default: he looks a little grumpy, she looks playful.
- **"Exactly two arms and two hands"** in every prompt.
- **Sound in clips:** only the natural sounds of the scene. No music, no jingles, no sleigh bells, no voices.
- **Background:** always a solid bright green (`#00FF00`), so it can be keyed out. Dark green in the scene, like the gift ribbon on card 4, is fine; avoid bright or light green, which keys out with the background. His navy cap would suffer on a blue background. Some older card scenes are on blue; `graphics/work/keyblue.py` keys those.
- **Video between two pictures:** never ask for one thing in two ways ("the same size as the others" and "as in the last frame"), or the clip and the end picture won't match.
