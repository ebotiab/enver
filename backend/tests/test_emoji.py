"""What counts as one emoji (issue 163): the only thing a recipe's `emoji` may hold."""

import pytest

from enver.emoji import is_one_emoji


@pytest.mark.parametrize(
    "text",
    [
        "🍲",
        "🥗",
        "🍳",
        "☕",
        # With the variation selector that asks for the coloured drawing.
        "🍽️",
        "❤️",
        # Joined into one drawing: a person cooking, with a skin tone.
        "🧑‍🍳",
        "👩🏽‍🍳",
        # A flag is two regional indicators; the flag of a region, a flag and its tags.
        "🇪🇸",
        "\U0001f3f4\U000e0067\U000e0062\U000e0073\U000e0063\U000e0074\U000e007f",
        # Drawn like an emoji though Unicode files it under punctuation or arrows.
        "\u203c\ufe0f",
        "\u2194\ufe0f",
        # An emoji newer than this Python's Unicode tables, in the room kept for them.
        "\U0001faea",
    ],
)
def test_one_emoji_is_one_emoji(text: str) -> None:
    assert is_one_emoji(text)


@pytest.mark.parametrize(
    "text",
    [
        "",
        " ",
        "a",
        "Sopa",
        "7",
        "🍲🍲",
        "🍲 ",
        "🍲a",
        "x🍲",
        "🍲\n",
        "<b>",
        # Signs that are not drawings.
        "°",
        "№",
        "㎏",
        "■",
        "─",
        "⠁",
        # Half a flag, and a skin tone with nobody to colour.
        "\U0001f1ea",
        "\U0001f3fd",
        # Three regional indicators are a flag and a half.
        "🇪🇸🇪",
        # Only joiners and selectors: nothing to draw.
        "‍",
        "️",
        "🍲‍",
        "‍🍲",
        "🍲" + "‍🍳" * 8,
    ],
)
def test_anything_else_is_not(text: str) -> None:
    assert not is_one_emoji(text)
