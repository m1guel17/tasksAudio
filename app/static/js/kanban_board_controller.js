/**
 * KanbanBoardController - Manages the Kanban board rendering and interactions.
 *
 * Handles drag-and-drop between columns, inline task card rendering,
 * task editing via modal, task deletion, column counters, toast
 * notifications, and empty states.
 *
 * DOM Dependencies (must exist in kanban_board.html):
 *   #kanban-board       - Board container
 *   #total-task-count   - Total task counter
 *   #add-task-btn       - Add new task button
 *   #task-edit-modal    - Edit modal container
 *   #modal-backdrop     - Modal backdrop
 *   #modal-panel        - Modal panel
 *   #modal-close-btn    - Modal close button
 *   #modal-cancel-btn   - Modal cancel button
 *   #task-edit-form     - Edit form element
 *   #edit-task-id       - Hidden task ID input
 *   #edit-task-title    - Title input
 *   #edit-task-content  - Content textarea
 *   #edit-task-status   - Status select
 *   #toast-container    - Toast notification container
 *   .kanban-card-list   - Column card containers (data-status attribute)
 *   #count-{status}     - Column task counters
 */
class KanbanBoardController {
    /**
     * @param {EventBus} eventBus
     * @param {StorageManager} storageManager
     */
    constructor(eventBus, storageManager) {
        this._eventBus = eventBus;
        this._storageManager = storageManager;

        /** @type {string|null} Currently dragged task ID */
        this._draggedTaskId = null;

        /** @type {string|null} Source column for drag */
        this._dragSourceColumnId = null;

        // Column color mapping
        this._columnColors = {
            abierto: { bg: 'bg-gray-50', border: 'border-gray-200', dot: 'bg-gray-500', text: 'text-gray-700' },
            pendiente: { bg: 'bg-blue-50', border: 'border-blue-200', dot: 'bg-blue-500', text: 'text-blue-700' },
            en_progreso: { bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500', text: 'text-amber-700' },
            revision: { bg: 'bg-purple-50', border: 'border-purple-200', dot: 'bg-purple-500', text: 'text-purple-700' },
            completado: { bg: 'bg-green-50', border: 'border-green-200', dot: 'bg-green-500', text: 'text-green-700' },
        };
    }

    /**
     * Initialize the board: render, bind events, load data.
     */
    init() {
        this.renderBoard();
        this._bindEvents();
        this._eventBus.publish('board:rendered');
    }

    // =========================================================================
    // Rendering
    // =========================================================================

    /**
     * Render the complete board from storage.
     * @param {Object} [options] - Render options
     * @param {boolean} [options.animate=false] - Animate card entry
     * @param {string[]} [options.highlightIds=[]] - Task IDs to highlight
     */
    renderBoard(options = {}) {
        const tasks = this._storageManager.getAllTasks();
        const kanbanState = this._storageManager.getKanbanState();

        // Clear all card lists
        const cardLists = document.querySelectorAll('.kanban-card-list');
        cardLists.forEach(list => {
            // Remove all task cards but keep empty state
            list.querySelectorAll('.task-card').forEach(card => card.remove());
        });

        // Render tasks into columns based on their status
        for (const task of tasks) {
            const columnList = document.querySelector(`.kanban-card-list[data-status="${task.status}"]`);
            if (columnList) {
                const shouldHighlight = options.highlightIds && options.highlightIds.includes(task.id);
                const card = this.renderTaskCard(task, {
                    animate: options.animate,
                    highlight: shouldHighlight,
                });
                columnList.appendChild(card);
            }
        }

        // Also respect kanban state ordering if it has tasks
        this.updateColumnCounts();
        this._updateEmptyStates();
    }

    /**
     * Create a task card DOM element.
     * @param {Object} task - Task object
     * @param {Object} [options] - Render options
     * @param {boolean} [options.animate=false] - Enable entry animation
     * @param {boolean} [options.highlight=false] - Highlight newly created card
     * @returns {HTMLElement}
     */
    renderTaskCard(task, options = {}) {
        const card = document.createElement('div');
        card.className = 'task-card';
        card.setAttribute('data-task-id', task.id);
        card.setAttribute('draggable', 'true');
        card.setAttribute('role', 'listitem');
        card.setAttribute('aria-label', `Tarea: ${task.title}`);

        if (options.animate) {
            card.classList.add('card-enter');
            card.addEventListener('animationend', () => card.classList.remove('card-enter'), { once: true });
        }

        if (options.highlight) {
            card.classList.add('card-highlight');
            card.addEventListener('animationend', () => card.classList.remove('card-highlight'), { once: true });
        }

        const shortId = task.id.substring(task.id.length - 6);
        const createdDate = task.createdAt ? this._formatRelativeTime(task.createdAt) : '';

        card.innerHTML = `
            <div class="flex items-start justify-between gap-2 mb-2">
                <h3 class="text-sm font-medium text-gray-900 leading-snug flex-1 line-clamp-2">${this._escapeHtml(task.title)}</h3>
                <div class="flex items-center gap-1 flex-shrink-0">
                    <button class="btn-icon btn-edit p-1 rounded text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            data-action="edit" data-task-id="${task.id}"
                            aria-label="Editar tarea: ${this._escapeHtml(task.title)}">
                        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/>
                        </svg>
                    </button>
                    <button class="btn-icon btn-delete p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                            data-action="delete" data-task-id="${task.id}"
                            aria-label="Eliminar tarea: ${this._escapeHtml(task.title)}">
                        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
                        </svg>
                    </button>
                </div>
            </div>
            ${task.content ? `<div class="card-content mb-2"><p class="text-xs text-gray-500 leading-relaxed line-clamp-3">${this._escapeHtml(task.content)}</p></div>` : ''}
            <div class="flex items-center justify-between mt-2 pt-2 border-t border-gray-100">
                <span class="task-id text-[10px] font-mono text-gray-300 tabular-nums">#${shortId}</span>
                <span class="task-created text-[10px] text-gray-400">${createdDate}</span>
            </div>
        `;

        return card;
    }

    // =========================================================================
    // Drag and Drop
    // =========================================================================

    /**
     * Initialize drag-and-drop event delegation.
     */
    initDragAndDrop() {
        const board = document.getElementById('kanban-board');
        if (!board) return;

        // Use event delegation on the board
        board.addEventListener('dragstart', (e) => this.handleDragStart(e));
        board.addEventListener('dragover', (e) => this.handleDragOver(e));
        board.addEventListener('dragleave', (e) => this.handleDragLeave(e));
        board.addEventListener('drop', (e) => this.handleDrop(e));
        board.addEventListener('dragend', (e) => this.handleDragEnd(e));
    }

    /**
     * Handle drag start.
     * @param {DragEvent} event
     */
    handleDragStart(event) {
        const card = event.target.closest('.task-card');
        if (!card) return;

        this._draggedTaskId = card.getAttribute('data-task-id');
        const cardList = card.closest('.kanban-card-list');
        this._dragSourceColumnId = cardList ? cardList.getAttribute('data-status') : null;

        card.classList.add('dragging');

        // Set drag data
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', this._draggedTaskId);

        // Slight delay to allow the browser to create drag image
        setTimeout(() => {
            card.style.opacity = '0.5';
        }, 0);
    }

    /**
     * Handle drag over a valid drop target.
     * @param {DragEvent} event
     */
    handleDragOver(event) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';

        const cardList = event.target.closest('.kanban-card-list');
        if (cardList) {
            cardList.classList.add('drag-over');
        }
    }

    /**
     * Handle drag leave.
     * @param {DragEvent} event
     */
    handleDragLeave(event) {
        const cardList = event.target.closest('.kanban-card-list');
        if (cardList && !cardList.contains(event.relatedTarget)) {
            cardList.classList.remove('drag-over');
        }
    }

    /**
     * Handle drop on a valid target.
     * @param {DragEvent} event
     */
    handleDrop(event) {
        event.preventDefault();

        const cardList = event.target.closest('.kanban-card-list');
        if (!cardList) return;

        cardList.classList.remove('drag-over');

        const toColumnId = cardList.getAttribute('data-status');
        const taskId = this._draggedTaskId;

        if (!taskId || !toColumnId) return;

        // Skip if dropped on same column
        if (this._dragSourceColumnId === toColumnId) return;

        // Move task in storage
        this.moveTask(taskId, toColumnId);
    }

    /**
     * Handle drag end (cleanup).
     * @param {DragEvent} event
     */
    handleDragEnd(event) {
        const card = event.target.closest('.task-card');
        if (card) {
            card.classList.remove('dragging');
            card.style.opacity = '';
        }

        // Remove all drag-over highlights
        document.querySelectorAll('.kanban-card-list.drag-over').forEach(el => {
            el.classList.remove('drag-over');
        });

        this._draggedTaskId = null;
        this._dragSourceColumnId = null;
    }

    // =========================================================================
    // Task operations
    // =========================================================================

    /**
     * Move a task to a different column.
     * @param {string} taskId
     * @param {string} toColumnId
     */
    moveTask(taskId, toColumnId) {
        const task = this._storageManager.getTask(taskId);
        if (!task) return;

        const fromColumnId = task.status;

        // Update storage
        this._storageManager.moveTask(taskId, fromColumnId, toColumnId);

        // Re-render affected columns
        this.renderBoard();

        const columnLabels = {
            abierto: 'Abierto',
            pendiente: 'Pendiente',
            en_progreso: 'En Progreso',
            revision: 'Revision',
            completado: 'Completado',
        };

        this.showToast(`Tarea movida a ${columnLabels[toColumnId] || toColumnId}`, 'success');
    }

    /**
     * Open the edit modal for a task.
     * @param {string} taskId
     */
    editTask(taskId) {
        const task = this._storageManager.getTask(taskId);
        if (!task) return;

        this.openEditModal(task);
    }

    /**
     * Delete a task by ID.
     * @param {string} taskId
     */
    deleteTask(taskId) {
        const task = this._storageManager.getTask(taskId);
        if (!task) return;

        // Confirm deletion
        if (!confirm(`Eliminar la tarea "${task.title}"?`)) {
            return;
        }

        // Animate card out
        const card = document.querySelector(`.task-card[data-task-id="${taskId}"]`);
        if (card) {
            card.classList.add('card-exit');
            card.addEventListener('animationend', () => {
                this._storageManager.deleteTask(taskId);
                this.renderBoard();
            }, { once: true });
        } else {
            this._storageManager.deleteTask(taskId);
            this.renderBoard();
        }

        this.showToast('Tarea eliminada', 'info');
    }

    /**
     * Update a task card in place.
     * @param {string} taskId
     */
    updateTaskCard(taskId) {
        const existingCard = document.querySelector(`.task-card[data-task-id="${taskId}"]`);
        const task = this._storageManager.getTask(taskId);

        if (!task) return;

        if (existingCard) {
            const newCard = this.renderTaskCard(task);
            existingCard.replaceWith(newCard);
        }

        this.updateColumnCounts();
    }

    // =========================================================================
    // Column counters
    // =========================================================================

    /**
     * Update task counts for all columns.
     */
    updateColumnCounts() {
        const statuses = ['abierto', 'pendiente', 'en_progreso', 'revision', 'completado'];
        let total = 0;

        for (const status of statuses) {
            const countEl = document.getElementById(`count-${status}`);
            const cardList = document.querySelector(`.kanban-card-list[data-status="${status}"]`);

            if (cardList && countEl) {
                const count = cardList.querySelectorAll('.task-card').length;
                countEl.textContent = count;
                total += count;
            }
        }

        this.updateTotalCount(total);
    }

    /**
     * Update the total task count display.
     * @param {number} [count]
     */
    updateTotalCount(count) {
        const totalEl = document.getElementById('total-task-count');
        if (!totalEl) return;

        if (count === undefined) {
            const tasks = this._storageManager.getAllTasks();
            count = tasks.length;
        }

        totalEl.textContent = `${count} tarea${count !== 1 ? 's' : ''}`;
    }

    // =========================================================================
    // Modal
    // =========================================================================

    /**
     * Open the edit modal with task data.
     * @param {Object} task
     */
    openEditModal(task) {
        const modal = document.getElementById('task-edit-modal');
        const panel = document.getElementById('modal-panel');
        const idInput = document.getElementById('edit-task-id');
        const titleInput = document.getElementById('edit-task-title');
        const contentInput = document.getElementById('edit-task-content');
        const statusSelect = document.getElementById('edit-task-status');

        if (!modal) return;

        // Fill form
        if (idInput) idInput.value = task.id;
        if (titleInput) titleInput.value = task.title || '';
        if (contentInput) contentInput.value = task.content || '';
        if (statusSelect) statusSelect.value = task.status || 'abierto';

        // Update title based on whether this is new or edit
        const modalTitle = document.getElementById('modal-title');
        if (modalTitle) {
            modalTitle.textContent = task.title ? 'Editar Tarea' : 'Nueva Tarea';
        }

        // Show modal with animation
        modal.classList.remove('hidden', 'modal-exit');
        modal.classList.add('flex', 'modal-enter');

        if (panel) {
            panel.classList.remove('modal-panel-exit');
            panel.classList.add('modal-panel-enter');
        }

        modal.addEventListener('animationend', () => {
            modal.classList.remove('modal-enter');
        }, { once: true });

        if (panel) {
            panel.addEventListener('animationend', () => {
                panel.classList.remove('modal-panel-enter');
            }, { once: true });
        }

        // Focus title input
        setTimeout(() => {
            if (titleInput) titleInput.focus();
        }, 100);
    }

    /**
     * Close the edit modal with exit animation.
     */
    closeEditModal() {
        const modal = document.getElementById('task-edit-modal');
        const panel = document.getElementById('modal-panel');

        if (!modal) return;

        // Add exit animations
        modal.classList.add('modal-exit');
        if (panel) {
            panel.classList.add('modal-panel-exit');
        }

        const cleanup = () => {
            modal.classList.add('hidden');
            modal.classList.remove('flex', 'modal-exit');
            if (panel) panel.classList.remove('modal-panel-exit');
        };

        // Use animationend for smooth exit, fallback to timeout
        modal.addEventListener('animationend', cleanup, { once: true });
        setTimeout(cleanup, 300); // Fallback
    }

    /**
     * Save task edit from form data.
     * @param {FormData} formData
     */
    saveTaskEdit(formData) {
        const taskId = formData.get('task_id');
        const title = formData.get('title')?.trim();
        const content = formData.get('content')?.trim() || '';
        const status = formData.get('status') || 'abierto';

        if (!title) {
            this.showToast('El titulo es obligatorio', 'error');
            return;
        }

        if (taskId) {
            // Update existing task
            const oldTask = this._storageManager.getTask(taskId);
            const oldStatus = oldTask ? oldTask.status : null;

            this._storageManager.updateTask(taskId, { title, content, status });

            // Handle column change if status changed
            if (oldStatus && oldStatus !== status) {
                this._storageManager.moveTask(taskId, oldStatus, status);
            }

            this.showToast('Tarea actualizada', 'success');
        } else {
            // Create new task
            const newTask = {
                id: this._storageManager.generateId(),
                title,
                content,
                status,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
            };

            this._storageManager.saveTask(newTask);
            this._storageManager.addTaskToColumn(newTask.id, status);
            this.showToast('Tarea creada', 'success');
        }

        this.closeEditModal();
        this.renderBoard();
    }

    // =========================================================================
    // Toast notifications
    // =========================================================================

    /**
     * Show a toast notification.
     * @param {string} message
     * @param {'success'|'error'|'info'} [type='info']
     */
    showToast(message, type = 'info') {
        const container = document.getElementById('toast-container');
        if (!container) return;

        const colorMap = {
            success: 'bg-green-600',
            error: 'bg-red-600',
            info: 'bg-gray-700',
        };

        const iconMap = {
            success: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>',
            error: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>',
            info: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
        };

        const toast = document.createElement('div');
        toast.className = `flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm text-white shadow-lg ${colorMap[type] || colorMap.info} toast-enter`;
        toast.innerHTML = `${iconMap[type] || iconMap.info}<span>${this._escapeHtml(message)}</span>`;

        container.appendChild(toast);

        // Remove enter animation class after it completes
        toast.addEventListener('animationend', () => {
            toast.classList.remove('toast-enter');
        }, { once: true });

        // Auto-dismiss after 3 seconds
        setTimeout(() => {
            toast.classList.add('toast-exit');
            toast.addEventListener('animationend', () => toast.remove(), { once: true });
        }, 3000);
    }

    // =========================================================================
    // Empty states
    // =========================================================================

    /**
     * Show the empty state for a column (hide if tasks present).
     * @private
     */
    _updateEmptyStates() {
        const cardLists = document.querySelectorAll('.kanban-card-list');
        cardLists.forEach(list => {
            const emptyState = list.querySelector('.empty-state');
            const taskCards = list.querySelectorAll('.task-card');
            const hasTasks = taskCards.length > 0;

            if (emptyState) {
                if (hasTasks) {
                    emptyState.classList.add('empty-state-hidden');
                } else {
                    emptyState.classList.remove('empty-state-hidden');
                }
            }
        });
    }

    // =========================================================================
    // Event binding
    // =========================================================================

    /**
     * Bind all DOM event listeners.
     * @private
     */
    _bindEvents() {
        // Board click delegation (edit, delete buttons)
        const board = document.getElementById('kanban-board');
        if (board) {
            board.addEventListener('click', (e) => {
                const editBtn = e.target.closest('[data-action="edit"]');
                const deleteBtn = e.target.closest('[data-action="delete"]');

                if (editBtn) {
                    e.preventDefault();
                    const taskId = editBtn.getAttribute('data-task-id');
                    this.editTask(taskId);
                }

                if (deleteBtn) {
                    e.preventDefault();
                    const taskId = deleteBtn.getAttribute('data-task-id');
                    this.deleteTask(taskId);
                }
            });

            // Initialize drag and drop
            this.initDragAndDrop();
        }

        // Add task button
        const addBtn = document.getElementById('add-task-btn');
        if (addBtn) {
            addBtn.addEventListener('click', () => {
                this.openEditModal({
                    id: '',
                    title: '',
                    content: '',
                    status: 'abierto',
                });
            });
        }

        // Modal close buttons
        const closeBtn = document.getElementById('modal-close-btn');
        const cancelBtn = document.getElementById('modal-cancel-btn');
        const backdrop = document.getElementById('modal-backdrop');

        if (closeBtn) {
            closeBtn.addEventListener('click', () => this.closeEditModal());
        }
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => this.closeEditModal());
        }
        if (backdrop) {
            backdrop.addEventListener('click', () => this.closeEditModal());
        }

        // Modal form submit
        const form = document.getElementById('task-edit-form');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                const formData = new FormData(form);
                this.saveTaskEdit(formData);
            });
        }

        // Escape key closes modal
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const modal = document.getElementById('task-edit-modal');
                if (modal && !modal.classList.contains('hidden')) {
                    this.closeEditModal();
                }
            }
        });

        // Listen for external task events
        this._eventBus.subscribe('task:created', () => this.renderBoard());
        this._eventBus.subscribe('task:updated', () => this.renderBoard());
        this._eventBus.subscribe('task:deleted', () => this.renderBoard());
        this._eventBus.subscribe('task:moved', () => this.renderBoard());
        this._eventBus.subscribe('tasks:extracted', (data) => {
            const ids = data.tasks ? data.tasks.map(t => t.id) : [];
            this.renderBoard({ animate: true, highlightIds: ids });
        });
    }

    // =========================================================================
    // Utilities
    // =========================================================================

    /**
     * Format an ISO date string as relative time in Spanish.
     * @param {string} isoDate
     * @returns {string}
     * @private
     */
    _formatRelativeTime(isoDate) {
        const date = new Date(isoDate);
        const now = new Date();
        const diffMs = now - date;
        const diffSec = Math.floor(diffMs / 1000);
        const diffMin = Math.floor(diffSec / 60);
        const diffHour = Math.floor(diffMin / 60);
        const diffDay = Math.floor(diffHour / 24);

        if (diffSec < 60) return 'ahora';
        if (diffMin < 60) return `hace ${diffMin}m`;
        if (diffHour < 24) return `hace ${diffHour}h`;
        if (diffDay < 7) return `hace ${diffDay}d`;

        return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    }

    /**
     * Escape HTML special characters.
     * @param {string} str
     * @returns {string}
     * @private
     */
    _escapeHtml(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
}

// Make available globally
window.KanbanBoardController = KanbanBoardController;
