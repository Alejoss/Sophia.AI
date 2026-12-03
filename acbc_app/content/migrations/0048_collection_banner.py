# Collection banner shown on the shared collections page.

from django.db import migrations, models

import content.models


class Migration(migrations.Migration):

    dependencies = [
        ('content', '0047_topic_chat_single_content'),
    ]

    operations = [
        migrations.AddField(
            model_name='collection',
            name='banner',
            field=models.ImageField(
                blank=True,
                help_text='Wide image shown on the shared collections page and on the collection.',
                max_length=255,
                null=True,
                upload_to=content.models.collection_banner_upload_path,
            ),
        ),
    ]
