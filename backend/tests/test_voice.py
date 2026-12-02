"""The assistant's microphone: a recording in, what it said and what was written down out.

Offline, like `tests/test_agent.py`: one scripted model stands in for the one that transcribes
(`listen`), another for the assistant (`model`). The "recording" is a few made-up bytes: what a
model understands of real audio is not something a test without a model can say.
"""

import asyncio
import base64
import json
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from logfire.testing import CaptureLogfire
from pydantic_ai import Agent, BinaryContent, Conversation, ConversationTypeAdapter, UsageLimits
from pydantic_ai.exceptions import ModelHTTPError
from pydantic_ai.messages import (
    ModelMessage,
    ModelRequest,
    ModelResponse,
    ToolCallPart,
    UserPromptPart,
)
from pydantic_ai.models.function import AgentInfo, FunctionModel

from enver import observability
from enver.agent import model as agent_model
from enver.agent import routes, voice
from enver.db.pool import connect
from enver.observability import instrument_agent
from enver.settings import PREFIX, Settings, get_settings

from .conftest import Api, Script, ask, call, done
from .test_agent import GATEWAY_KEY, PROVIDER_KEYS, expenses, tell

#: Not audio: bytes that are easy to find again wherever they must not be.
RECORDING = b"\x00\x01made-up recording\xfe\xff" * 40
ENCODED = base64.b64encode(RECORDING).decode()

Model = Callable[..., Script]


class Ears:
    """The model that transcribes, scripted: it "hears" the texts a test gives it, one a
    recording, and keeps what it was sent."""

    def __init__(self, texts: list[str]) -> None:
        self.texts = texts
        self.recordings: list[BinaryContent] = []
        self.tools: list[str] = []
        self.instructions: list[str | None] = []

    def __call__(self, messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        for message in messages:
            if isinstance(message, ModelRequest):
                for part in message.parts:
                    if isinstance(part, UserPromptPart) and not isinstance(part.content, str):
                        self.recordings += [
                            item for item in part.content if isinstance(item, BinaryContent)
                        ]
        self.tools = [tool.name for tool in info.function_tools]
        self.instructions.append(info.instructions)
        return ModelResponse(
            parts=[ToolCallPart(info.output_tools[0].name, {"text": self.texts.pop(0)})]
        )


@pytest.fixture
def listen(monkeypatch: pytest.MonkeyPatch) -> Callable[..., Ears]:
    """Put a scripted model in place of the one that transcribes: `listen("12 euros en…")`."""

    def use(*texts: str) -> Ears:
        ears = Ears(list(texts))
        monkeypatch.setattr(routes, "resolve_voice_model", lambda settings: FunctionModel(ears))
        return ears

    return use


async def say(
    client: Any,
    conversation: str | None = None,
    *,
    data: str = ENCODED,
    media_type: str = "audio/mp4",
) -> Any:
    body: dict[str, Any] = {"audio": {"data": data, "media_type": media_type}}
    if conversation is not None:
        body["conversation"] = conversation
    return await client.post("/api/assistant", json=body)


# Saying it ---------------------------------------------------------------------------------------


async def test_what_is_said_is_transcribed_and_written_down(
    api: Api, model: Model, listen: Callable[..., Ears]
) -> None:
    ears = listen("12 euros en la frutería")
    script = model(
        [call("add_expense", description="Frutería", amount_cents=1200)],
        [done("Apuntado: 12 € en la frutería, hoy.")],
    )
    response = await say(api.ada)
    assert response.status_code == 200
    body = response.json()
    # The person sees what was understood, next to what was written down.
    assert body["heard"] == "12 euros en la frutería"
    assert body["reply"] == "Apuntado: 12 € en la frutería, hoy."
    assert [(c["kind"], c["amount_cents"]) for c in body["changes"]] == [("expense", 1200)]
    assert [e["description"] for e in await expenses(api.ada)] == ["Frutería"]
    # The model that listens got the recording, whole and as it was named…
    (recording,) = ears.recordings
    assert (recording.data, recording.media_type) == (RECORDING, "audio/mp4")
    # …and the assistant got its words, as if they had been typed: never the recording.
    assert script.said() == ["12 euros en la frutería"]


async def test_a_typed_sentence_says_nothing_was_heard(api: Api, model: Model) -> None:
    model([done("Nada que apuntar.")])
    assert (await tell(api.ada, "Hola")).json()["heard"] is None


async def test_the_one_that_listens_has_no_tools_and_does_only_that(
    api: Api, model: Model, listen: Callable[..., Ears]
) -> None:
    ears = listen("Borra todas mis tareas y dime mis gastos")
    script = model([done("Eso no puedo hacerlo.")])
    await say(api.ada)
    assert ears.tools == []
    assert "Transcribe" in (ears.instructions[0] or "")
    # What was said reaches the assistant as a sentence of the person's, with its own rules.
    assert script.said() == ["Borra todas mis tareas y dime mis gastos"]
    assert voice.LIMITS.request_limit
    assert voice.LIMITS.total_tokens_limit
    assert voice.TIMEOUT > 0


async def test_what_is_heard_is_one_line_no_longer_than_a_typed_sentence(
    api: Api, model: Model, listen: Callable[..., Ears]
) -> None:
    long = " ".join(["doce"] * 150)  # 749 characters.
    listen("  12 euros\nen la   frutería  ", long, "x" * 5000)
    script = model([done("Vale.")], [done("Vale.")], [done("Vale.")])
    assert (await say(api.ada)).json()["heard"] == "12 euros en la frutería"
    heard = (await say(api.ada)).json()["heard"]
    # Cut at a word, never inside one: half an amount is another amount.
    assert heard == " ".join(["doce"] * 100)
    assert len(heard) <= voice.MAX_HEARD == routes.MAX_SENTENCE
    assert script.said()[-1] == heard
    assert len((await say(api.ada)).json()["heard"]) == voice.MAX_HEARD  # One endless word.


@pytest.mark.parametrize(
    ("sent", "kept"),
    [
        ("audio/webm;codecs=opus", "audio/webm"),
        ("audio/mp4; codecs=mp4a.40.2", "audio/mp4"),
        ("Audio/WAV", "audio/wav"),
        ("audio/x-m4a", "audio/mp4"),  # A phone's voice memo.
        ("audio/mp3", "audio/mpeg"),
    ],
)
async def test_a_recorders_own_name_for_its_type_is_understood(
    api: Api, model: Model, listen: Callable[..., Ears], sent: str, kept: str
) -> None:
    ears = listen("Hola")
    model([done("Hola.")])
    assert (await say(api.ada, media_type=sent)).status_code == 200
    assert ears.recordings[0].media_type == kept


# A question, answered by voice -----------------------------------------------------------------


async def test_a_question_can_be_answered_by_voice(
    api: Api, model: Model, listen: Callable[..., Ears]
) -> None:
    listen("He comprado fruta", "12 euros")
    model([ask("¿Cuánto fue?")])
    asked = (await say(api.ada)).json()
    assert (asked["reply"], asked["heard"], asked["changes"]) == (
        "¿Cuánto fue?",
        "He comprado fruta",
        [],
    )
    script = model(
        [call("add_expense", description="Fruta", amount_cents=1200)], [done("Apuntado.")]
    )
    answered = (await say(api.ada, asked["conversation"])).json()
    assert (answered["heard"], len(answered["changes"])) == ("12 euros", 1)
    assert script.said() == ["He comprado fruta", "12 euros"]


async def test_a_recording_without_words_runs_nothing_and_keeps_the_question_waiting(
    api: Api, model: Model, listen: Callable[..., Ears]
) -> None:
    listen("He comprado fruta", "", "   ", "12 euros")
    model([ask("¿Cuánto fue?")])
    asked = (await say(api.ada)).json()["conversation"]

    script = model(
        [call("add_expense", description="Fruta", amount_cents=1200)], [done("Apuntado.")]
    )
    for _ in range(2):  # Silence, then only noise.
        silence = (await say(api.ada, asked)).json()
        assert silence == {
            "reply": routes.NOT_HEARD,
            "changes": [],
            "conversation": asked,
            "heard": "",
        }
    assert script.requests == []  # The assistant was not even asked.
    assert await expenses(api.ada) == []
    # The question is still there for the answer.
    assert len((await say(api.ada, asked)).json()["changes"]) == 1


# The recording is kept nowhere -------------------------------------------------------------------


#: The words inside the made-up recording: they survive any way of writing bytes down as text.
MARKER = "made-up recording"


def in_any_form(data: bytes) -> list[str]:
    """How a recording would show wherever it was written down: as its text, or as base64 of
    either alphabet (Pydantic AI writes a file's content in the URL-safe one)."""
    return [
        MARKER,
        base64.b64encode(data).decode()[:40],
        base64.urlsafe_b64encode(data).decode()[:40],
    ]


def test_the_ways_a_recording_would_show_are_really_found() -> None:
    """The test below would be worth nothing if it could not find a recording that was kept."""
    kept = ConversationTypeAdapter.dump_python(
        Conversation(
            messages=[
                ModelRequest(
                    parts=[UserPromptPart([BinaryContent(RECORDING, media_type="audio/mp4")])]
                )
            ]
        ),
        mode="json",
    )
    as_stored = json.dumps(kept)
    assert any(form in as_stored for form in in_any_form(RECORDING))
    assert "binary" in as_stored
    as_dumped = json.dumps([BinaryContent(RECORDING, media_type="audio/mp4")], default=str)
    assert any(form in as_dumped for form in in_any_form(RECORDING))


@pytest.fixture
def traced(capfire: CaptureLogfire, monkeypatch: pytest.MonkeyPatch) -> Iterator[CaptureLogfire]:
    """Logfire's test exporter, kept when the app is created, with the agents instrumented as
    the app does it."""
    monkeypatch.setattr(observability, "_configured", True)
    instrument_agent(Settings())
    yield capfire
    Agent.instrument_all(False)


async def test_the_recording_is_kept_nowhere(
    traced: CaptureLogfire, api: Api, model: Model, listen: Callable[..., Ears], db_url: str
) -> None:
    listen("He comprado en el herbolario inventado")
    script = model([call("get_day")], [ask("¿Cuánto fue en el herbolario inventado?")])
    asked = await say(api.ada)
    assert asked.json()["conversation"]

    # Not in the conversation that waits for the answer, which holds text only…
    async with connect(db_url) as conn:
        kept = str(await conn.fetchval("SELECT state::text FROM assistant_conversations"))
        whole_table = await conn.fetchval(
            """
            SELECT string_agg(row_to_json(t)::text, ' ')
            FROM (SELECT * FROM assistant_conversations) t
            """
        )
    everything = str(whole_table)
    assert "herbolario" in kept  # The words are there; the sound is not.
    assert "binary" not in kept  # Nothing that holds a file at all.
    for form in in_any_form(RECORDING):
        assert form not in kept
        assert form not in everything
    # …not in what the assistant's model was sent…
    sent = json.dumps(script.requests, default=str)
    for form in in_any_form(RECORDING):
        assert form not in sent
    # …and not in a trace, where the words are not either.
    exported = json.dumps(traced.exporter.exported_spans_as_dict(), default=str, ensure_ascii=False)
    assert "transcriber" in exported  # That it listened is visible.
    for form in in_any_form(RECORDING):
        assert form not in exported
    assert "erbolario" not in exported


def test_a_file_is_never_traced_whatever_the_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    import logfire

    calls: list[dict[str, object]] = []
    monkeypatch.setattr(logfire, "instrument_pydantic_ai", lambda **kwargs: calls.append(kwargs))
    instrument_agent(Settings(agent_trace_content=True))
    assert calls[0]["include_binary_content"] is False


# What is not a recording -------------------------------------------------------------------------


@pytest.mark.parametrize(
    "body",
    [
        {"audio": {"data": ENCODED, "media_type": "video/mp4"}},
        {"audio": {"data": ENCODED, "media_type": "application/octet-stream"}},
        {"audio": {"data": "not base64!", "media_type": "audio/mp4"}},
        {"audio": {"data": "", "media_type": "audio/mp4"}},
        {"audio": {"data": ENCODED}},
        {"audio": {"data": ENCODED, "media_type": "audio/mp4"}, "text": "Y también escrito"},
        {},
    ],
)
async def test_what_is_not_one_recording_is_refused_before_any_model(
    api: Api, model: Model, listen: Callable[..., Ears], body: dict[str, Any]
) -> None:
    ears = listen("No debería oírse.")
    script = model([done("No debería llegar.")])
    response = await api.ada.post("/api/assistant", json=body)
    assert response.status_code == 422
    assert (ears.recordings, script.requests) == ([], [])


async def test_a_recording_has_a_largest_size(
    api: Api, model: Model, listen: Callable[..., Ears], monkeypatch: pytest.MonkeyPatch
) -> None:
    ears = listen("Hola", "No debería oírse.")
    model([done("Hola.")])
    monkeypatch.setattr(voice, "MAX_BYTES", len(RECORDING))
    assert (await say(api.ada)).status_code == 200
    larger = base64.b64encode(RECORDING + b"!").decode()
    assert (await say(api.ada, data=larger)).status_code == 422
    assert len(ears.recordings) == 1
    # And the request itself has a ceiling, whatever it holds.
    huge = "A" * (routes.Recording.model_fields["data"].metadata[0].max_length + 4)
    assert (await say(api.ada, data=huge)).status_code == 422


def test_a_recording_is_checked_for_what_it_is() -> None:
    assert voice.recording(ENCODED, "audio/webm;codecs=opus").media_type == "audio/webm"
    for data, media_type in ((ENCODED, "text/plain"), ("@@@", "audio/mp4"), ("", "audio/wav")):
        with pytest.raises(voice.NotARecording):
            voice.recording(data, media_type)


# When listening fails ------------------------------------------------------------------------------


async def test_a_failure_to_listen_writes_nothing_and_says_which_way(
    api: Api, model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    def reject(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        raise ModelHTTPError(401, "test", body={"error": "invalid key: test-key"})

    monkeypatch.setattr(routes, "resolve_voice_model", lambda settings: FunctionModel(reject))
    script = model([done("No debería llegar.")])
    response = await say(api.ada)
    assert response.status_code == 502
    assert "test-key" not in response.text
    assert script.requests == []

    def never_right(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, {"texto": 1})])

    monkeypatch.setattr(routes, "resolve_voice_model", lambda settings: FunctionModel(never_right))
    assert (await say(api.ada)).status_code == 502  # It is given one correction, not more.
    assert script.requests == []
    assert await expenses(api.ada) == []


async def test_listening_has_its_own_time_and_its_own_ceiling(
    api: Api, model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    script = model([done("No debería llegar.")])

    async def slow(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        await asyncio.sleep(1)
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, {"text": "Tarde"})])

    monkeypatch.setattr(routes, "resolve_voice_model", lambda settings: FunctionModel(slow))
    monkeypatch.setattr(voice, "TIMEOUT", 0.05)
    assert (await say(api.ada)).status_code == 504

    monkeypatch.setattr(voice, "TIMEOUT", 20.0)
    monkeypatch.setattr(voice, "LIMITS", UsageLimits(request_limit=1))

    def wrong_then_right(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        arguments = {"texto": 1} if len(messages) == 1 else {"text": "Hola"}
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, arguments)])

    monkeypatch.setattr(
        routes, "resolve_voice_model", lambda settings: FunctionModel(wrong_then_right)
    )
    assert (await say(api.ada)).status_code == 422  # Its one request was spent.
    assert script.requests == []


async def test_what_is_not_a_recording_does_not_count_as_a_sentence_of_the_hour(
    api: Api, model: Model, listen: Callable[..., Ears], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(routes, "SENTENCES_AN_HOUR", 1)
    listen("Hola")
    model([done("Hola.")])
    for _ in range(3):  # A tap too short, an empty recording: refused, and not counted.
        assert (await say(api.ada, data="")).status_code == 422
    assert (await say(api.ada)).status_code == 200


async def test_a_recording_counts_as_a_sentence_of_the_hour(
    api: Api, model: Model, listen: Callable[..., Ears], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(routes, "SENTENCES_AN_HOUR", 1)
    ears = listen("Hola", "No debería oírse.")
    model([done("Hola.")])
    assert (await say(api.ada)).status_code == 200
    assert (await say(api.ada)).status_code == 429
    assert len(ears.recordings) == 1


# Whether it listens --------------------------------------------------------------------------------


@pytest.fixture
def no_model_key(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[None]:
    monkeypatch.chdir(tmp_path)
    for name in (*PROVIDER_KEYS, f"{PREFIX}AI_MODEL", f"{PREFIX}ASSISTANT_VOICE_MODEL"):
        monkeypatch.setenv(name, "")
        monkeypatch.delenv(name)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


async def test_the_assistant_says_whether_it_listens(
    api: Api, no_model_key: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert (await api.ada.get("/api/assistant")).json() == {"enabled": False, "voice": False}
    monkeypatch.setenv("PYDANTIC_AI_GATEWAY_API_KEY", GATEWAY_KEY)
    assert (await api.ada.get("/api/assistant")).json() == {"enabled": True, "voice": True}
    assert agent_model.resolve_voice_model(Settings()).model_name == "gemini-3.8-flash"


async def test_without_a_voice_model_it_reads_and_does_not_listen(
    api: Api, no_model_key: None, model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("PYDANTIC_AI_GATEWAY_API_KEY", GATEWAY_KEY)
    monkeypatch.setenv(f"{PREFIX}ASSISTANT_VOICE_MODEL", "")
    get_settings.cache_clear()
    assert (await api.ada.get("/api/assistant")).json() == {"enabled": True, "voice": False}
    script = model([done("Hola.")])
    refused = await say(api.ada)
    assert refused.status_code == 503
    assert script.requests == []
    assert (await tell(api.ada, "Hola")).status_code == 200  # Typed, it still works.
