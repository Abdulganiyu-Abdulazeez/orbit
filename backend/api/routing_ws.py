from django.urls import path

from .consumers import LiveLocationConsumer

websocket_urlpatterns = [
    path("ws/live/", LiveLocationConsumer.as_asgi()),
]
