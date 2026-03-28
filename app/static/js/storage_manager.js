/**
 * StorageManager - Handles data persistence via localStorage.
 *
 * Manages transcriptions, tasks, and kanban board state.
 * All data is stored client-side using localStorage with
 * JSON serialization.
 *
 * Storage keys:
 *   vf_transcriptions - Array of transcription objects
 *   vf_tasks          - Array of task objects
 *   vf_kanban_state   - Kanban column state object
 *   vf_version        - Schema version for future migrations
 */
class StorageManager {
    /**
     * @param {EventBus} eventBus - Application event bus
     */
    constructor(eventBus) {
        this._eventBus = eventBus;
        this._version = '1.0.0';

        // Storage keys
        this.KEYS = {
            TRANSCRIPTIONS: 'vf_transcriptions',
            TASKS: 'vf_tasks',
            KANBAN_STATE: 'vf_kanban_state',
            VERSION: 'vf_version',
        };

        // Valid task statuses matching the 5 Kanban columns
        this.VALID_STATUSES = ['abierto', 'pendiente', 'en_progreso', 'revision', 'completado'];

        // Default kanban state with empty columns
        this._defaultKanbanState = {
            columns: [
                { id: 'abierto', label: 'Abierto', taskIds: [] },
                { id: 'pendiente', label: 'Pendiente', taskIds: [] },
                { id: 'en_progreso', label: 'En Progreso', taskIds: [] },
                { id: 'revision', label: 'Revision', taskIds: [] },
                { id: 'completado', label: 'Completado', taskIds: [] },
            ],
            lastUpdated: new Date().toISOString(),
        };

        this._initialize();
    }

    // =========================================================================
    // Core localStorage operations
    // =========================================================================

    /**
     * Read and parse JSON from localStorage.
     * @param {string} key
     * @returns {*} Parsed value or null
     * @private
     */
    _get(key) {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null) {
                return null;
            }
            return JSON.parse(raw);
        } catch (error) {
            console.error(`StorageManager._get: Error reading key "${key}":`, error);
            this._eventBus.publish('storage:error', { key, operation: 'read', error });
            return null;
        }
    }

    /**
     * Serialize and write JSON to localStorage.
     * @param {string} key
     * @param {*} value
     * @returns {boolean} True if successful
     * @private
     */
    _set(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (error) {
            console.error(`StorageManager._set: Error writing key "${key}":`, error);
            this._handleQuotaError(error);
            this._eventBus.publish('storage:error', { key, operation: 'write', error });
            return false;
        }
    }

    /**
     * Remove a key from localStorage.
     * @param {string} key
     * @private
     */
    _remove(key) {
        try {
            localStorage.removeItem(key);
        } catch (error) {
            console.error(`StorageManager._remove: Error removing key "${key}":`, error);
        }
    }

    // =========================================================================
    // Transcription API
    // =========================================================================

    /**
     * Save a transcription object.
     * @param {Object} transcription - Must have: id, text, timestamp
     * @returns {boolean}
     */
    saveTranscription(transcription) {
        if (!this._validateTranscription(transcription)) {
            return false;
        }

        const transcriptions = this.getAllTranscriptions();
        const existingIndex = transcriptions.findIndex(t => t.id === transcription.id);

        if (existingIndex !== -1) {
            transcriptions[existingIndex] = transcription;
        } else {
            transcriptions.push(transcription);
        }

        const success = this._set(this.KEYS.TRANSCRIPTIONS, transcriptions);
        if (success) {
            this._eventBus.publish('storage:saved', { type: 'transcription', id: transcription.id });
        }
        return success;
    }

    /**
     * Get a transcription by ID.
     * @param {string} id
     * @returns {Object|null}
     */
    getTranscription(id) {
        const transcriptions = this.getAllTranscriptions();
        return transcriptions.find(t => t.id === id) || null;
    }

    /**
     * Get all transcriptions.
     * @returns {Object[]}
     */
    getAllTranscriptions() {
        return this._get(this.KEYS.TRANSCRIPTIONS) || [];
    }

    /**
     * Remove a transcription by ID.
     * @param {string} id
     * @returns {boolean}
     */
    removeTranscription(id) {
        const transcriptions = this.getAllTranscriptions();
        const filtered = transcriptions.filter(t => t.id !== id);

        if (filtered.length === transcriptions.length) {
            return false; // Not found
        }

        const success = this._set(this.KEYS.TRANSCRIPTIONS, filtered);
        if (success) {
            this._eventBus.publish('storage:saved', { type: 'transcription', action: 'deleted', id });
        }
        return success;
    }

    // =========================================================================
    // Task API
    // =========================================================================

    /**
     * Save a task object.
     * @param {Object} task - Must have: id, title, status
     * @returns {boolean}
     */
    saveTask(task) {
        if (!this._validateTask(task)) {
            return false;
        }

        const tasks = this.getAllTasks();
        const existingIndex = tasks.findIndex(t => t.id === task.id);

        // Update timestamps
        task.updatedAt = new Date().toISOString();

        if (existingIndex !== -1) {
            tasks[existingIndex] = { ...tasks[existingIndex], ...task };
        } else {
            if (!task.createdAt) {
                task.createdAt = new Date().toISOString();
            }
            tasks.push(task);
        }

        const success = this._set(this.KEYS.TASKS, tasks);
        if (success) {
            const eventType = existingIndex !== -1 ? 'task:updated' : 'task:created';
            this._eventBus.publish(eventType, task);
            this._eventBus.publish('storage:saved', { type: 'task', id: task.id });
        }
        return success;
    }

    /**
     * Get a task by ID.
     * @param {string} id
     * @returns {Object|null}
     */
    getTask(id) {
        const tasks = this.getAllTasks();
        return tasks.find(t => t.id === id) || null;
    }

    /**
     * Get all tasks.
     * @returns {Object[]}
     */
    getAllTasks() {
        return this._get(this.KEYS.TASKS) || [];
    }

    /**
     * Get tasks filtered by status.
     * @param {string} status
     * @returns {Object[]}
     */
    getTasksByStatus(status) {
        const tasks = this.getAllTasks();
        return tasks.filter(t => t.status === status);
    }

    /**
     * Update specific fields of a task.
     * @param {string} id
     * @param {Object} updates - Partial task object with fields to update
     * @returns {boolean}
     */
    updateTask(id, updates) {
        const task = this.getTask(id);
        if (!task) {
            console.error(`StorageManager.updateTask: Task "${id}" not found`);
            return false;
        }

        const updatedTask = { ...task, ...updates, id: task.id, updatedAt: new Date().toISOString() };
        return this.saveTask(updatedTask);
    }

    /**
     * Delete a task by ID.
     * @param {string} id
     * @returns {boolean}
     */
    deleteTask(id) {
        const tasks = this.getAllTasks();
        const filtered = tasks.filter(t => t.id !== id);

        if (filtered.length === tasks.length) {
            return false; // Not found
        }

        const success = this._set(this.KEYS.TASKS, filtered);

        // Also remove from kanban state
        if (success) {
            const state = this.getKanbanState();
            for (const column of state.columns) {
                const taskIndex = column.taskIds.indexOf(id);
                if (taskIndex !== -1) {
                    column.taskIds.splice(taskIndex, 1);
                }
            }
            this.saveKanbanState(state);

            this._eventBus.publish('task:deleted', { id });
            this._eventBus.publish('storage:saved', { type: 'task', action: 'deleted', id });
        }
        return success;
    }

    // =========================================================================
    // KanbanState API
    // =========================================================================

    /**
     * Get the kanban state, initializing with defaults if needed.
     * @returns {Object}
     */
    getKanbanState() {
        const state = this._get(this.KEYS.KANBAN_STATE);
        if (state) {
            return state;
        }

        // Initialize with default state
        const defaultState = this._getDefaultKanbanState();
        this._set(this.KEYS.KANBAN_STATE, defaultState);
        return defaultState;
    }

    /**
     * Save the kanban state.
     * @param {Object} state
     * @returns {boolean}
     */
    saveKanbanState(state) {
        state.lastUpdated = new Date().toISOString();
        const success = this._set(this.KEYS.KANBAN_STATE, state);
        if (success) {
            this._eventBus.publish('board:updated', state);
            this._eventBus.publish('storage:saved', { type: 'kanban_state' });
        }
        return success;
    }

    /**
     * Add a task ID to a specific column.
     * @param {string} taskId
     * @param {string} columnId
     * @returns {boolean}
     */
    addTaskToColumn(taskId, columnId) {
        const state = this.getKanbanState();
        const column = state.columns.find(c => c.id === columnId);

        if (!column) {
            console.error(`StorageManager.addTaskToColumn: Column "${columnId}" not found`);
            return false;
        }

        // Avoid duplicates
        if (!column.taskIds.includes(taskId)) {
            column.taskIds.push(taskId);
        }

        return this.saveKanbanState(state);
    }

    /**
     * Remove a task ID from a specific column.
     * @param {string} taskId
     * @param {string} columnId
     * @returns {boolean}
     */
    removeTaskFromColumn(taskId, columnId) {
        const state = this.getKanbanState();
        const column = state.columns.find(c => c.id === columnId);

        if (!column) {
            return false;
        }

        const index = column.taskIds.indexOf(taskId);
        if (index !== -1) {
            column.taskIds.splice(index, 1);
        }

        return this.saveKanbanState(state);
    }

    /**
     * Move a task from one column to another.
     * @param {string} taskId
     * @param {string} fromColumnId
     * @param {string} toColumnId
     * @returns {boolean}
     */
    moveTask(taskId, fromColumnId, toColumnId) {
        const state = this.getKanbanState();
        const fromColumn = state.columns.find(c => c.id === fromColumnId);
        const toColumn = state.columns.find(c => c.id === toColumnId);

        if (!fromColumn || !toColumn) {
            console.error('StorageManager.moveTask: Column not found', { fromColumnId, toColumnId });
            return false;
        }

        // Remove from source
        const fromIndex = fromColumn.taskIds.indexOf(taskId);
        if (fromIndex !== -1) {
            fromColumn.taskIds.splice(fromIndex, 1);
        }

        // Add to destination (avoid duplicates)
        if (!toColumn.taskIds.includes(taskId)) {
            toColumn.taskIds.push(taskId);
        }

        // Update task status to match destination column
        this.updateTask(taskId, { status: toColumnId });

        const success = this.saveKanbanState(state);
        if (success) {
            this._eventBus.publish('task:moved', { taskId, fromColumnId, toColumnId });
        }
        return success;
    }

    // =========================================================================
    // Utilities
    // =========================================================================

    /**
     * Generate a UUID-like unique ID.
     * @returns {string}
     */
    generateId() {
        return 'vf_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 9);
    }

    /**
     * Validate a task object has required fields.
     * @param {Object} task
     * @returns {boolean}
     * @private
     */
    _validateTask(task) {
        if (!task || typeof task !== 'object') {
            console.error('StorageManager._validateTask: task must be an object');
            return false;
        }
        if (!task.id || typeof task.id !== 'string') {
            console.error('StorageManager._validateTask: task.id is required');
            return false;
        }
        if (!task.title || typeof task.title !== 'string') {
            console.error('StorageManager._validateTask: task.title is required');
            return false;
        }
        if (task.status && !this.VALID_STATUSES.includes(task.status)) {
            console.error(`StorageManager._validateTask: Invalid status "${task.status}"`);
            return false;
        }
        return true;
    }

    /**
     * Validate a transcription object has required fields.
     * @param {Object} transcription
     * @returns {boolean}
     * @private
     */
    _validateTranscription(transcription) {
        if (!transcription || typeof transcription !== 'object') {
            console.error('StorageManager._validateTranscription: transcription must be an object');
            return false;
        }
        if (!transcription.id || typeof transcription.id !== 'string') {
            console.error('StorageManager._validateTranscription: transcription.id is required');
            return false;
        }
        if (!transcription.text || typeof transcription.text !== 'string') {
            console.error('StorageManager._validateTranscription: transcription.text is required');
            return false;
        }
        return true;
    }

    /**
     * Handle localStorage quota exceeded errors.
     * @param {Error} error
     * @private
     */
    _handleQuotaError(error) {
        if (error.name === 'QuotaExceededError' || error.code === 22) {
            console.warn('StorageManager: localStorage quota exceeded. Consider clearing old data.');
            this._eventBus.publish('storage:error', {
                type: 'quota_exceeded',
                message: 'Almacenamiento lleno. Considera eliminar tareas antiguas.',
            });
        }
    }

    /**
     * Get a copy of the default kanban state.
     * @returns {Object}
     * @private
     */
    _getDefaultKanbanState() {
        return JSON.parse(JSON.stringify(this._defaultKanbanState));
    }

    /**
     * Initialize storage - check version, migrate if needed.
     * @private
     */
    _initialize() {
        const storedVersion = this._get(this.KEYS.VERSION);
        if (!storedVersion) {
            this._set(this.KEYS.VERSION, this._version);
        }

        // Ensure kanban state exists
        this.getKanbanState();

        this._eventBus.publish('storage:loaded', { version: this._version });
    }

    /**
     * Clear all VoiceFlow data from localStorage.
     */
    clearData() {
        this._remove(this.KEYS.TRANSCRIPTIONS);
        this._remove(this.KEYS.TASKS);
        this._remove(this.KEYS.KANBAN_STATE);
        this._remove(this.KEYS.VERSION);
        this._initialize();
        console.log('StorageManager: All data cleared');
    }
}

// Make available globally
window.StorageManager = StorageManager;
