# Playback length in milliseconds, filled by the Vincent catalog update.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('content', '0049_content_authored_on'),
    ]

    operations = [
        migrations.AddField(
            model_name='content',
            name='duration_ms',
            field=models.PositiveIntegerField(
                blank=True,
                help_text=(
                    'Playback length in milliseconds. Shared by every profile of this content. '
                    'Null until recorded.'
                ),
                null=True,
            ),
        ),
    ]
