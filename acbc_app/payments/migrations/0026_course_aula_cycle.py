from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('payments', '0025_course_topic'),
    ]

    operations = [
        migrations.AddField(
            model_name='course',
            name='description',
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name='course',
            name='cover_image',
            field=models.ImageField(blank=True, null=True, upload_to='course_covers/'),
        ),
        migrations.AddField(
            model_name='course',
            name='starts_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='course',
            name='ends_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='course',
            name='status',
            field=models.CharField(
                choices=[('draft', 'Draft'), ('active', 'Active'), ('closed', 'Closed')],
                default='active',
                max_length=20,
            ),
        ),
    ]
