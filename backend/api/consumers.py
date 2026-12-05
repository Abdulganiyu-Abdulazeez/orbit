from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.db.models import Q
from django.utils import timezone

from auth_api.models import AuthToken

from .models import EventRoom


@database_sync_to_async
def _authenticate_token(raw_token: str):
    if not raw_token:
        return None
    try:
        token = AuthToken.objects.select_related("user").get(token=raw_token, is_active=True)
        if token.expires_at < timezone.now() or not token.user.is_active:
            return None
        return token.user
    except AuthToken.DoesNotExist:
        return None


@database_sync_to_async
def _get_user_event_ids(user_id: int) -> list[int]:
    return list(
        EventRoom.objects.filter(
            Q(host_id=user_id) | Q(participants__id=user_id),
            is_active=True,
        )
        .distinct()
        .values_list("id", flat=True)
    )


class LiveLocationConsumer(AsyncJsonWebsocketConsumer):
    """Token-authenticated WebSocket consumer for real-time friend & event venue pins."""

    async def connect(self):
        query_params = parse_qs(self.scope.get("query_string", b"").decode("utf-8"))
        token_list = query_params.get("token") or []
        token = token_list[0] if token_list else ""

        self.user = await _authenticate_token(token)
        if self.user is None:
            await self.close(code=4001)
            return

        self.joined_groups: list[str] = [f"user_{self.user.id}"]
        event_ids = await _get_user_event_ids(self.user.id)
        for event_id in event_ids:
            self.joined_groups.append(f"event_{event_id}")

        for group in self.joined_groups:
            await self.channel_layer.group_add(group, self.channel_name)

        await self.accept()
        await self.send_json({"event": "connected", "user_id": self.user.id})

    async def disconnect(self, close_code):
        for group in getattr(self, "joined_groups", []):
            await self.channel_layer.group_discard(group, self.channel_name)

    async def receive_json(self, content, **kwargs):
        action = content.get("action")
        if action == "subscribe_event":
            event_id = content.get("event_id")
            if isinstance(event_id, int):
                allowed_ids = await _get_user_event_ids(self.user.id)
                if event_id in allowed_ids:
                    group = f"event_{event_id}"
                    if group not in self.joined_groups:
                        await self.channel_layer.group_add(group, self.channel_name)
                        self.joined_groups.append(group)
                    await self.send_json({"event": "subscribed", "event_id": event_id})

    async def live_message(self, event):
        await self.send_json(event["payload"])
