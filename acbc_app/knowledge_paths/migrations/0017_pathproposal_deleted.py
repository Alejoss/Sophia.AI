from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('knowledge_paths', '0016_node_estimated_minutes'),
    ]

    operations = [
        migrations.AddField(
            model_name='pathproposal',
            name='deleted',
            field=models.BooleanField(
                default=False,
                help_text='Hidden from the site. The row stays so pledges and the campaign record remain.',
            ),
        ),
        migrations.AlterModelOptions(
            name='pathproposal',
            options={
                'ordering': ['-created_at'],
                'verbose_name': 'crowdfunded investigation',
                'verbose_name_plural': 'crowdfunded investigations',
            },
        ),
        migrations.AlterModelOptions(
            name='pathpledge',
            options={
                'ordering': ['created_at'],
                'verbose_name': 'crowdfunded investigation pledge',
                'verbose_name_plural': 'crowdfunded investigation pledges',
            },
        ),
    ]
