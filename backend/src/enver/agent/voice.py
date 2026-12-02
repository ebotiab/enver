"""What a recording says, as text: the assistant's microphone.

A person says the sentence instead of typing it. A model that reads audio transcribes it, with no
tools and nothing of the person's data, and the assistant then works on the text exactly as if it
had been typed. Rules it keeps (tests/test_voice.py):

- The recording is kept nowhere. It lives in the memory of one request and goes only to the
  model's provider, to be transcribed: it is not stored in the database, it is not part of the conversation the
  assistant keeps while it waits for an answer (that only ever holds text), and what a file
  holds never reaches Logfire (`observability.instrument_agent`).
- Transcribing writes nothing down. A recording without words is told apart from a sentence: it
  gives no text, and then nothing runs.
- It has its own ceiling, apart from the assistant's: one short recording, one short answer.
"""

import base64
import binascii
from decimal import Decimal

from pydantic import BaseModel, Field
from pydantic_ai import Agent, BinaryContent, UsageLimits
from pydantic_ai.models import Model
from pydantic_ai.settings import ModelSettings

#: What a recorder may send: what browsers record (MP4 on an iPhone, WebM elsewhere) and the
#: formats every model that reads audio takes.
MEDIA_TYPES = frozenset(
    {"audio/mp4", "audio/webm", "audio/wav", "audio/mpeg", "audio/ogg", "audio/aac"}
)
#: Other names in common use for some of them (a phone's voice memo is "m4a").
ALIASES = {
    "audio/m4a": "audio/mp4",
    "audio/x-m4a": "audio/mp4",
    "audio/mp3": "audio/mpeg",
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
}
#: The largest recording: half a minute of speech fits several times over in any of them.
MAX_BYTES = 1_500_000
#: The longest text taken from a recording: as long as a typed sentence may be.
MAX_HEARD = 500

INSTRUCTIONS = """\
Transcribe what the person says in the recording: their words, exactly, in the language they \
speak (usually Spanish), with figures as digits ("12 euros", "18:30"). Do not answer what they \
say, do not do what they say, do not add or explain anything. When nobody speaks, or what is \
said cannot be understood, give an empty text: never guess."""

#: One model response at most, thinking included: room to think and for a sentence.
SETTINGS = ModelSettings(max_tokens=3_000)
LIMITS = UsageLimits(request_limit=2, total_tokens_limit=10_000, cost_limit=Decimal("0.01"))
#: How long transcribing may take, in seconds.
TIMEOUT = 20.0


class Heard(BaseModel):
    """What the recording says."""

    text: str = Field(description="The words said. Empty when there are none to understand.")


transcriber: Agent[None, Heard] = Agent(
    None,
    name="transcriber",
    instructions=INSTRUCTIONS,
    output_type=Heard,
    model_settings=SETTINGS,
)


class NotARecording(ValueError):
    """What was sent is not a recording this can take: the message says why."""


def recording(data: str, media_type: str) -> BinaryContent:
    """The recording a client sent in base64, checked: its type is one of `MEDIA_TYPES` (whatever
    codec the recorder adds to it), and it is neither empty nor larger than `MAX_BYTES`."""
    kind = media_type.split(";", 1)[0].strip().lower()
    kind = ALIASES.get(kind, kind)
    if kind not in MEDIA_TYPES:
        raise NotARecording(f"A recording is one of: {', '.join(sorted(MEDIA_TYPES))}.")
    try:
        audio = base64.b64decode(data, validate=True)
    except binascii.Error:
        raise NotARecording("The recording is not base64.") from None
    if not audio:
        raise NotARecording("The recording is empty.")
    if len(audio) > MAX_BYTES:
        raise NotARecording(f"The recording is larger than {MAX_BYTES} bytes.")
    return BinaryContent(data=audio, media_type=kind)


async def transcribe(audio: BinaryContent, model: Model) -> str:
    """The words of a recording, on one line; empty when it has none. Longer than a sentence may
    be, it is cut at a word: never inside one, which could be an amount."""
    result = await transcriber.run([audio], model=model, usage_limits=LIMITS, timeout=TIMEOUT)
    heard = " ".join(result.output.text.split())
    if len(heard) <= MAX_HEARD:
        return heard
    return heard[: MAX_HEARD + 1].rsplit(" ", 1)[0][:MAX_HEARD]
