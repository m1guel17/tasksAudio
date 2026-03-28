/**
 * VoiceRecordingController - Handles voice recording via the Web Speech API.
 *
 * Manages microphone access, real-time transcription display,
 * recording state transitions, and error handling.
 *
 * Recording states: idle -> recording -> ready -> processing
 *
 * DOM Dependencies (must exist in voice_capture.html):
 *   #record-btn         - Start recording button
 *   #stop-btn           - Stop recording button
 *   #send-btn           - Send transcription button
 *   #clear-btn          - Clear transcription button
 *   #recording-state    - State badge element
 *   #recording-indicator - State dot indicator
 *   #recording-state-text - State text label
 *   #recording-timer    - Recording duration timer
 *   #transcription-display - Transcription text area
 *   #transcription-placeholder - Placeholder text
 *   #word-count         - Word count display
 *   #error-container    - Error message container
 *   #error-message      - Error message text
 *   #error-detail       - Error detail text
 *   #error-dismiss      - Dismiss error button
 *   #status-area        - Status message area
 *   #status-text        - Status message text
 */
class VoiceRecordingController {
    /**
     * @param {EventBus} eventBus
     * @param {StorageManager} storageManager
     */
    constructor(eventBus, storageManager) {
        this._eventBus = eventBus;
        this._storageManager = storageManager;

        /** @type {SpeechRecognition|null} */
        this._recognition = null;

        /** @type {'idle'|'recording'|'ready'|'processing'} */
        this._state = 'idle';

        /** @type {string} */
        this._transcriptionText = '';

        /** @type {string} */
        this._finalTranscript = '';

        /** @type {number|null} */
        this._timerInterval = null;

        /** @type {number} */
        this._recordingStartTime = 0;

        // DOM element references (bound in init)
        this._elements = {};
    }

    /**
     * Initialize the controller: bind DOM elements and event listeners.
     */
    init() {
        this._bindElements();
        this._bindEvents();
        this._checkBrowserSupport();
        this._updateUI();
    }

    // =========================================================================
    // Recording controls
    // =========================================================================

    /**
     * Start voice recording.
     */
    startRecording() {
        if (this._state === 'recording') {
            return;
        }

        this._clearTranscription();
        this._hideError();

        try {
            this._initRecognition();
            this._recognition.start();
        } catch (error) {
            console.error('VoiceRecordingController.startRecording:', error);
            this._showError(
                'No se pudo iniciar la grabacion',
                'Verifica que tu navegador soporte reconocimiento de voz.'
            );
        }
    }

    /**
     * Stop voice recording.
     */
    stopRecording() {
        if (this._state !== 'recording') {
            return;
        }

        if (this._recognition) {
            this._recognition.stop();
        }

        this._stopTimer();
        this._setState('ready');
        this._eventBus.publish('recording:stopped', { text: this._finalTranscript });
    }

    /**
     * Send the transcription for task extraction.
     */
    sendTranscription() {
        const text = this._finalTranscript.trim();

        if (!text) {
            this._showError(
                'No hay transcripcion para enviar',
                'Graba algo antes de enviar.'
            );
            return;
        }

        this._setState('processing');

        // Save transcription to storage
        const transcription = {
            id: this._storageManager.generateId(),
            text: text,
            timestamp: new Date().toISOString(),
            duration: this._recordingStartTime ? Date.now() - this._recordingStartTime : 0,
        };

        this._storageManager.saveTranscription(transcription);

        // Show processing status
        this._showStatus('Procesando transcripcion y extrayendo tareas...');

        // Emit event for TaskExtractorController to handle
        this._eventBus.publish('transcription:submitted', {
            transcription,
            text,
        });

        // After a brief delay, redirect to kanban board
        setTimeout(() => {
            this._hideStatus();
            this._setState('idle');
            this._clearTranscription();

            // Navigate to kanban board
            window.location.href = '/kanban/';
        }, 2000);
    }

    // =========================================================================
    // Web Speech API setup
    // =========================================================================

    /**
     * Initialize the SpeechRecognition instance.
     * @private
     */
    _initRecognition() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

        if (!SpeechRecognition) {
            throw new Error('SpeechRecognition API not available');
        }

        this._recognition = new SpeechRecognition();
        this._recognition.lang = 'es-MX';
        this._recognition.continuous = true;
        this._recognition.interimResults = true;
        this._recognition.maxAlternatives = 1;

        // Bind event handlers
        this._recognition.onstart = () => this._onRecognitionStart();
        this._recognition.onend = () => this._onRecognitionEnd();
        this._recognition.onresult = (event) => this._onRecognitionResult(event);
        this._recognition.onerror = (event) => this._onRecognitionError(event);
    }

    // =========================================================================
    // Web Speech API handlers
    // =========================================================================

    /**
     * Handle recognition start.
     * @private
     */
    _onRecognitionStart() {
        this._setState('recording');
        this._startTimer();
        this._eventBus.publish('recording:started');

        // Add pulse ring to record button
        const { recordBtn } = this._elements;
        if (recordBtn) recordBtn.classList.add('btn-record-active');
    }

    /**
     * Handle recognition end.
     * @private
     */
    _onRecognitionEnd() {
        // If we're still in recording state and recognition ended unexpectedly,
        // transition to ready state with whatever we have
        if (this._state === 'recording') {
            this._stopTimer();
            if (this._finalTranscript.trim()) {
                this._setState('ready');
            } else {
                this._setState('idle');
            }
        }
    }

    /**
     * Handle recognition results (interim + final).
     * @param {SpeechRecognitionEvent} event
     * @private
     */
    _onRecognitionResult(event) {
        let interimTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];

            if (result.isFinal) {
                this._finalTranscript += result[0].transcript + ' ';
            } else {
                interimTranscript += result[0].transcript;
            }
        }

        const displayText = this._finalTranscript + interimTranscript;
        this._updateTranscriptionDisplay(displayText.trim());
        this._updateWordCount(displayText);

        this._eventBus.publish('transcription:updated', {
            text: displayText.trim(),
            isFinal: false,
        });
    }

    /**
     * Handle recognition errors.
     * @param {SpeechRecognitionErrorEvent} event
     * @private
     */
    _onRecognitionError(event) {
        console.error('VoiceRecordingController: Recognition error:', event.error);

        const errorMessages = {
            'not-allowed': {
                message: 'Permiso de microfono denegado',
                detail: 'Permite el acceso al microfono en la configuracion de tu navegador.',
            },
            'no-speech': {
                message: 'No se detecto voz',
                detail: 'Asegurate de que tu microfono este conectado y habla cerca de el.',
            },
            'audio-capture': {
                message: 'No se encontro microfono',
                detail: 'Conecta un microfono e intenta de nuevo.',
            },
            'network': {
                message: 'Error de red',
                detail: 'Verifica tu conexion a internet e intenta de nuevo.',
            },
            'aborted': {
                message: 'Grabacion cancelada',
                detail: '',
            },
            'service-not-allowed': {
                message: 'Servicio de reconocimiento no disponible',
                detail: 'Intenta usar Chrome o Edge para mejor compatibilidad.',
            },
        };

        const errorMsg = errorMessages[event.error] || {
            message: 'Error de reconocimiento de voz',
            detail: `Error: ${event.error}. Intenta de nuevo.`,
        };

        this._stopTimer();
        this._setState('idle');

        // Don't show error for aborted (user stopped) or no-speech (just no voice)
        if (event.error !== 'aborted') {
            this._showError(errorMsg.message, errorMsg.detail);
            this._eventBus.publish('recording:error', { error: event.error, message: errorMsg.message });
        }
    }

    // =========================================================================
    // UI updates
    // =========================================================================

    /**
     * Update all UI elements based on current state.
     * @private
     */
    _updateUI() {
        const { recordBtn, stopBtn, sendBtn, clearBtn, stateEl, stateText, indicator } = this._elements;

        if (!recordBtn) return;

        const stateConfig = {
            idle: {
                badge: 'bg-gray-100 text-gray-600',
                dot: 'bg-gray-400',
                text: 'Inactivo',
                dataState: 'inactive',
                recordDisabled: false,
                stopDisabled: true,
                sendDisabled: true,
            },
            recording: {
                badge: 'bg-red-50 text-red-600',
                dot: 'bg-red-500',
                text: 'Grabando...',
                dataState: 'recording',
                recordDisabled: true,
                stopDisabled: false,
                sendDisabled: true,
            },
            ready: {
                badge: 'bg-green-50 text-green-600',
                dot: 'bg-green-500',
                text: 'Listo para enviar',
                dataState: 'ready',
                recordDisabled: false,
                stopDisabled: true,
                sendDisabled: false,
            },
            processing: {
                badge: 'bg-blue-50 text-blue-600',
                dot: 'bg-blue-500',
                text: 'Procesando...',
                dataState: 'processing',
                recordDisabled: true,
                stopDisabled: true,
                sendDisabled: true,
            },
        };

        const config = stateConfig[this._state];
        if (!config) return;

        // Update state badge
        stateEl.className = `inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium ${config.badge}`;
        stateEl.setAttribute('data-state', config.dataState);
        indicator.className = `w-2 h-2 rounded-full ${config.dot}`;
        stateText.textContent = config.text;

        // Update buttons
        recordBtn.disabled = config.recordDisabled;
        stopBtn.disabled = config.stopDisabled;
        sendBtn.disabled = config.sendDisabled;

        // Update clear button visibility
        if (clearBtn) {
            clearBtn.style.display = this._finalTranscript ? '' : 'none';
        }
    }

    /**
     * Set the recording state.
     * @param {string} newState
     * @private
     */
    _setState(newState) {
        this._state = newState;
        this._updateUI();

        // Remove pulse ring when not recording
        const { recordBtn } = this._elements;
        if (recordBtn && newState !== 'recording') {
            recordBtn.classList.remove('btn-record-active');
        }
    }

    /**
     * Update the transcription display.
     * @param {string} text
     * @private
     */
    _updateTranscriptionDisplay(text) {
        const { transcriptionDisplay, placeholder } = this._elements;
        if (!transcriptionDisplay) return;

        if (text) {
            if (placeholder) placeholder.style.display = 'none';
            // Use a text node to preserve whitespace
            let textNode = transcriptionDisplay.querySelector('.transcription-text');
            if (!textNode) {
                textNode = document.createElement('span');
                textNode.className = 'transcription-text';
                transcriptionDisplay.appendChild(textNode);
            }
            textNode.textContent = text;
        } else {
            if (placeholder) placeholder.style.display = '';
            const textNode = transcriptionDisplay.querySelector('.transcription-text');
            if (textNode) textNode.remove();
        }
    }

    /**
     * Update the word count display.
     * @param {string} text
     * @private
     */
    _updateWordCount(text) {
        const { wordCount } = this._elements;
        if (!wordCount) return;

        const words = text.trim().split(/\s+/).filter(w => w.length > 0);
        wordCount.textContent = `${words.length} palabra${words.length !== 1 ? 's' : ''}`;
    }

    /**
     * Show an error message.
     * @param {string} message - Primary error message
     * @param {string} [detail] - Optional detail text
     * @private
     */
    _showError(message, detail = '') {
        const { errorContainer, errorMessage, errorDetail } = this._elements;
        if (!errorContainer) return;

        errorMessage.textContent = message;
        errorDetail.textContent = detail;
        errorDetail.style.display = detail ? '' : 'none';
        errorContainer.classList.remove('hidden');
        errorContainer.classList.add('msg-enter');
        errorContainer.addEventListener('animationend', () => {
            errorContainer.classList.remove('msg-enter');
        }, { once: true });
    }

    /**
     * Hide the error message.
     * @private
     */
    _hideError() {
        const { errorContainer } = this._elements;
        if (errorContainer) {
            errorContainer.classList.add('hidden');
        }
    }

    /**
     * Show a status message.
     * @param {string} text
     * @private
     */
    _showStatus(text) {
        const { statusArea, statusText } = this._elements;
        if (!statusArea) return;

        statusText.textContent = text;
        statusArea.classList.remove('hidden');
        statusArea.classList.add('msg-enter');
        statusArea.addEventListener('animationend', () => {
            statusArea.classList.remove('msg-enter');
        }, { once: true });
    }

    /**
     * Hide the status message.
     * @private
     */
    _hideStatus() {
        const { statusArea } = this._elements;
        if (statusArea) {
            statusArea.classList.add('hidden');
        }
    }

    /**
     * Clear the transcription display and reset text.
     * @private
     */
    _clearTranscription() {
        this._finalTranscript = '';
        this._transcriptionText = '';
        this._updateTranscriptionDisplay('');
        this._updateWordCount('');
        this._eventBus.publish('transcription:cleared');
    }

    // =========================================================================
    // Timer
    // =========================================================================

    /**
     * Start the recording timer.
     * @private
     */
    _startTimer() {
        this._recordingStartTime = Date.now();
        const { timerEl } = this._elements;
        if (!timerEl) return;

        this._timerInterval = setInterval(() => {
            const elapsed = Date.now() - this._recordingStartTime;
            const minutes = Math.floor(elapsed / 60000);
            const seconds = Math.floor((elapsed % 60000) / 1000);
            timerEl.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
        }, 1000);
    }

    /**
     * Stop the recording timer.
     * @private
     */
    _stopTimer() {
        if (this._timerInterval) {
            clearInterval(this._timerInterval);
            this._timerInterval = null;
        }
    }

    // =========================================================================
    // Browser support
    // =========================================================================

    /**
     * Check if the browser supports Web Speech API.
     * @private
     */
    _checkBrowserSupport() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

        if (!SpeechRecognition) {
            const { recordBtn } = this._elements;
            if (recordBtn) {
                recordBtn.disabled = true;
                recordBtn.title = 'Tu navegador no soporta reconocimiento de voz. Usa Chrome o Edge.';
            }
            this._showError(
                'Reconocimiento de voz no disponible',
                'Usa Google Chrome o Microsoft Edge para acceder a esta funcion.'
            );
        }
    }

    // =========================================================================
    // DOM binding
    // =========================================================================

    /**
     * Bind all DOM element references.
     * @private
     */
    _bindElements() {
        this._elements = {
            recordBtn: document.getElementById('record-btn'),
            stopBtn: document.getElementById('stop-btn'),
            sendBtn: document.getElementById('send-btn'),
            clearBtn: document.getElementById('clear-btn'),
            stateEl: document.getElementById('recording-state'),
            indicator: document.getElementById('recording-indicator'),
            stateText: document.getElementById('recording-state-text'),
            timerEl: document.getElementById('recording-timer'),
            transcriptionDisplay: document.getElementById('transcription-display'),
            placeholder: document.getElementById('transcription-placeholder'),
            wordCount: document.getElementById('word-count'),
            errorContainer: document.getElementById('error-container'),
            errorMessage: document.getElementById('error-message'),
            errorDetail: document.getElementById('error-detail'),
            errorDismiss: document.getElementById('error-dismiss'),
            statusArea: document.getElementById('status-area'),
            statusText: document.getElementById('status-text'),
        };
    }

    /**
     * Bind event listeners to DOM elements.
     * @private
     */
    _bindEvents() {
        const { recordBtn, stopBtn, sendBtn, clearBtn, errorDismiss } = this._elements;

        if (recordBtn) {
            recordBtn.addEventListener('click', () => this.startRecording());
        }

        if (stopBtn) {
            stopBtn.addEventListener('click', () => this.stopRecording());
        }

        if (sendBtn) {
            sendBtn.addEventListener('click', () => this.sendTranscription());
        }

        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                this._clearTranscription();
                this._hideError();
                this._hideStatus();
                this._setState('idle');

                // Reset timer display
                const { timerEl } = this._elements;
                if (timerEl) timerEl.textContent = '00:00';
            });
        }

        if (errorDismiss) {
            errorDismiss.addEventListener('click', () => this._hideError());
        }
    }
}

// Make available globally
window.VoiceRecordingController = VoiceRecordingController;
