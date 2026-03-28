/**
 * TaskParsingService - NLP heuristics for task extraction from Spanish text.
 *
 * Detects action verbs, commitment phrases, and implicit tasks
 * from transcribed voice input. Produces structured task objects
 * with confidence scores.
 */
class TaskParsingService {
    constructor() {
        // Spanish action verbs (infinitive + common conjugated forms)
        this._actionVerbs = [
            // Core action verbs
            'hacer', 'comprar', 'llamar', 'enviar', 'revisar', 'preparar',
            'organizar', 'limpiar', 'cocinar', 'estudiar', 'trabajar', 'leer',
            'escribir', 'terminar', 'iniciar', 'completar', 'entregar', 'reunir',
            'planear', 'agendar', 'resolver', 'investigar', 'contactar', 'visitar',
            'confirmar', 'cancelar', 'programar', 'instalar', 'configurar',
            'actualizar', 'crear', 'disenar', 'desarrollar', 'probar', 'corregir',
            'mejorar', 'documentar', 'publicar', 'enviar', 'responder', 'preguntar',
            'verificar', 'checar', 'revisar', 'analizar', 'evaluar', 'calcular',
            'comparar', 'seleccionar', 'elegir', 'decidir', 'aprobar', 'rechazar',
            'pagar', 'cobrar', 'facturar', 'cotizar', 'presupuestar',
            'contratar', 'despedir', 'capacitar', 'entrenar',
            'construir', 'montar', 'armar', 'desarmar', 'reparar', 'arreglar',
            'cambiar', 'mover', 'trasladar', 'copiar', 'pegar', 'cortar',
            'imprimir', 'escanear', 'fotocopiar', 'archivar', 'guardar',
            'borrar', 'eliminar', 'destruir', 'tirar', 'reciclar',
            'comunicar', 'avisar', 'notificar', 'informar', 'reportar',
            'presentar', 'explicar', 'ensenar', 'mostrar', 'demostrar',
            'buscar', 'encontrar', 'ubicar', 'identificar', 'clasificar',
            'ordenar', 'priorizar', 'fijar', 'establecer', 'definir',
            'implementar', 'ejecutar', 'aplicar', 'usar', 'utilizar',
            'abrir', 'cerrar', 'conectar', 'desconectar', 'encender', 'apagar',
            'subir', 'bajar', 'cargar', 'descargar', 'exportar', 'importar',
            // Common conjugated forms (first person present)
            'tengo que', 'necesito', 'debo', 'quiero', 'voy a', 'puedo',
            'tengo pensado', 'estoy planeando', 'me toca', 'me toca',
            'tengo pendiente', 'me falta', 'me queda',
            // Imperative forms
            'haz', 'hazlo', 'has', 've', 'pon', 'di', 'dale', 'avisa',
            'llama', 'manda', 'envia', 'checa', 'revisa', 'busca',
            'compra', 'paga', 'llama', 'escribe', 'lee', 'termina',
        ];

        // Commitment / obligation phrases
        this._commitmentPhrases = [
            'tengo que', 'necesito', 'debo', 'hay que', 'es necesario',
            'tengo pendiente', 'no olvides', 'recuerda', 'no se te olvide',
            'mañana', 'esta semana', 'el lunes', 'el martes', 'el miercoles',
            'el jueves', 'el viernes', 'el sabado', 'el domingo',
            'proximo', 'antes de', 'para el', 'hasta el',
            'lo antes posible', 'urgentemente', 'ya', 'hoy',
            'en la mañana', 'en la tarde', 'en la noche',
            'primero', 'despues', 'luego', 'al final',
            'importante', 'urgente', 'prioridad', 'necesario',
            'me comprometo a', 'me encargo de', 'yo me encargo',
            'voy a', 'planeo', 'tengo planeado',
            'tengo que entregar', 'hay que terminar', 'falta',
        ];

        // Time references (useful for task context)
        this._timeReferences = [
            'mañana', 'hoy', 'ahora', 'luego', 'despues', 'antes',
            'esta semana', 'este fin de semana', 'el proximo',
            'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo',
            'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
            'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
        ];
    }

    /**
     * Analyze text and extract tasks.
     * @param {string} text - Transcribed text
     * @returns {{ tasks: Object[], confidence: number }}
     */
    analyzeText(text) {
        if (!text || typeof text !== 'string' || text.trim().length === 0) {
            return { tasks: [], confidence: 0 };
        }

        // Preprocess text
        const cleanText = this._preprocessText(text);
        const sentences = this._splitIntoSentences(cleanText);

        const tasks = [];

        for (const sentence of sentences) {
            const trimmed = sentence.trim();
            if (!trimmed || trimmed.length < 3) continue;

            const analysis = this._analyzeSentence(trimmed);

            if (analysis.isTask && analysis.confidence >= 0.3) {
                const subIdeas = this._separateIdeas(trimmed);

                for (const idea of subIdeas) {
                    const refactored = this._refactorTask(idea);
                    if (refactored.title) {
                        tasks.push({
                            id: null, // Will be assigned by StorageManager
                            title: refactored.title,
                            content: refactored.content || trimmed,
                            status: 'abierto',
                            confidence: analysis.confidence,
                            sourceText: trimmed,
                        });
                    }
                }
            }
        }

        // If no tasks were extracted but we have text, create a single task from the whole text
        if (tasks.length === 0 && cleanText.length > 5) {
            const refactored = this._refactorTask(cleanText);
            tasks.push({
                id: null,
                title: refactored.title,
                content: cleanText,
                status: 'abierto',
                confidence: 0.2,
                sourceText: cleanText,
            });
        }

        // Calculate overall confidence
        const avgConfidence = tasks.length > 0
            ? tasks.reduce((sum, t) => sum + t.confidence, 0) / tasks.length
            : 0;

        return { tasks, confidence: avgConfidence };
    }

    // =========================================================================
    // Core methods
    // =========================================================================

    /**
     * Split text into sentences.
     * @param {string} text
     * @returns {string[]}
     * @private
     */
    _splitIntoSentences(text) {
        // Split on common Spanish sentence delimiters
        return text
            .split(/[.!?;]+/)
            .map(s => s.trim())
            .filter(s => s.length > 0);
    }

    /**
     * Detect action verbs in a sentence.
     * @param {string} sentence
     * @returns {{ found: boolean, verbs: string[], strength: number }}
     * @private
     */
    _detectActionVerbs(sentence) {
        const lowerSentence = sentence.toLowerCase();
        const found = [];

        for (const verb of this._actionVerbs) {
            // Check for word boundary match
            const regex = new RegExp(`\\b${this._escapeRegex(verb)}\\b`, 'i');
            if (regex.test(lowerSentence)) {
                found.push(verb);
            }
        }

        return {
            found: found.length > 0,
            verbs: found,
            strength: Math.min(found.length / 2, 1), // Normalize: 2 verbs = full strength
        };
    }

    /**
     * Detect commitment phrases in a sentence.
     * @param {string} sentence
     * @returns {{ found: boolean, phrases: string[], strength: number }}
     * @private
     */
    _detectCommitmentPhrases(sentence) {
        const lowerSentence = sentence.toLowerCase();
        const found = [];

        for (const phrase of this._commitmentPhrases) {
            if (lowerSentence.includes(phrase)) {
                found.push(phrase);
            }
        }

        return {
            found: found.length > 0,
            phrases: found,
            strength: Math.min(found.length / 2, 1),
        };
    }

    /**
     * Infer the intent of a sentence.
     * @param {string} sentence
     * @returns {{ type: string, confidence: number }}
     * @private
     */
    _inferIntent(sentence) {
        const lower = sentence.toLowerCase().trim();

        // Questions
        if (/^(que|como|cuando|donde|por que|quien|cual|cuanto|hay|es|esta|puedo|sera)\b/i.test(lower) &&
            lower.endsWith('?') || /^(que|como|cuando|donde|por que|quien)\s/i.test(lower)) {
            return { type: 'question', confidence: 0.1 };
        }

        // Detect action and commitment signals
        const action = this._detectActionVerbs(sentence);
        const commitment = this._detectCommitmentPhrases(sentence);

        // Strong task indicators
        if (commitment.found && action.found) {
            return { type: 'task', confidence: 0.9 + (commitment.strength * 0.1) };
        }

        // Commitment phrase without explicit action verb
        if (commitment.found) {
            return { type: 'task', confidence: 0.7 + (commitment.strength * 0.1) };
        }

        // Action verb without commitment
        if (action.found) {
            return { type: 'task', confidence: 0.5 + (action.strength * 0.2) };
        }

        // Statements with implicit future action
        if (/\b(mañana|hoy|luego|despues|proximo|esta semana)\b/i.test(lower)) {
            return { type: 'task', confidence: 0.4 };
        }

        // Default: informational statement
        return { type: 'information', confidence: 0.2 };
    }

    /**
     * Separate mixed ideas within a sentence.
     * @param {string} sentence
     * @returns {string[]}
     * @private
     */
    _separateIdeas(sentence) {
        // Try to split on conjunctions that indicate separate ideas
        const conjunctions = /\b(y tambien|ademas|tambien|por otro lado|igualmente)\b/i;
        const parts = sentence.split(conjunctions);

        // Filter out the conjunction words themselves and empty parts
        const ideas = parts
            .map(p => p.trim())
            .filter(p => p.length > 3)
            .filter(p => !conjunctions.test(p));

        // If no split happened, return original sentence
        if (ideas.length <= 1) {
            return [sentence.trim()];
        }

        return ideas;
    }

    /**
     * Refactor raw text into a clear, actionable task.
     * @param {string} rawText
     * @returns {{ title: string, content: string, priority: string }}
     * @private
     */
    _refactorTask(rawText) {
        let text = rawText.trim();

        if (!text) {
            return { title: '', content: '', priority: 'medium' };
        }

        // Capitalize first letter
        text = text.charAt(0).toUpperCase() + text.slice(1);

        // Remove trailing punctuation
        text = text.replace(/[.,;:!?\s]+$/, '');

        // Generate a concise title (max ~80 chars)
        let title = text;
        if (title.length > 80) {
            // Try to cut at a natural break point
            const cutPoint = title.lastIndexOf(' ', 77);
            title = title.substring(0, cutPoint > 40 ? cutPoint : 77) + '...';
        }

        // Determine priority based on keywords
        const lowerText = rawText.toLowerCase();
        let priority = 'medium';

        if (/\b(urgente|urgentemente|ya|inmediatamente|lo antes posible|rapido)\b/i.test(lowerText)) {
            priority = 'high';
        } else if (/\b(cuando pueda|algun dia|eventualmente|no es urgente)\b/i.test(lowerText)) {
            priority = 'low';
        }

        return {
            title,
            content: rawText.trim(),
            priority,
        };
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    /**
     * Preprocess text for analysis.
     * @param {string} text
     * @returns {string}
     * @private
     */
    _preprocessText(text) {
        return text
            .replace(/\s+/g, ' ')  // Normalize whitespace
            .trim();
    }

    /**
     * Analyze a single sentence for task potential.
     * @param {string} sentence
     * @returns {{ isTask: boolean, confidence: number }}
     * @private
     */
    _analyzeSentence(sentence) {
        const intent = this._inferIntent(sentence);
        return {
            isTask: intent.type === 'task',
            confidence: intent.confidence,
        };
    }

    /**
     * Escape special regex characters in a string.
     * @param {string} str
     * @returns {string}
     * @private
     */
    _escapeRegex(str) {
        return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
}

// Make available globally
window.TaskParsingService = TaskParsingService;
