"""Vincent machine endpoint to edit a knowledge path's curriculum.

The local worker reads a path with
``GET /api/content/knowledge-path-ingest/<id>/``, then patches this route.
The Vincent key is an operator secret: this route is not limited to the path
author, and it does not accept a user session.

``node_ids`` is the full curriculum, first chapter first. Partial lists are
rejected so a 33-node path cannot be left half-reordered. Node text and
``estimated_minutes`` can change in the same call.
"""

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import JSONParser
from rest_framework.response import Response
from rest_framework.views import APIView

from content.permissions import VincentMachinePermission
from content.views_knowledge_path_ingest import build_knowledge_path_ingest_detail
from knowledge_paths.estimated_duration import (
    EstimatedMinutesError,
    estimated_minutes_error_detail,
    parse_estimated_minutes,
)
from knowledge_paths.models import KnowledgePath, Node

PATH_TITLE_MAX = KnowledgePath._meta.get_field('title').max_length
NODE_TITLE_MAX = Node._meta.get_field('title').max_length


class KnowledgePathEditError(Exception):
    """The patch body was rejected before any row changed."""

    def __init__(self, payload):
        self.payload = payload


def _positive_int(value):
    if isinstance(value, bool):
        return None
    if isinstance(value, int) and value > 0:
        return value
    if isinstance(value, str):
        raw = value.strip()
        if raw.isdigit() and int(raw) > 0:
            return int(raw)
    return None


def _text(value, *, field, max_length=None, allow_blank=False):
    if value is None:
        if allow_blank:
            return ''
        raise KnowledgePathEditError({field: ['Este campo no puede estar vacío.']})
    if not isinstance(value, str):
        raise KnowledgePathEditError({field: ['Debe ser texto.']})
    text = value.strip()
    if not text and not allow_blank:
        raise KnowledgePathEditError({field: ['Este campo no puede estar vacío.']})
    if max_length is not None and len(text) > max_length:
        raise KnowledgePathEditError({
            field: [f'No puede superar {max_length} caracteres.'],
        })
    return text


def _parse_node_ids(raw, current_ids):
    if not isinstance(raw, list):
        raise KnowledgePathEditError({
            'node_ids': ['node_ids debe ser la lista completa de ids, el primer capítulo primero.'],
        })
    parsed = []
    seen = set()
    duplicates = []
    invalid = False
    for item in raw:
        node_id = _positive_int(item)
        if node_id is None:
            invalid = True
            continue
        if node_id in seen:
            duplicates.append(node_id)
        seen.add(node_id)
        parsed.append(node_id)
    if invalid or duplicates:
        raise KnowledgePathEditError({
            'node_ids': [
                'node_ids debe incluir cada nodo del camino exactamente una vez, sin ids repetidos.'
            ],
        })
    current = set(current_ids)
    if set(parsed) != current:
        missing = [node_id for node_id in current_ids if node_id not in seen]
        unknown = [node_id for node_id in parsed if node_id not in current]
        detail = 'node_ids debe incluir cada nodo del camino exactamente una vez.'
        if missing:
            detail += f' Faltan: {missing}.'
        if unknown:
            detail += f' No pertenecen a este camino: {unknown}.'
        raise KnowledgePathEditError({'node_ids': [detail]})
    return parsed


def _parse_node_patches(raw, current_ids):
    if not isinstance(raw, list):
        raise KnowledgePathEditError({'nodes': ['nodes debe ser una lista de nodos a editar.']})
    current = set(current_ids)
    patches = []
    errors = []
    seen = set()
    for item in raw:
        if not isinstance(item, dict):
            errors.append('Cada elemento de nodes debe ser un objeto con id.')
            continue
        if 'order' in item:
            errors.append(
                'El orden del currículo se cambia con node_ids, la lista completa de ids.'
            )
            continue
        node_id = _positive_int(item.get('id'))
        if node_id is None:
            errors.append('Cada nodo necesita un id de este camino.')
            continue
        if node_id in seen:
            errors.append(f'El nodo {node_id} está repetido en nodes.')
            continue
        seen.add(node_id)
        if node_id not in current:
            errors.append(f'El nodo {node_id} no pertenece a este camino.')
            continue
        patch = {'id': node_id}
        if 'title' in item:
            try:
                patch['title'] = _text(
                    item.get('title'),
                    field='title',
                    max_length=NODE_TITLE_MAX,
                )
            except KnowledgePathEditError as exc:
                errors.append(f'Nodo {node_id}: {exc.payload["title"][0]}')
        if 'description' in item:
            try:
                patch['description'] = _text(
                    item.get('description'),
                    field='description',
                    allow_blank=True,
                )
            except KnowledgePathEditError as exc:
                errors.append(f'Nodo {node_id}: {exc.payload["description"][0]}')
        if 'estimated_minutes' in item:
            try:
                patch['estimated_minutes'] = parse_estimated_minutes(
                    item.get('estimated_minutes')
                )
            except EstimatedMinutesError:
                errors.append(f'Nodo {node_id}: {estimated_minutes_error_detail()}')
        if len(patch) > 1:
            patches.append(patch)
    if errors:
        raise KnowledgePathEditError({'nodes': errors})
    return patches


def parse_knowledge_path_edit(data, nodes):
    """Validate a Vincent curriculum patch against the path's current nodes."""
    if not isinstance(data, dict):
        raise KnowledgePathEditError({'error': 'El cuerpo debe ser un objeto JSON.'})

    current_ids = [node.id for node in nodes]
    plan = {
        'node_ids': None,
        'node_patches': [],
    }
    has_change = False

    if 'title' in data:
        plan['title'] = _text(data.get('title'), field='title', max_length=PATH_TITLE_MAX)
        has_change = True
    if 'description' in data:
        plan['description'] = _text(
            data.get('description'),
            field='description',
            allow_blank=True,
        )
        has_change = True
    if 'node_ids' in data:
        plan['node_ids'] = _parse_node_ids(data.get('node_ids'), current_ids)
        has_change = True
    if 'nodes' in data:
        plan['node_patches'] = _parse_node_patches(data.get('nodes'), current_ids)
        if plan['node_patches']:
            has_change = True

    if not has_change:
        raise KnowledgePathEditError({'error': 'No hay campos para actualizar.'})
    return plan


def apply_knowledge_path_edit(path, nodes, plan):
    """Write a validated plan. Caller holds the transaction and the row locks."""
    nodes_by_id = {node.id: node for node in nodes}
    for patch in plan['node_patches']:
        node = nodes_by_id[patch['id']]
        update_fields = []
        if 'title' in patch:
            node.title = patch['title']
            update_fields.append('title')
        if 'description' in patch:
            node.description = patch['description']
            update_fields.append('description')
        if 'estimated_minutes' in patch:
            node.estimated_minutes = patch['estimated_minutes']
            update_fields.append('estimated_minutes')
        if update_fields:
            node.save(update_fields=[*update_fields, 'updated_at'])

    node_ids = plan['node_ids']
    if node_ids:
        ordered = [nodes_by_id[node_id] for node_id in node_ids]
        # Park every row above the current orders first. The (path, order) pair
        # is unique, so assigning the final 1..n sequence in place can collide.
        base = max(node.order for node in ordered) + len(ordered) + 1
        for index, node in enumerate(ordered):
            node.order = base + index
            node.save(update_fields=['order', 'updated_at'])
        for index, node in enumerate(ordered):
            node.order = index + 1
            node.save(update_fields=['order', 'updated_at'])

    update_fields = []
    if 'title' in plan:
        path.title = plan['title']
        update_fields.append('title')
    if 'description' in plan:
        path.description = plan['description']
        update_fields.append('description')
    path.updated_at = timezone.now()
    path.save(update_fields=[*update_fields, 'updated_at'])


class VincentKnowledgePathUpdateView(APIView):
    """Patch a knowledge path's title, description, node text, timings, and order."""

    authentication_classes = []
    permission_classes = [VincentMachinePermission]
    parser_classes = (JSONParser,)

    def patch(self, request, knowledge_path_id):
        if not KnowledgePath.objects.filter(pk=knowledge_path_id).exists():
            return Response(
                {'error': 'Camino de conocimiento no encontrado'},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            with transaction.atomic():
                path = (
                    KnowledgePath.objects.select_for_update()
                    .get(pk=knowledge_path_id)
                )
                nodes = list(
                    Node.objects.select_for_update()
                    .filter(knowledge_path=path)
                    .order_by('order', 'id')
                )
                plan = parse_knowledge_path_edit(request.data, nodes)
                apply_knowledge_path_edit(path, nodes, plan)
        except KnowledgePath.DoesNotExist:
            return Response(
                {'error': 'Camino de conocimiento no encontrado'},
                status=status.HTTP_404_NOT_FOUND,
            )
        except KnowledgePathEditError as exc:
            return Response(exc.payload, status=status.HTTP_400_BAD_REQUEST)

        path = KnowledgePath.objects.get(pk=knowledge_path_id)
        return Response(build_knowledge_path_ingest_detail(path), status=status.HTTP_200_OK)
