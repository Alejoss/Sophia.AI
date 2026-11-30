import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('content', '0047_topic_chat_single_content'),
        ('knowledge_paths', '0014_pathproposal_cover_image'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='NodeOptionalContent',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('kind', models.CharField(choices=[('internal', 'Academia Blockchain'), ('external', 'Website')], max_length=16)),
                ('url', models.URLField(blank=True, default='', max_length=2000)),
                ('title', models.CharField(max_length=200)),
                ('order', models.PositiveIntegerField(default=0)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('content', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='node_optional_contents', to='content.content')),
                ('node', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='optional_contents', to='knowledge_paths.node')),
            ],
            options={
                'ordering': ['order', 'id'],
            },
        ),
        migrations.CreateModel(
            name='NodeOptionalContentReview',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('reviewed_at', models.DateTimeField(auto_now_add=True)),
                ('optional_content', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='reviews', to='knowledge_paths.nodeoptionalcontent')),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='optional_content_reviews', to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.AddConstraint(
            model_name='nodeoptionalcontent',
            constraint=models.UniqueConstraint(fields=('node', 'order'), name='kp_opt_content_node_order_uniq'),
        ),
        migrations.AddConstraint(
            model_name='nodeoptionalcontent',
            constraint=models.UniqueConstraint(
                condition=models.Q(('content__isnull', False)),
                fields=('node', 'content'),
                name='kp_opt_content_node_content_uniq',
            ),
        ),
        migrations.AddConstraint(
            model_name='nodeoptionalcontent',
            constraint=models.CheckConstraint(
                check=(
                    models.Q(kind='internal', content__isnull=False, url='')
                    | models.Q(kind='external', content__isnull=True, url__gt='')
                ),
                name='kp_opt_content_kind_shape',
            ),
        ),
        migrations.AddConstraint(
            model_name='nodeoptionalcontentreview',
            constraint=models.UniqueConstraint(
                fields=('user', 'optional_content'),
                name='kp_opt_review_user_item_uniq',
            ),
        ),
    ]
