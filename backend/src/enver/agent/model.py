"""The agent's models, from the `AI_MODEL` and `ASSISTANT_VOICE_MODEL` settings."""

from dotenv import load_dotenv
from pydantic_ai.exceptions import UserError
from pydantic_ai.models import Model, infer_model

from ..settings import Settings


def resolve_model(settings: Settings) -> Model:
    """The model `AI_MODEL` names, with its provider's key from the environment.

    The providers read their key (PYDANTIC_AI_GATEWAY_API_KEY…) from the environment, while backend/.env is
    read by pydantic-settings only: load that file into the environment first, never over a
    variable already set. Raises `pydantic_ai.exceptions.UserError` when the key is missing or the
    model name is not one Pydantic AI knows.
    """
    load_dotenv(".env", override=False)
    return infer_model(settings.ai_model)


def resolve_voice_model(settings: Settings) -> Model:
    """The model `ASSISTANT_VOICE_MODEL` names, which transcribes a recording. Raises `UserError`
    as `resolve_model` does, and when the setting is empty: the assistant has no microphone."""
    if not settings.assistant_voice_model.strip():
        raise UserError("ASSISTANT_VOICE_MODEL is empty: the assistant does not listen.")
    load_dotenv(".env", override=False)
    return infer_model(settings.assistant_voice_model)
