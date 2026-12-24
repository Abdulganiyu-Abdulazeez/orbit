"""Vercel runs this once per deployment, before the new version goes live."""

import os

import django
from django.core.management import call_command

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")
django.setup()

call_command("collectstatic", "--noinput", verbosity=0)

# Previews share nothing with the real database, so only production may change it
if os.environ.get("VERCEL_ENV") == "production":
    call_command("migrate", "--noinput")
    call_command("seed_unilag")
