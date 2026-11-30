"""Sentry setup must match the installed SDK and must not stop Gunicorn from booting."""

import os
from unittest import mock

from django.test import SimpleTestCase

from academia_blockchain.sentry_config import configure_sentry


class ConfigureSentryTests(SimpleTestCase):
    def tearDown(self):
        import sentry_sdk

        client = sentry_sdk.get_client()
        close = getattr(client, "close", None)
        if close is not None:
            close()

    def test_production_init_uses_sdk3_options(self):
        env = {
            "SENTRY_DSN": "https://public@o0.ingest.sentry.io/0",
            "ENVIRONMENT": "PRODUCTION",
            "SENTRY_TRACES_SAMPLE_RATE": "0.1",
            "SENTRY_PROFILES_SAMPLE_RATE": "0.0",
        }
        with mock.patch.dict(os.environ, env, clear=False):
            configure_sentry()

        import sentry_sdk

        options = sentry_sdk.get_client().options
        self.assertNotIn("profiles_sample_rate", options)
        self.assertNotIn("send_default_pii", options)
        self.assertEqual(options["traces_sample_rate"], 0.1)
        self.assertEqual(options["profile_session_sample_rate"], 0.0)
        self.assertEqual(options["profile_lifecycle"], "trace")
        self.assertTrue(options["data_collection"]["user_info"])

    def test_unknown_option_does_not_crash_startup(self):
        env = {
            "SENTRY_DSN": "https://public@o0.ingest.sentry.io/0",
            "ENVIRONMENT": "PRODUCTION",
        }
        with mock.patch.dict(os.environ, env, clear=False):
            with mock.patch(
                "sentry_sdk.init",
                side_effect=TypeError("Unknown option 'profiles_sample_rate'"),
            ):
                configure_sentry()
