from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.utils import timezone

from auth_api.models import AuthToken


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


class LiveLocationConsumer(AsyncJsonWebsocketConsumer):
    """Token-authenticated WebSocket consumer for real-time friend pins.

    Each person has one group. Who a position is sent to is decided when it is sent.
    """

    async def connect(self):
        query_params = parse_qs(self.scope.get("query_string", b"").decode("utf-8"))
        self.token = (query_params.get("token") or [""])[0]

        self.user = await _authenticate_token(self.token)
        if self.user is None:
            await self.close(code=4001)
            return

        self.group = f"user_{self.user.id}"
        await self.channel_layer.group_add(self.group, self.channel_name)
        await self.accept()
        await self.send_json({"event": "connected", "user_id": self.user.id})

    async def disconnect(self, close_code):
        if group := getattr(self, "group", None):
            await self.channel_layer.group_discard(group, self.channel_name)

    async def live_message(self, event):
        # Signing out ends the token, and must end what an open connection receives too
        if await _authenticate_token(self.token) is None:
            await self.close(code=4001)
            return
        await self.send_json(event["payload"])
