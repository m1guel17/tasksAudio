"""URL configuration for VoiceFlow Kanban application."""

from django.urls import path
from django.views.generic import RedirectView

from . import views

urlpatterns = [
    # Page views
    path('', RedirectView.as_view(url='/voice-capture/', permanent=False)),
    path('voice-capture/', views.voice_capture, name='voice_capture'),
    path('kanban/', views.kanban_board, name='kanban_board'),

    # HTMX partial endpoints
    path('htmx/task-form/', views.task_form_partial, name='task_form'),
    path('htmx/task-save/', views.task_save, name='task_save'),
    path('htmx/task-delete/<str:task_id>/', views.task_delete, name='task_delete'),
    path('htmx/task-move/', views.task_move, name='task_move'),
]
