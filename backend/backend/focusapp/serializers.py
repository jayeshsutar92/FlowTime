from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import MusicTrack, Preset, Session, Playlist, PlaylistTrack, FavoriteTrack, DailyContribution


class FlowTimeTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["is_staff"] = bool(user.is_staff)
        return token


class MusicTrackSerializer(serializers.ModelSerializer):
    audio_url = serializers.SerializerMethodField()

    class Meta:
        model = MusicTrack
        fields = ["id", "name", "file_path", "audio_file", "audio_url", "duration", "created_at"]
        read_only_fields = ["id", "created_at"]

    def get_audio_url(self, obj):
        request = self.context.get("request")
        if obj.audio_file:
            url = obj.audio_file.url
            if request is not None:
                return request.build_absolute_uri(url)
            return url
        return None


class PlaylistTrackSerializer(serializers.ModelSerializer):
    track = MusicTrackSerializer(read_only=True)
    track_id = serializers.PrimaryKeyRelatedField(
        queryset=MusicTrack.objects.all(),
        source="track",
        write_only=True,
    )

    class Meta:
        model = PlaylistTrack
        fields = ["track", "track_id", "position"]


class PlaylistSerializer(serializers.ModelSerializer):
    tracks = serializers.SerializerMethodField()

    class Meta:
        model = Playlist
        fields = ["id", "name", "tracks", "created_at"]
        read_only_fields = ["id", "created_at"]

    def get_tracks(self, obj):
        playlist_tracks = PlaylistTrack.objects.filter(playlist=obj).order_by("position")
        return PlaylistTrackSerializer(playlist_tracks, many=True, context=self.context).data


class FavoriteTrackSerializer(serializers.ModelSerializer):
    track = MusicTrackSerializer(read_only=True)
    track_id = serializers.PrimaryKeyRelatedField(
        queryset=MusicTrack.objects.all(),
        source="track",
        write_only=True,
    )

    class Meta:
        model = FavoriteTrack
        fields = ["id", "track", "track_id", "created_at"]
        read_only_fields = ["id", "created_at"]

User = get_user_model()


class SignupSerializer(serializers.Serializer):
    identifier = serializers.CharField(required=True, allow_blank=False, trim_whitespace=True)
    password = serializers.CharField(required=True, write_only=True, trim_whitespace=False)

    def validate_identifier(self, value):
        if "@" in value:
            if User.objects.filter(Q(username=value) | Q(email__iexact=value)).exists():
                raise serializers.ValidationError("A user with this identifier already exists.")
        elif User.objects.filter(username=value).exists():
            raise serializers.ValidationError("A user with this identifier already exists.")
        return value

    def validate_password(self, value):
        try:
            validate_password(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages))
        return value

    def create(self, validated_data):
        identifier = validated_data["identifier"]
        password = validated_data["password"]
        if "@" in identifier:
            username = identifier
            email = identifier
        else:
            username = identifier
            email = ""
        return User.objects.create_user(
            username=username,
            email=email,
            password=password,
        )


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField(required=True, allow_blank=False, trim_whitespace=True)
    password = serializers.CharField(
        required=False,
        write_only=True,
        trim_whitespace=False,
        allow_blank=False,
    )
    otp = serializers.CharField(
        required=False,
        write_only=True,
        trim_whitespace=True,
        allow_blank=False,
    )

    def validate(self, attrs):
        password = attrs.get("password")
        otp = attrs.get("otp")
        if password and otp:
            raise serializers.ValidationError(
                {"non_field_errors": ["Provide either password or otp, not both."]}
            )
        if not password and not otp:
            raise serializers.ValidationError(
                {"non_field_errors": ["Either password or otp is required."]}
            )
        return attrs


class ForgotPasswordSerializer(serializers.Serializer):
    identifier = serializers.CharField(required=True, allow_blank=False, trim_whitespace=True)


class ResetPasswordSerializer(serializers.Serializer):
    identifier = serializers.CharField(required=True, allow_blank=False, trim_whitespace=True)
    otp = serializers.CharField(required=True, allow_blank=False, trim_whitespace=True)
    new_password = serializers.CharField(required=True, write_only=True, trim_whitespace=False)

    def validate_new_password(self, value):
        try:
            validate_password(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages))
        return value


class StartSessionSerializer(serializers.Serializer):
    work_duration = serializers.IntegerField(min_value=1)
    break_duration = serializers.IntegerField(min_value=1)
    total_sessions = serializers.IntegerField(min_value=1)
    current_session = serializers.IntegerField(min_value=1, default=1)
    timer_type = serializers.CharField(required=False, default="default")

    def validate(self, attrs):
        if attrs["current_session"] > attrs["total_sessions"]:
            raise serializers.ValidationError(
                {"current_session": "current_session cannot be greater than total_sessions."}
            )
        return attrs


class StartSessionResponseSerializer(serializers.Serializer):
    session_id = serializers.IntegerField(min_value=1)
    total_sessions = serializers.IntegerField(min_value=1)
    current_session = serializers.IntegerField(min_value=1)
    status = serializers.ChoiceField(choices=[Session.STATUS_RUNNING])
    work_duration = serializers.IntegerField(min_value=1)
    started_at = serializers.DateTimeField()
    paused_seconds = serializers.IntegerField(min_value=0)
    short_break = serializers.IntegerField(min_value=0)
    break_type = serializers.ChoiceField(choices=["short", "long"])
    break_duration = serializers.IntegerField(min_value=0)
    adjusted = serializers.BooleanField()
    adjustment_reason = serializers.CharField(required=False, allow_null=True)
    long_break = serializers.IntegerField(min_value=0, required=False)


class SessionTransitionSerializer(serializers.Serializer):
    session_id = serializers.IntegerField(min_value=1)
    completed = serializers.BooleanField(required=True)


class SessionPauseResumeSerializer(serializers.Serializer):
    session_id = serializers.IntegerField(min_value=1)


class SessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Session
        fields = [
            "id",
            "work_duration",
            "break_duration",
            "completed",
            "total_sessions",
            "current_session",
            "paused_seconds",
            "paused_at",
            "status",
            "created_at",
            "timer_type",
        ]
        read_only_fields = fields


class PresetSerializer(serializers.ModelSerializer):
    work_duration = serializers.IntegerField(min_value=1)
    short_break = serializers.IntegerField(min_value=1)
    long_break = serializers.IntegerField(min_value=1)

    class Meta:
        model = Preset
        fields = ["id", "name", "work_duration", "short_break", "long_break"]
        read_only_fields = ["id"]


class PresetCreateSerializer(serializers.Serializer):
    name = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=100,
    )
    work_duration = serializers.IntegerField(min_value=1)
    break_duration = serializers.IntegerField(min_value=1)
    long_break_duration = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )
    sessions_before_long_break = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )


class AnalyticsQuerySerializer(serializers.Serializer):
    days = serializers.IntegerField(required=False, min_value=1, max_value=3650)
    tz_offset = serializers.IntegerField(required=False, default=0, min_value=-840, max_value=840)


class ContributionHeatmapQuerySerializer(serializers.Serializer):
    days = serializers.IntegerField(required=False, default=30, min_value=1, max_value=3650)


class MonthlyContributionQuerySerializer(serializers.Serializer):
    year = serializers.IntegerField(required=False, min_value=1970, max_value=2100)
    month = serializers.IntegerField(required=False, min_value=1, max_value=12)


class PlaylistWriteSerializer(serializers.Serializer):
    name = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=255,
    )
    track_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
        max_length=500,
    )

    def validate_track_ids(self, value):
        if len(value) != len(set(value)):
            raise serializers.ValidationError("Duplicate track IDs are not allowed.")
        return value


class FavoriteTrackActionSerializer(serializers.Serializer):
    track_id = serializers.IntegerField(required=True, min_value=1)


class QueueAddSerializer(serializers.Serializer):
    track_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    playlist_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)

    def validate(self, attrs):
        if not attrs.get("track_id") and not attrs.get("playlist_id"):
            raise serializers.ValidationError("Either track_id or playlist_id is required.")
        return attrs


class QueueRemoveSerializer(serializers.Serializer):
    position = serializers.IntegerField(required=True, min_value=0)


class QueueReorderSerializer(serializers.Serializer):
    old_position = serializers.IntegerField(required=True, min_value=0)
    new_position = serializers.IntegerField(required=True, min_value=0)


class RepeatModeSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=["off", "track", "queue"], required=True)


class PlaybackStateUpdateSerializer(serializers.Serializer):
    is_playing = serializers.BooleanField(required=False)
    progress_seconds = serializers.IntegerField(required=False, min_value=0)
    current_index = serializers.IntegerField(required=False, min_value=0)



class AdminUserSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(read_only=True)
    email = serializers.EmailField(read_only=True)
    date_joined = serializers.DateTimeField(read_only=True)
    is_staff = serializers.BooleanField(read_only=True)


class DailyContributionSerializer(serializers.ModelSerializer):
    points = serializers.ReadOnlyField()
    title = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=255,
    )
    scheduled_date = serializers.DateField(required=False)

    class Meta:
        model = DailyContribution
        fields = [
            "id",
            "title",
            "notes",
            "scheduled_date",
            "weight",
            "completed",
            "completed_at",
            "created_at",
            "updated_at",
            "points",
        ]
        read_only_fields = [
            "id",
            "completed",
            "completed_at",
            "created_at",
            "updated_at",
            "points",
        ]

    def validate_scheduled_date(self, value):
        today = timezone.localdate()
        if self.instance is not None and self.instance.scheduled_date < today:
            raise serializers.ValidationError(
                "Past contributions are read-only and cannot be modified."
            )
        if value < today:
            raise serializers.ValidationError(
                "Past dates are read-only; tasks cannot be scheduled in the past."
            )
        return value

    def validate(self, attrs):
        today = timezone.localdate()
        if self.instance is not None and self.instance.scheduled_date < today:
            raise serializers.ValidationError(
                "Past contributions are read-only and cannot be modified."
            )

        if self.instance is None and "scheduled_date" not in attrs:
            attrs["scheduled_date"] = today

        target_date = attrs.get(
            "scheduled_date",
            self.instance.scheduled_date if self.instance is not None else today,
        )

        if isinstance(self.initial_data, dict):
            raw_completed = self.initial_data.get("completed")
            raw_is_completed = self.initial_data.get("is_completed")
            wants_complete = raw_completed in (True, "true", "True", 1, "1") or (
                raw_is_completed in (True, "true", "True", 1, "1")
            )
            if wants_complete and target_date > today:
                raise serializers.ValidationError(
                    {"completed": "Future-dated tasks cannot be marked as completed."}
                )

        return attrs


class _StrictExtraFieldsSerializer(serializers.Serializer):
    """Base serializer rejecting unexpected client-supplied fields (e.g., user_id)."""

    def validate(self, attrs):
        if isinstance(self.initial_data, dict):
            extra_keys = sorted(set(self.initial_data.keys()) - set(self.fields.keys()))
            if extra_keys:
                raise serializers.ValidationError(
                    {key: "Unexpected field is not allowed." for key in extra_keys}
                )
        return attrs


class AICoachRequestSerializer(_StrictExtraFieldsSerializer):
    message = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=1000,
    )
    thread_id = serializers.CharField(
        required=False,
        allow_blank=False,
        allow_null=True,
        trim_whitespace=True,
        max_length=128,
    )


class AICoachResumeSerializer(_StrictExtraFieldsSerializer):
    thread_id = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=128,
    )
    resume_value = serializers.JSONField(required=True, allow_null=False)

    def validate_resume_value(self, value):
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                raise serializers.ValidationError("resume_value cannot be empty.")
            if len(stripped) > 1000:
                raise serializers.ValidationError(
                    "resume_value must be at most 1000 characters."
                )
            return stripped
        if isinstance(value, dict):
            if not value:
                raise serializers.ValidationError("resume_value object cannot be empty.")
            if len(value) > 10:
                raise serializers.ValidationError("resume_value has too many fields.")
            return value
        raise serializers.ValidationError(
            "resume_value must be a non-empty string, boolean, or JSON object."
        )



