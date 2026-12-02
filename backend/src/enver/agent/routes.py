"""/api/assistant: one sentence for the assistant, typed or said, and what it wrote down back.

A sentence is answered within the limits of one run (`assistant.LIMITS`, `assistant.TIMEOUT`)
and of one person (`SENTENCES_AN_HOUR`). The answer carries what the assistant says and, apart
from it, what was really saved (`changes`, written by the server): a client shows both. When
something was saved before a run failed, the answer still says so; it never reads as "nothing
happened" after a change.
"""

import datetime as dt
import uuid
from typing import Annotated

import logfire
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, StringConstraints, model_validator
from pydantic_ai import BinaryContent
from pydantic_ai.exceptions import (
    ModelAPIError,
    OutputTokenLimitExceeded,
    RunTimedOut,
    UnexpectedModelBehavior,
    UsageLimitExceeded,
    UserError,
)
from pydantic_ai.models import Model

from ..api import profile
from ..api.deps import ConnectionDep
from ..api.mcp_tools import Caller
from ..auth import limits
from ..auth.deps import CurrentUser
from ..settings import get_settings
from . import assistant, conversations, voice
from .model import resolve_model, resolve_voice_model
from .tools import Change, Deps

router = APIRouter(tags=["assistant"])

#: How many sentences one person may send in an hour: a burst of this many, then one every two
#: minutes. With the limits of a run, it bounds what an account can spend.
SENTENCES_AN_HOUR = 30
#: The longest sentence: a few things to write down, not a document.
MAX_SENTENCE = 500

#: What the person reads when a run stopped after saving something. In Spanish, like everything
#: the assistant says.
UNFINISHED = "No he podido terminar, pero esto sí ha quedado apuntado."
#: What they read when a recording had no words to understand.
NOT_HEARD = "No he entendido la grabación. Dilo otra vez, o escríbelo."


class AssistantStatus(BaseModel):
    #: Whether the assistant can be used: it has a model, and the model has its key.
    enabled: bool
    #: Whether it also listens: a sentence can be sent as a recording.
    voice: bool


class Recording(BaseModel):
    # Base64 is a third longer than what it holds.
    data: str = Field(
        max_length=voice.MAX_BYTES * 4 // 3 + 4, description="The recording, in base64."
    )
    media_type: str = Field(
        max_length=100,
        description="Its type, as the recorder names it: audio/mp4, audio/webm;codecs=opus…",
    )


class Sentence(BaseModel):
    """What to write down: typed (`text`) or said (`audio`), one of the two."""

    text: (
        Annotated[
            str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_SENTENCE)
        ]
        | None
    ) = Field(default=None, description="What to write down, as the person would say it.")
    audio: Recording | None = Field(
        default=None,
        description="The same, said: a recording of up to half a minute. It is transcribed, "
        "answered in `heard`, and kept nowhere.",
    )
    conversation: uuid.UUID | None = Field(
        default=None,
        description="The `conversation` of the answer this replies to, when the assistant asked.",
    )

    @model_validator(mode="after")
    def _one_of_the_two(self) -> Sentence:
        if (self.text is None) == (self.audio is None):
            raise ValueError("Send either text or audio.")
        return self


class Answer(BaseModel):
    #: What the assistant says: what it wrote down, or a question.
    reply: str
    #: What was saved, as the API saved it. Empty when nothing was.
    changes: list[Change]
    #: Set when `reply` is a question: send the person's answer with it. It lasts a few minutes.
    conversation: uuid.UUID | None
    #: What was understood of a recording; null for a typed sentence. Empty when it had no words:
    #: then nothing ran, and a question that was waiting still is.
    heard: str | None = None


def get_model() -> Model:
    """The model AI_MODEL names; 503 while it cannot be created.

    That is: no key, a name Pydantic AI does not know, or a provider whose package is not
    installed (only Google's is, which the Gateway uses for Gemini: add
    `pydantic-ai-slim[<provider>]` for others).
    """
    try:
        return resolve_model(get_settings())
    except (UserError, ImportError) as error:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            f"The assistant's model is not configured: {error}",
        ) from None


ModelDep = Annotated[Model, Depends(get_model)]


def listens() -> bool:
    try:
        resolve_voice_model(get_settings())
    except UserError, ImportError:
        return False
    return True


@router.get("/assistant")
async def get_status(user: CurrentUser) -> AssistantStatus:
    """Whether the assistant is there to be used, and whether it listens, so that a client
    shows it, and its microphone, or not."""
    try:
        resolve_model(get_settings())
    except UserError, ImportError:
        return AssistantStatus(enabled=False, voice=False)
    return AssistantStatus(enabled=True, voice=listens())


def recorded(recording: Recording) -> BinaryContent:
    """The recording a client sent, checked. 422 when it is not one."""
    try:
        return voice.recording(recording.data, recording.media_type)
    except voice.NotARecording as refused:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(refused)) from None


async def hear(audio: BinaryContent) -> str:
    """What a recording says. 503 when the assistant does not listen."""
    try:
        model = resolve_voice_model(get_settings())
    except (UserError, ImportError) as error:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, f"The assistant does not listen: {error}"
        ) from None
    try:
        return await voice.transcribe(audio, model)
    except (
        UsageLimitExceeded,
        OutputTokenLimitExceeded,
        RunTimedOut,
        ModelAPIError,
        UnexpectedModelBehavior,
    ) as error:
        raise failure(error) from None


def failure(error: Exception) -> HTTPException:
    """What a run that failed without saving anything answers."""
    if isinstance(error, UsageLimitExceeded | OutputTokenLimitExceeded):
        return HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "The sentence needs more model work than one request allows.",
        )
    if isinstance(error, RunTimedOut):
        return HTTPException(status.HTTP_504_GATEWAY_TIMEOUT, "The assistant took too long.")
    # The provider's own message can quote the request or the key: only its kind goes out.
    return HTTPException(
        status.HTTP_502_BAD_GATEWAY, f"The model provider failed ({type(error).__name__})."
    )


@router.post("/assistant")
async def tell(
    sentence: Sentence, user: CurrentUser, conn: ConnectionDep, model: ModelDep
) -> Answer:
    """Write down what a sentence says, typed or said, as the signed-in person, and answer what
    was saved. A recording is transcribed first (`heard`) and kept nowhere.

    When the sentence lacks something, nothing is invented: `reply` is a question and
    `conversation` an id to send with the person's answer. 409 when that id is no longer
    waiting (answered, expired, or not the caller's).
    """
    # What is not a recording is refused before it counts as one of the hour's sentences.
    audio = None if sentence.audio is None else recorded(sentence.audio)
    if not await limits.take(
        conn, f"assistant:{user.id}", float(SENTENCES_AN_HOUR), 3600.0 / SENTENCES_AN_HOUR
    ):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Too many sentences for now: try again in a few minutes.",
            headers={"Retry-After": str(3600 // SENTENCES_AN_HOUR)},
        )
    heard = None
    if audio is not None:
        heard = await hear(audio)
        if not heard:
            # Nothing to act on: a question that was waiting is left waiting.
            return Answer(reply=NOT_HEARD, changes=[], conversation=sentence.conversation, heard="")
    said = heard or sentence.text or ""
    waiting = None
    if sentence.conversation is not None:
        waiting = await conversations.take(conn, user.id, sentence.conversation)
        if waiting is None:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "That question is no longer waiting for an answer: say it again, whole.",
            )
    zone = await profile.zone_for(conn, user.id)
    deps = Deps(caller=Caller(user, conn), now=dt.datetime.now(zone), zone=str(zone))
    try:
        # One connection serves the run: its tools go one after another.
        with assistant.agent.parallel_tool_call_execution_mode("sequential"):
            result = await assistant.agent.run(
                said,
                model=model,
                deps=deps,
                conversation=waiting,
                usage_limits=assistant.LIMITS,
                timeout=assistant.TIMEOUT,
            )
        if isinstance(result.output, assistant.Ask):
            kept = await conversations.keep(conn, user.id, result.conversation)
            return Answer(
                reply=result.output.question, changes=deps.changes, conversation=kept, heard=heard
            )
        return Answer(
            reply=result.output.text, changes=deps.changes, conversation=None, heard=heard
        )
    except (
        UsageLimitExceeded,
        OutputTokenLimitExceeded,
        RunTimedOut,
        ModelAPIError,
        UnexpectedModelBehavior,
    ) as error:
        if not deps.changes:
            raise failure(error) from None
    except Exception:
        if not deps.changes:
            raise
        # Something was saved before the failure: the person is told, and the failure is traced.
        logfire.exception(
            "The assistant failed after saving {saved} change(s)", saved=len(deps.changes)
        )
    return Answer(reply=UNFINISHED, changes=deps.changes, conversation=None, heard=heard)
