"""Public collections filled with Lorem Ipsum, for local layout checks.

Re-running replaces only these named collections when they still contain
demo items (original_author='lorem-demo'). Other collections are left alone.

Example:
  python manage.py seed_lorem_collections
"""
import io
import os

from django.contrib.auth.models import User
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from PIL import Image, ImageDraw, ImageFont

from content.models import Collection, Content, ContentProfile, Library

DEMO_AUTHOR_MARK = 'lorem-demo'

LOREM = [
    'Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
    'Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
    'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris.',
    'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum.',
    'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia.',
    'Curabitur pretium tincidunt lacus. Nulla gravida orci a odio.',
    'Nullam varius, turpis et commodo pharetra, est eros bibendum elit.',
    'Integer in mauris eu nibh euismod gravida. Duis ac tellus et risus.',
    'Vestibulum ante ipsum primis in faucibus orci luctus et ultrices.',
    'Praesent blandit laoreet nibh. Fusce convallis metus id felis luctus.',
    'Pellentesque habitant morbi tristique senectus et netus et malesuada.',
    'Aenean commodo ligula eget dolor. Aenean massa cum sociis natoque.',
]

COLLECTIONS = [
    {
        'owner': 'admin',
        'name': 'Biblioteca Lorem',
        'description': (
            'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '
            'Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'
        ),
        'items': 8,
        'colors': ((18, 32, 58), (186, 132, 48)),
    },
    {
        'owner': 'admin',
        'name': 'Tratados de Ipsum',
        'description': (
            'Ut enim ad minim veniam, quis nostrud exercitation ullamco '
            'laboris nisi ut aliquip ex ea commodo consequat.'
        ),
        'items': 6,
        'colors': ((42, 24, 28), (176, 72, 58)),
    },
    {
        'owner': 'admin',
        'name': 'Cuadernos de Prueba',
        'description': (
            'Duis aute irure dolor in reprehenderit in voluptate velit esse '
            'cillum dolore eu fugiat nulla pariatur.'
        ),
        'items': 5,
        'colors': ((16, 42, 36), (64, 150, 120)),
    },
    {
        'owner': 'Vincent',
        'name': 'Archivo Dolor Sit',
        'description': (
            'Excepteur sint occaecat cupidatat non proident, sunt in culpa '
            'qui officia deserunt mollit anim id est laborum.'
        ),
        'items': 7,
        'colors': ((24, 28, 48), (92, 124, 196)),
    },
    {
        'owner': 'Vincent',
        'name': 'Notas Amet',
        'description': (
            'Curabitur pretium tincidunt lacus. Nulla gravida orci a odio. '
            'Nullam varius turpis et commodo pharetra.'
        ),
        'items': 4,
        'colors': ((36, 28, 48), (150, 96, 176)),
    },
]


def _font(size, bold=False):
    names = (
        ('DejaVuSans-Bold.ttf', 'DejaVuSans.ttf')
        if bold
        else ('DejaVuSans.ttf', 'DejaVuSans-Bold.ttf')
    )
    roots = (
        '/usr/share/fonts/truetype/dejavu',
        '/usr/share/fonts/truetype/liberation',
    )
    for root in roots:
        for name in names:
            path = os.path.join(root, name)
            if os.path.exists(path):
                return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def _banner_bytes(title, subtitle, colors):
    width, height = 1400, 520
    base, accent = colors
    image = Image.new('RGB', (width, height), base)
    draw = ImageDraw.Draw(image)
    for x in range(width):
        mix = x / width
        color = tuple(int(base[i] * (1 - mix) + accent[i] * mix * 0.55) for i in range(3))
        draw.line([(x, 0), (x, height)], fill=color)
    draw.rectangle([(0, height - 18), (width, height)], fill=accent)
    draw.text((72, 170), title, font=_font(72, bold=True), fill=(245, 242, 234))
    draw.text((72, 270), subtitle, font=_font(32), fill=(220, 214, 200))
    buffer = io.BytesIO()
    image.save(buffer, format='JPEG', quality=85)
    return buffer.getvalue()


class Command(BaseCommand):
    help = 'Create public Lorem Ipsum collections with banners for local layout checks.'

    def handle(self, *args, **options):
        owners = {}
        for spec in COLLECTIONS:
            username = spec['owner']
            if username not in owners:
                try:
                    owners[username] = User.objects.get(username=username)
                except User.DoesNotExist as exc:
                    raise CommandError(
                        f'No user named {username}. This seed uses the local admin and Vincent accounts.'
                    ) from exc

        for spec in COLLECTIONS:
            self._replace_collection(owners[spec['owner']], spec)

        self.stdout.write(self.style.SUCCESS(
            f'Seeded {len(COLLECTIONS)} public collections. Open /content/collections/shared.'
        ))

    def _replace_collection(self, user, spec):
        library = Library.objects.filter(user=user).order_by('id').first()
        if library is None:
            library = Library.objects.create(user=user, name=f"{user.username}'s Library")

        existing = Collection.objects.filter(library__user=user, name=spec['name']).first()
        if existing is not None:
            profiles = ContentProfile.objects.filter(collection=existing)
            foreign = profiles.exclude(content__original_author=DEMO_AUTHOR_MARK)
            if foreign.exists():
                raise CommandError(
                    f'"{spec["name"]}" already has items that are not Lorem demo content. '
                    'Rename that collection before seeding again.'
                )
            content_ids = list(profiles.values_list('content_id', flat=True))
            existing.delete()
            Content.objects.filter(id__in=content_ids, original_author=DEMO_AUTHOR_MARK).delete()

        collection = Collection.objects.create(
            library=library,
            name=spec['name'],
            description=spec['description'][:300],
            is_public=True,
        )
        collection.banner.save(
            'banner.jpg',
            ContentFile(_banner_bytes(spec['name'], 'Lorem ipsum dolor sit amet', spec['colors'])),
            save=True,
        )

        for index in range(spec['items']):
            title = LOREM[index % len(LOREM)].rstrip('.')
            content = Content.objects.create(
                uploaded_by=user,
                media_type='TEXT',
                original_title=title,
                original_author=DEMO_AUTHOR_MARK,
            )
            ContentProfile.objects.create(
                content=content,
                user=user,
                collection=collection,
                title=title,
                author='Cicero Ipsum',
                personal_note=LOREM[(index + 3) % len(LOREM)],
                is_visible=True,
            )

        self.stdout.write(f'{spec["name"]}: {spec["items"]} items, banner saved ({user.username})')
