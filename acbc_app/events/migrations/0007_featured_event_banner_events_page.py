import events.models
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('events', '0006_featured_event_banner_size_help'),
    ]

    operations = [
        migrations.AlterField(
            model_name='featuredevent',
            name='desktop_image',
            field=models.ImageField(
                help_text='Desktop banner, 1600 px wide, any height (shown uncropped). WebP or JPEG under 200 KB. Shown under the nav on Biblioteca, Caminos, Temas, and Eventos.',
                upload_to=events.models.upload_featured_event_banner,
            ),
        ),
    ]
