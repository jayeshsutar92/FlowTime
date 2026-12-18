"""Isolated synthetic-fixture unit tests for Focus Coach deterministic ORM tools."""

import importlib
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from pydantic import ValidationError

from focusapp.ai.tools import (
    create_custom_preset,
    get_focus_stats,
    list_user_presets,
)
from focusapp.models import Preset, Session

User = get_user_model()


class FocusCoachToolsTests(TestCase):
    def setUp(self):
        self.user_one = User.objects.create_user(
            username="tool_user_1",
            email="tool1@example.com",
            password="StrongSyntheticPassword123!",
        )
        self.user_two = User.objects.create_user(
            username="tool_user_2",
            email="tool2@example.com",
            password="StrongSyntheticPassword123!",
        )

    def test_tools_module_import_triggers_zero_db_queries(self):
        import focusapp.ai.tools as tools_module

        with self.assertNumQueries(0):
            importlib.reload(tools_module)

    def test_get_focus_stats_empty_returns_zeroed_metrics(self):
        stats = get_focus_stats(self.user_one.id)

        self.assertEqual(
            stats,
            {
                "days": 7,
                "total_sessions": 0,
                "completed_sessions": 0,
                "skipped_sessions": 0,
                "total_focus_minutes": 0,
                "average_focus_minutes": 0.0,
                "completion_rate": 0.0,
                "skip_rate": 0.0,
                "current_streak": 0,
            },
        )

    def test_get_focus_stats_aggregates_user_scoped_sessions_and_caps_days(self):
        s_skipped = Session.objects.create(
            user=self.user_one,
            work_duration=30,
            break_duration=5,
            total_sessions=4,
            current_session=1,
            status=Session.STATUS_CANCELLED,
        )
        s_done_1 = Session.objects.create(
            user=self.user_one,
            work_duration=25,
            break_duration=5,
            total_sessions=4,
            current_session=1,
            status=Session.STATUS_COMPLETED,
        )
        s_done_2 = Session.objects.create(
            user=self.user_one,
            work_duration=50,
            break_duration=10,
            total_sessions=4,
            current_session=2,
            status=Session.STATUS_COMPLETED,
        )
        # Running session must not count toward completed/skipped totals.
        Session.objects.create(
            user=self.user_one,
            work_duration=45,
            break_duration=10,
            total_sessions=4,
            current_session=3,
            status=Session.STATUS_RUNNING,
        )
        # Session outside the 7-day window should be excluded from window aggregates.
        s_old = Session.objects.create(
            user=self.user_one,
            work_duration=60,
            break_duration=10,
            total_sessions=4,
            current_session=1,
            status=Session.STATUS_COMPLETED,
        )
        # Another user's sessions must never leak into user_one's stats.
        Session.objects.create(
            user=self.user_two,
            work_duration=90,
            break_duration=15,
            total_sessions=4,
            current_session=1,
            status=Session.STATUS_COMPLETED,
        )

        now = timezone.now()
        Session.objects.filter(id=s_old.id).update(created_at=now - timedelta(days=20))
        Session.objects.filter(id=s_skipped.id).update(created_at=now - timedelta(days=3))
        Session.objects.filter(id=s_done_1.id).update(created_at=now - timedelta(days=2))
        Session.objects.filter(id=s_done_2.id).update(created_at=now - timedelta(days=1))

        stats = get_focus_stats(self.user_one.id, days=180)
        self.assertEqual(stats["days"], 90)
        self.assertEqual(stats["total_sessions"], 4)
        self.assertEqual(stats["completed_sessions"], 3)
        self.assertEqual(stats["skipped_sessions"], 1)
        self.assertEqual(stats["total_focus_minutes"], 135)
        self.assertEqual(stats["average_focus_minutes"], 45.0)
        self.assertEqual(stats["current_streak"], 2)

        stats_7d = get_focus_stats(self.user_one.id, days=7)
        self.assertEqual(stats_7d["days"], 7)
        self.assertEqual(stats_7d["total_sessions"], 3)
        self.assertEqual(stats_7d["completed_sessions"], 2)
        self.assertEqual(stats_7d["skipped_sessions"], 1)
        self.assertEqual(stats_7d["total_focus_minutes"], 75)
        self.assertEqual(stats_7d["average_focus_minutes"], 37.5)
        self.assertEqual(stats_7d["completion_rate"], round(2 / 3, 4))
        self.assertEqual(stats_7d["skip_rate"], round(1 / 3, 4))
        self.assertEqual(stats_7d["current_streak"], 2)

    def test_get_focus_stats_rejects_invalid_inputs(self):
        with self.assertRaises(ValidationError):
            get_focus_stats(self.user_one.id, days=0)
        with self.assertRaises(ValidationError):
            get_focus_stats(True, days=7)  # noqa: FBT003
        with self.assertRaises(ValidationError):
            get_focus_stats(self.user_one.id, days="7")  # type: ignore[arg-type]

    def test_create_and_list_custom_presets_enforces_isolation(self):
        created = create_custom_preset(
            user_id=self.user_one.id,
            name="  Deep Coding  ",
            work_duration=50,
            break_duration=10,
            total_sessions=4,
        )
        Preset.objects.create(
            user=self.user_two,
            name="Deep Coding",
            work_duration=45,
            short_break=10,
            long_break=20,
        )

        self.assertEqual(created["name"], "Deep Coding")
        self.assertEqual(created["work_duration"], 50)
        self.assertEqual(created["break_duration"], 10)
        self.assertEqual(created["total_sessions"], 4)
        self.assertEqual(created["timer_type"], "custom")

        user_one_presets = list_user_presets(self.user_one.id)
        self.assertEqual(len(user_one_presets), 1)
        self.assertEqual(user_one_presets[0]["id"], created["id"])
        self.assertEqual(user_one_presets[0]["name"], "Deep Coding")
        self.assertEqual(user_one_presets[0]["break_duration"], 10)
        self.assertEqual(user_one_presets[0]["timer_type"], "custom")
        self.assertIn("total_sessions", user_one_presets[0])

    def test_create_custom_preset_rejects_default_timer_type(self):
        for bad_type in ("default", "DEFAULT", " default "):
            with self.assertRaises(ValueError):
                create_custom_preset(
                    user_id=self.user_one.id,
                    name="Attempt Default",
                    work_duration=25,
                    break_duration=5,
                    total_sessions=4,
                    timer_type=bad_type,
                )

        self.assertEqual(Preset.objects.count(), 0)

    def test_create_custom_preset_rejects_invalid_and_duplicate_inputs(self):
        with self.assertRaises(ValidationError):
            create_custom_preset(
                user_id=self.user_one.id,
                name="   ",
                work_duration=25,
                break_duration=5,
                total_sessions=4,
            )
        with self.assertRaises(ValidationError):
            create_custom_preset(
                user_id=self.user_one.id,
                name="Invalid Work",
                work_duration=0,
                break_duration=5,
                total_sessions=4,
            )
        with self.assertRaises(ValidationError):
            create_custom_preset(
                user_id=self.user_one.id,
                name="Invalid Type",
                work_duration=25,
                break_duration=5,
                total_sessions=4,
                timer_type="pomodoro",
            )

        create_custom_preset(
            user_id=self.user_one.id,
            name="Unique Focus",
            work_duration=40,
            break_duration=8,
            total_sessions=3,
        )
        with self.assertRaises(ValueError):
            create_custom_preset(
                user_id=self.user_one.id,
                name="Unique Focus",
                work_duration=45,
                break_duration=10,
                total_sessions=4,
            )
