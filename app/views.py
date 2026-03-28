"""Views for VoiceFlow Kanban application.

Template-rendering views for pages and HTMX partial endpoints.
Page views serve full HTML. HTMX views return HTML fragments.
All task data is synced from the client's localStorage via hidden fields
or JSON payloads - the server mirrors the client state.
"""

import json

from django.shortcuts import render, redirect
from django.http import HttpResponse, JsonResponse
from django.template.loader import render_to_string
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods, require_GET


# ---------------------------------------------------------------------------
# Page Views (full HTML)
# ---------------------------------------------------------------------------

def index(request):
    """Redirect root to voice capture view."""
    return redirect('voice_capture')


def voice_capture(request):
    """Render voice capture interface (Vista 1)."""
    context = {
        'page_title': 'Voice Capture',
        'active_view': 'voice_capture',
        'is_htmx': request.headers.get('HX-Request', '') == 'true',
    }
    if context['is_htmx']:
        return render(request, 'app/voice_capture.html', context)
    return render(request, 'app/voice_capture.html', context)


def kanban_board(request):
    """Render kanban board interface (Vista 2)."""
    context = {
        'page_title': 'Kanban Board',
        'active_view': 'kanban_board',
        'is_htmx': request.headers.get('HX-Request', '') == 'true',
    }
    if context['is_htmx']:
        return render(request, 'app/kanban_board.html', context)
    return render(request, 'app/kanban_board.html', context)


# ---------------------------------------------------------------------------
# HTMX Partial Views (HTML fragments)
# ---------------------------------------------------------------------------

@require_GET
def task_form_partial(request):
    """Return the task edit/create modal as an HTML fragment."""
    task = {
        'id': request.GET.get('id', ''),
        'title': request.GET.get('title', ''),
        'content': request.GET.get('content', ''),
        'status': request.GET.get('status', 'abierto'),
    }
    context = {'task': task}
    return render(request, 'app/partials/task_form.html', context)


@require_http_methods(["POST"])
def task_save(request):
    """Save a task from HTMX form submission.

    Returns the updated modal (with errors if any) or closes it
    and returns a toast notification + updated card.
    """
    task_id = request.POST.get('task_id', '').strip()
    title = request.POST.get('title', '').strip()
    content = request.POST.get('content', '').strip()
    status = request.POST.get('status', 'abierto')

    # Validate
    if not title:
        context = {
            'task': {
                'id': task_id,
                'title': title,
                'content': content,
                'status': status,
            },
            'error': 'El titulo es obligatorio',
        }
        return render(request, 'app/partials/task_form.html', context)

    # Build response: close modal + return toast
    is_new = not task_id
    message = 'Tarea creada' if is_new else 'Tarea actualizada'

    # Return toast fragment + close modal via HX-Trigger
    response = render(request, 'app/partials/toast.html', {
        'message': message,
        'bg_class': 'bg-green-600',
        'icon': '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>',
    })
    response['HX-Trigger'] = json.dumps({
        'taskSaved': {'id': task_id, 'title': title, 'content': content, 'status': status, 'isNew': is_new},
        'closeModal': True,
    })
    return response


@require_http_methods(["POST"])
def task_delete(request, task_id):
    """Delete a task. Returns empty HTML to swap out the card."""
    response = HttpResponse('')
    response['HX-Trigger'] = json.dumps({
        'taskDeleted': {'id': task_id},
        'showToast': {'message': 'Tarea eliminada', 'type': 'info'},
    })
    return response


@require_http_methods(["POST"])
def task_move(request):
    """Move a task between columns.

    Expects JSON body: {taskId, fromColumn, toColumn}
    """
    try:
        data = json.loads(request.body)
        task_id = data.get('taskId')
        to_column = data.get('toColumn')

        if not task_id or not to_column:
            return JsonResponse({'error': 'Missing required fields'}, status=400)

        column_labels = {
            'abierto': 'Abierto',
            'pendiente': 'Pendiente',
            'en_progreso': 'En Progreso',
            'revision': 'Revision',
            'completado': 'Completado',
        }

        response = JsonResponse({'success': True, 'taskId': task_id, 'column': to_column})
        response['HX-Trigger'] = json.dumps({
            'showToast': {'message': f'Tarea movida a {column_labels.get(to_column, to_column)}', 'type': 'success'},
        })
        return response
    except json.JSONDecodeError:
        return JsonResponse({'error': 'Invalid JSON'}, status=400)


# ---------------------------------------------------------------------------
# Error Handlers
# ---------------------------------------------------------------------------

def handler_404(request, exception):
    """Custom 404 error handler."""
    return render(request, 'app/404.html', status=404)


def handler_500(request):
    """Custom 500 error handler."""
    return render(request, 'app/500.html', status=500)
