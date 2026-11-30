import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('content', '0047_topic_chat_single_content'),
        ('payments', '0024_crowdfunded_investigations_landing'),
    ]

    operations = [
        migrations.AddField(
            model_name='course',
            name='topic',
            field=models.ForeignKey(
                blank=True,
                help_text='Tema de investigación vinculado a este curso.',
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='courses',
                to='content.topic',
            ),
        ),
    ]
