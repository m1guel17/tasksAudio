"""Root URL configuration for VoiceFlow Kanban.

Routes:
  /               -> redirects to voice capture
  /voice-capture/ -> voice recording interface (Vista 1)
  /kanban/        -> kanban board interface (Vista 2)
  /admin/         -> Django admin
"""

from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', include('app.urls')),
]
