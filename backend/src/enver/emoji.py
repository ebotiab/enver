"""What counts as one emoji: the only text a recipe's `emoji` may hold. Pure code.

A recipe's emoji is drawn next to its name wherever the recipe shows, so it must be one drawing
and nothing else: no words, no spaces, no second emoji. There is no list of emojis here; the check
is by where each character lives in Unicode:

- one pictograph (`🍲`), or one flag (two regional indicators), starts the emoji;
- a variation selector, a skin tone or the tags of a flag of a region may follow a pictograph;
- a zero-width joiner glues another pictograph to it (`🧑‍🍳` is a person joined to a pan).

A pictograph is a character of the blocks Unicode keeps for emojis and symbols drawn like them,
including the room left there for the emojis of later years: a phone newer than this code still
gets its new emojis accepted. Letters, digits, punctuation and plain signs (`°`, `№`) are not.
"""

#: Glues two pictographs into one drawing.
JOINER = chr(0x200D)
#: The longest emoji in use (a family, a flag of a region) stays well under this many characters.
MAX_LENGTH = 16
#: The most pictographs one drawing joins (a family of four).
MAX_JOINED = 4

#: The blocks of pictographs: (first, last) code points.
_PICTOGRAPHS = (
    (0x1F000, 0x1FAFF),  # Emoticons, food, transport, objects, and the room left for more.
    (0x2600, 0x27BF),  # Miscellaneous symbols and dingbats.
    (0x2300, 0x23FF),  # Technical: the watch, the alarm clock.
    (0x2B00, 0x2BFF),  # Stars and thick arrows.
    (0x2190, 0x21FF),  # Arrows.
    (0x203C, 0x203C),  # Double exclamation mark.
    (0x2049, 0x2049),  # Exclamation question mark.
    (0x3030, 0x3030),  # Wavy dash.
)
_VARIATION_SELECTORS = (0xFE0E, 0xFE0F)
_SKIN_TONES = (0x1F3FB, 0x1F3FF)
_TAGS = (0xE0020, 0xE007F)
_REGIONAL_INDICATORS = (0x1F1E6, 0x1F1FF)


def _within(char: str, block: tuple[int, int]) -> bool:
    return block[0] <= ord(char) <= block[1]


def _is_regional_indicator(char: str) -> bool:
    return _within(char, _REGIONAL_INDICATORS)


def _is_modifier(char: str) -> bool:
    """A variation selector, a skin tone, or a tag (what spells the region of a flag)."""
    return ord(char) in _VARIATION_SELECTORS or _within(char, _SKIN_TONES) or _within(char, _TAGS)


def _is_pictograph(char: str) -> bool:
    """A character that is drawn, and can start an emoji or be joined to one."""
    return (
        any(_within(char, block) for block in _PICTOGRAPHS)
        and not _is_regional_indicator(char)
        and not _is_modifier(char)
    )


def is_one_emoji(text: str) -> bool:
    """Whether `text` is exactly one emoji: one drawing, with nothing before, after or between."""
    if not text or len(text) > MAX_LENGTH:
        return False
    if all(_is_regional_indicator(char) for char in text):
        return len(text) == 2
    pictographs = 0
    #: What the next character must be: a pictograph, at the start and after a joiner.
    needs_pictograph = True
    for char in text:
        if needs_pictograph:
            if not _is_pictograph(char):
                return False
            pictographs += 1
            needs_pictograph = False
        elif char == JOINER:
            needs_pictograph = True
        elif not _is_modifier(char):
            return False
    return not needs_pictograph and pictographs <= MAX_JOINED
