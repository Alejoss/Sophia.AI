from profiles.models import UserNodeCompletion
from knowledge_paths.models import Node, KnowledgePath
from knowledge_paths.services.access_service import user_has_path_access
from quizzes.models import UserQuizAttempt
from django.utils import timezone
from django.db.models import Count
import logging
from utils.notification_utils import notify_knowledge_path_completion

# Get logger for node user activity service
logger = logging.getLogger('academia_blockchain.knowledge_paths.services.node_user_activity_service')


def has_completed_quiz(user, quiz):
    """
    Check if a user has completed a quiz with a perfect score.
    
    Args:
        user: The user to check
        quiz: The quiz to check
        
    Returns:
        bool: True if the user has completed the quiz with a perfect score, False otherwise
    """
    return UserQuizAttempt.objects.filter(
        quiz=quiz,
        user=user,
        score=100
    ).exists()


def is_node_available_for_user(node, user, book_club=None, wallet_address=None, course=None):
    """
    Check if a node is available for a user based on completion of preceding nodes and quizzes,
    or if the user is the creator of the knowledge path.
    
    Args:
        node (Node): The node to check availability for.
        user (User): The user for whom to check availability.
    
    Returns:
        bool: True if the node is available, False otherwise.
    """
    # Staff managing a club can preview all missions. Path authors always
    # bypass both the club schedule and sequential unlock rules.
    if book_club and book_club.user_can_manage(user):
        return True
    if course and (getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False)):
        return True
    if node.knowledge_path.author_id == getattr(user, 'id', None):
        return True

    if not user_has_path_access(
        user,
        node.knowledge_path,
        book_club=book_club,
        wallet_address=wallet_address,
        course=course,
    ):
        return False

    if book_club:
        from book_clubs.services import is_node_released_for_club

        released, _ = is_node_released_for_club(node, book_club, user)
        if not released:
            return False

    # Get the preceding node
    preceding_node = node.get_preceding_node()

    # If there is no preceding node, assume the current node is the first and is available
    if preceding_node is None:
        return True

    # Check if the preceding node is completed
    if not is_node_completed_by_user(preceding_node, user):
        return False

    # Check if all quizzes for the preceding node are completed
    quizzes = preceding_node.quizzes.all()
    for quiz in quizzes:
        if not has_completed_quiz(user, quiz):
            return False

    return True


def is_node_completed_by_user(node, user):
    """
    Check if a node is completed by a user.
    
    Args:
        node (Node): The node to check completion for.
        user (User): The user for whom to check completion.
    
    Returns:
        bool: True if the node is completed, False otherwise.
    """
    progress = UserNodeCompletion.objects.filter(user=user, knowledge_path=node.knowledge_path, node=node).first()
    if progress and progress.is_completed:
        return True
    return False


def mark_node_as_completed(user, node):
    """
    Mark a node as completed for a user and update the progress in the knowledge path.
    """
    knowledge_path = node.knowledge_path
    last_node = knowledge_path.nodes.order_by('-order').first()

    progress, created = UserNodeCompletion.objects.get_or_create(
        user=user,
        knowledge_path=knowledge_path,
        node=node,
        defaults={'is_completed': True, 'completed_at': timezone.now()}
    )

    if not created and not progress.is_completed:
        progress.is_completed = True
        progress.completed_at = timezone.now()
        progress.save()


def is_knowledge_path_completed(user, knowledge_path):
    """
    Check if a user has completed all nodes and passed all quizzes in a knowledge path.

    Pure read: does not send notifications. Call
    ``notify_if_knowledge_path_completed`` from write-side events
    (node completion / perfect quiz) when a transition may have occurred.
    
    Args:
        user: The user to check
        knowledge_path: The KnowledgePath instance to verify
        
    Returns:
        bool: True if the path is completed, False otherwise
    """
    # Get all nodes in the path
    total_nodes = knowledge_path.nodes.count()
    if total_nodes == 0:
        return False
    
    # Get completed nodes
    completed_nodes = UserNodeCompletion.objects.filter(
        user=user,
        knowledge_path=knowledge_path,
        is_completed=True
    ).count()

    # If not all nodes are completed, return False early
    if completed_nodes != total_nodes:
        return False

    # Check all quizzes in the path
    for node in knowledge_path.nodes.all():
        quiz = node.quizzes.first()
        if quiz and not has_completed_quiz(user, quiz):
            return False

    return True


def notify_if_knowledge_path_completed(user, knowledge_path):
    """
    If the user has fully completed the path, notify the author once.

    Safe to call repeatedly: ``notify_knowledge_path_completion`` deduplicates.
    """
    if not is_knowledge_path_completed(user, knowledge_path):
        return False

    logger.info("Knowledge path completed, notifying author", extra={
        'user_id': user.id,
        'knowledge_path_id': knowledge_path.id,
        'knowledge_path_title': knowledge_path.title,
    })
    notify_knowledge_path_completion(user, knowledge_path)
    return True


def get_knowledge_path_progress(user, knowledge_path, book_club=None, course=None):
    """
    Get detailed progress information for a knowledge path.
    
    Args:
        user: The user to check
        knowledge_path: The KnowledgePath instance to check
        
    Returns:
        dict: Dictionary containing progress information including:
            - total_nodes: Total number of nodes in the path
            - completed_nodes: Number of completed nodes
            - completion_percentage: Percentage of path completed
            - nodes_progress: List of node progress details
            - is_completed: Whether the entire path is completed
    """
    nodes = knowledge_path.nodes.all().order_by('order')
    total_nodes = nodes.count()
    
    # Get all completed nodes for this user and path
    completed_nodes = UserNodeCompletion.objects.filter(
        user=user,
        knowledge_path=knowledge_path,
        is_completed=True
    ).count()

    # Get detailed progress for each node
    nodes_progress = []
    for node in nodes:
        quiz = node.quizzes.first()
        node_data = {
            'node_id': node.id,
            'title': node.title,
            'is_completed': is_node_completed_by_user(node, user),
            'is_available': is_node_available_for_user(
                node, user, book_club=book_club, course=course
            ),
            'order': node.order
        }
        if book_club:
            from book_clubs.services import is_node_released_for_club

            released, opens_at = is_node_released_for_club(node, book_club, user)
            node_data.update({
                'club_schedule_locked': not released,
                'club_opens_at': opens_at,
            })
        
        if quiz:
            best_attempt = UserQuizAttempt.objects.filter(
                user=user,
                quiz=quiz
            ).order_by('-score').first()
            
            node_data.update({
                'has_quiz': True,
                'quiz_title': quiz.title,
                'best_score': best_attempt.score if best_attempt else 0,
                'quiz_passed': has_completed_quiz(user, quiz)
            })
        else:
            node_data.update({
                'has_quiz': False,
                'quiz_passed': True  # Nodes without quizzes are considered "passed"
            })
            
        nodes_progress.append(node_data)

    return {
        'total_nodes': total_nodes,
        'completed_nodes': completed_nodes,
        'completion_percentage': (completed_nodes / total_nodes * 100) if total_nodes > 0 else 0,
        'nodes_progress': nodes_progress,
        'is_completed': is_knowledge_path_completed(user, knowledge_path)
    } 