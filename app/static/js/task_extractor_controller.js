/**
 * TaskExtractorController - Extracts tasks from transcribed text.
 *
 * Coordinates between VoiceRecordingController (source of transcriptions)
 * and TaskParsingService (NLP analysis). Saves extracted tasks to storage
 * and updates the kanban board state.
 *
 * Listens to:
 *   transcription:submitted - New transcription ready for extraction
 */
class TaskExtractorController {
    /**
     * @param {EventBus} eventBus
     * @param {StorageManager} storageManager
     * @param {TaskParsingService} taskParsingService
     */
    constructor(eventBus, storageManager, taskParsingService) {
        this._eventBus = eventBus;
        this._storageManager = storageManager;
        this._taskParsingService = taskParsingService;

        this._bindEvents();
    }

    /**
     * Bind event listeners.
     * @private
     */
    _bindEvents() {
        this._eventBus.subscribe('transcription:submitted', (data) => {
            this.extractFromTranscription(data.text, data.transcription);
        });
    }

    /**
     * Extract tasks from transcription text.
     * @param {string} text - Raw transcription text
     * @param {Object} [transcription] - Saved transcription object
     * @returns {Object[]} Array of created task objects
     */
    extractFromTranscription(text, transcription = null) {
        if (!text || typeof text !== 'string') {
            console.warn('TaskExtractorController: Empty or invalid text received');
            return [];
        }

        // Preprocess text
        const cleanText = text.trim();

        if (cleanText.length === 0) {
            console.warn('TaskExtractorController: Text is empty after preprocessing');
            return [];
        }

        // Run parsing analysis
        const analysis = this._taskParsingService.analyzeText(cleanText);

        console.log(`TaskExtractorController: Analysis complete. Found ${analysis.tasks.length} tasks with ${(analysis.confidence * 100).toFixed(0)}% confidence.`);

        // Create and save tasks
        const createdTasks = [];

        for (const rawTask of analysis.tasks) {
            const task = {
                id: this._storageManager.generateId(),
                title: rawTask.title,
                content: rawTask.content || '',
                status: 'abierto',
                columnPosition: 0,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                metadata: {
                    sourceTranscriptionId: transcription ? transcription.id : null,
                    confidence: rawTask.confidence,
                    sourceText: rawTask.sourceText,
                },
            };

            // Save task
            const saved = this._storageManager.saveTask(task);
            if (saved) {
                // Add to 'abierto' column in kanban state
                this._storageManager.addTaskToColumn(task.id, 'abierto');
                createdTasks.push(task);
            }
        }

        // Publish events
        if (createdTasks.length > 0) {
            this._eventBus.publish('tasks:extracted', {
                tasks: createdTasks,
                totalCount: createdTasks.length,
                transcriptionId: transcription ? transcription.id : null,
            });
        }

        return createdTasks;
    }
}

// Make available globally
window.TaskExtractorController = TaskExtractorController;
