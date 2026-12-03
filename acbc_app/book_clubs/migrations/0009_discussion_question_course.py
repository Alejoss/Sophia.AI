from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('payments', '0026_course_aula_cycle'),
        ('book_clubs', '0008_mission_release_opens_at_default_open'),
    ]

    operations = [
        migrations.AlterField(
            model_name='discussionquestion',
            name='book_club',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name='discussion_questions',
                to='book_clubs.bookclub',
            ),
        ),
        migrations.AddField(
            model_name='discussionquestion',
            name='course',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name='discussion_questions',
                to='payments.course',
            ),
        ),
        migrations.AddConstraint(
            model_name='discussionquestion',
            constraint=models.CheckConstraint(
                check=models.Q(
                    ('book_club__isnull', False),
                    ('course__isnull', True),
                ) | models.Q(
                    ('book_club__isnull', True),
                    ('course__isnull', False),
                ),
                name='discussion_question_one_forum',
            ),
        ),
        migrations.AddIndex(
            model_name='discussionquestion',
            index=models.Index(fields=['course', 'status'], name='book_clubs__course__b8c08f_idx'),
        ),
    ]
