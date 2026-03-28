/**
 * Main entry point for VoiceFlow Kanban.
 *
 * Initializes the EventBus, StorageManager, and view-specific controllers.
 * Detects which view is active (voice capture or kanban board) and
 * only initializes the relevant controllers.
 */
document.addEventListener('DOMContentLoaded', () => {
    // Initialize core services (shared across views)
    const eventBus = new EventBus();
    const storageManager = new StorageManager(eventBus);

    // Detect which view is active based on root container element
    const voiceView = document.getElementById('voice-capture-view');
    const kanbanView = document.getElementById('kanban-board-view');

    if (voiceView) {
        // Voice capture view (Vista 1)
        const voiceController = new VoiceRecordingController(eventBus, storageManager);
        const taskParsingService = new TaskParsingService();
        const taskExtractor = new TaskExtractorController(eventBus, storageManager, taskParsingService);

        voiceController.init();

        console.log('VoiceFlow Kanban: Voice capture view initialized');
    }

    if (kanbanView) {
        // Kanban board view (Vista 2)
        const kanbanController = new KanbanBoardController(eventBus, storageManager);
        kanbanController.init();

        console.log('VoiceFlow Kanban: Kanban board view initialized');
    }

    // Debug: expose services to console for development
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        window.__vf = {
            eventBus,
            storageManager,
        };
        console.log('VoiceFlow Kanban: Debug mode active. Access window.__vf for services.');
    }
});
