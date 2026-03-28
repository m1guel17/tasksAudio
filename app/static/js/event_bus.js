/**
 * EventBus - Simple pub/sub event system for VoiceFlow Kanban.
 *
 * Provides loose coupling between controllers. Controllers
 * communicate through named events rather than direct references.
 *
 * Events:
 *   recording:started   - Voice recording started
 *   recording:stopped   - Voice recording stopped
 *   recording:error     - Voice recording error
 *   transcription:updated - Transcription text changed
 *   transcription:cleared - Transcription cleared
 *   task:created        - New task created
 *   task:updated        - Task data updated
 *   task:deleted        - Task removed
 *   task:moved          - Task moved between columns
 *   board:rendered      - Board finished rendering
 *   board:updated       - Board state changed
 *   storage:loaded      - Data loaded from localStorage
 *   storage:saved       - Data saved to localStorage
 *   storage:error       - Storage operation failed
 */
class EventBus {
    constructor() {
        /** @private */
        this._listeners = {};
    }

    /**
     * Subscribe to an event.
     * @param {string} event - Event name
     * @param {Function} callback - Handler function
     * @returns {Function} Unsubscribe function
     */
    subscribe(event, callback) {
        if (typeof callback !== 'function') {
            console.error(`EventBus.subscribe: callback must be a function, got ${typeof callback}`);
            return () => {};
        }

        if (!this._listeners[event]) {
            this._listeners[event] = [];
        }

        this._listeners[event].push(callback);

        // Return unsubscribe function for convenience
        return () => this.unsubscribe(event, callback);
    }

    /**
     * Publish an event with data.
     * @param {string} event - Event name
     * @param {*} data - Event payload
     */
    publish(event, data) {
        const listeners = this._listeners[event];

        if (!listeners || listeners.length === 0) {
            return;
        }

        // Copy to avoid issues if a listener unsubscribes during iteration
        const listenersCopy = [...listeners];

        for (const callback of listenersCopy) {
            try {
                callback(data);
            } catch (error) {
                console.error(`EventBus: Error in listener for "${event}":`, error);
            }
        }
    }

    /**
     * Unsubscribe a callback from an event.
     * @param {string} event - Event name
     * @param {Function} callback - Original handler function reference
     */
    unsubscribe(event, callback) {
        const listeners = this._listeners[event];

        if (!listeners) {
            return;
        }

        const index = listeners.indexOf(callback);
        if (index !== -1) {
            listeners.splice(index, 1);
        }

        if (listeners.length === 0) {
            delete this._listeners[event];
        }
    }

    /**
     * Remove all listeners for a specific event, or all events.
     * @param {string} [event] - Optional event name. If omitted, clears all.
     */
    clear(event) {
        if (event) {
            delete this._listeners[event];
        } else {
            this._listeners = {};
        }
    }
}

// Make available globally for other controllers
window.EventBus = EventBus;
