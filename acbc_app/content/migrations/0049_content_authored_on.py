# Optional calendar date for when the work itself was created.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('content', '0048_collection_banner'),
    ]

    operations = [
        migrations.AddField(
            model_name='content',
            name='authored_on',
            field=models.DateField(
                blank=True,
                help_text=(
                    'Calendar date when the work itself was created. Optional, and entered by a user. '
                    'Distinct from created_at, which is when this record was saved.'
                ),
                null=True,
            ),
        ),
    ]
