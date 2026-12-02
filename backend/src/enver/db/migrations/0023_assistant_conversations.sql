-- The assistant's pending questions (issue 16, agent/conversations.py). When a sentence lacks
-- something (an amount, a day), the assistant asks instead of inventing it, and what was said so
-- far waits here, in its owner's row, for the answer. A row lives a few minutes: it is deleted
-- when the answer arrives, and by a periodic job once it has expired. It is not part of an
-- account's copy. Only adds a table: nothing existing changes.
CREATE TABLE assistant_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- The conversation as Pydantic AI serializes it: text only, never a recording.
    state JSONB NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX assistant_conversations_user_idx ON assistant_conversations (user_id);
CREATE INDEX assistant_conversations_expires_idx ON assistant_conversations (expires_at);
