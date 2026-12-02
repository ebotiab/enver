"""The assistant: an LLM agent, built with Pydantic AI, that writes down what a sentence says.

- `assistant.py`: the agent, its instructions and the limits of one run.
- `tools.py`: its tools, which are the MCP tools (`api/mcp_tools.py`) called in process.
- `conversations.py`: the question it asked, kept while it waits for the answer.
- `voice.py`: its microphone: what a recording says, as text.
- `model.py`: the models named by the `AI_MODEL` and `ASSISTANT_VOICE_MODEL` settings.
- `routes.py`: `/api/assistant`, which answers 503 while the model has no key.

Invariants (tests/test_agent.py and tests/test_voice.py check them): the agent is built without a model, so the API
starts without a provider key; every run has usage limits; no test calls a real model
(tests/conftest.py blocks it); the assistant acts as the signed-in person and only adds; and
neither what a person says nor what a tool receives or answers reaches Logfire (unless a
deployment turns `AGENT_TRACE_CONTENT` on, for a local look); and a recording is kept nowhere.
"""
