"""
Models for VoiceFlow Kanban.

Models are deferred to a future phase. Client-side storage
(localStorage/IndexedDB) handles all data persistence for now.

Future models planned:
- Task: user, title, content, status, column_position, timestamps
- Transcription: user, text, duration, timestamp
- KanbanState: user, state_data (JSONField), last_updated
"""
