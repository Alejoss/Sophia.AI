"""State machine for knowledge-path funding proposals.

Callers pass chain events in. This module does not talk to Electrum or a
wallet. Once a campaign is open, the campaign coin and the pledge NFT are
the authority. These rows are the index.

See docs/hackathon/knowledge-path-funding.md.
"""

from __future__ import annotations

import hashlib
import re
from datetime import datetime, timezone as dt_timezone

from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from content.image_utils import (
    delete_proposal_image_preview,
    generate_proposal_image_preview,
    validate_cover_image_size,
    validate_image_bytes,
)
from knowledge_paths.models import KnowledgePath, PathPledge, PathProposal
from payments.bch_cashaddr import CashAddrError, normalize_cashaddr

CONFIRMATIONS_REQUIRED = 1
_TXID_RE = re.compile(r'^[0-9a-f]{64}$')
_HEX_RE = re.compile(r'^[0-9a-f]*$')
_COUNTED_STATUSES = (PathPledge.STATUS_CONFIRMED, PathPledge.STATUS_SETTLED)


class ProposalError(ValueError):
    """The proposal event does not fit the current state."""


def create_draft(
    *,
    author,
    title: str,
    pitch: str,
    goal_sats: int,
    deadline: datetime,
    author_payout_address: str,
    at: datetime | None = None,
) -> PathProposal:
    """Create a draft investigation. A knowledge path is linked later, after the goal is reached."""
    title = (title or '').strip()
    if not title:
        raise ProposalError('Title is required.')
    if len(title) > 200:
        raise ProposalError('Title is too long.')
    goal_sats = _positive_sats(goal_sats, 'Goal')
    deadline = _aware_deadline(deadline)
    moment = _aware(at)
    if deadline <= moment:
        raise ProposalError('Deadline must be in the future.')
    raw_payout = (author_payout_address or '').strip()
    payout = _require_cashaddr(raw_payout) if raw_payout else ''

    with transaction.atomic():
        return PathProposal.objects.create(
            author=author,
            frozen_title=title,
            frozen_pitch=pitch or '',
            goal_sats=goal_sats,
            deadline=deadline,
            author_payout_address=payout,
            status=PathProposal.STATUS_DRAFT,
        )


def link_knowledge_path(proposal: PathProposal, knowledge_path_id) -> PathProposal:
    """Attach one of the author's knowledge paths after the goal is reached."""
    try:
        path_id = int(knowledge_path_id)
    except (TypeError, ValueError) as exc:
        raise ProposalError('Choose one of your knowledge paths.') from exc
    with transaction.atomic():
        locked = _lock(proposal)
        if locked.status not in (PathProposal.STATUS_FUNDED, PathProposal.STATUS_CLAIMED):
            raise ProposalError('Link a knowledge path after the goal is reached.')
        path = KnowledgePath.objects.filter(pk=path_id, author_id=locked.author_id).first()
        if path is None:
            raise ProposalError('Choose one of your knowledge paths.')
        already = PathProposal.objects.filter(knowledge_path=path).exclude(pk=locked.pk).exists()
        if already:
            raise ProposalError('That knowledge path is already linked to another investigation.')
        locked.knowledge_path = path
        locked.save(update_fields=['knowledge_path', 'updated_at'])
        return locked


def cancel_draft(proposal: PathProposal) -> PathProposal:
    """Cancel a proposal that has never opened."""
    with transaction.atomic():
        locked = _lock(proposal)
        if locked.status != PathProposal.STATUS_DRAFT:
            raise ProposalError('Only a draft proposal can be cancelled.')
        locked.status = PathProposal.STATUS_CANCELLED
        locked.save(update_fields=['status', 'updated_at'])
        return locked


def proposal_can_be_deleted(proposal: PathProposal, *, at: datetime | None = None) -> bool:
    """A campaign can be hidden only after it is claimed or its deadline has passed."""
    if proposal.deleted:
        return False
    if proposal.status == PathProposal.STATUS_CLAIMED:
        return True
    moment = at or timezone.now()
    if timezone.is_naive(moment):
        moment = timezone.make_aware(moment, dt_timezone.utc)
    return proposal.deadline <= moment or proposal.status == PathProposal.STATUS_EXPIRED


def mark_proposal_deleted(proposal: PathProposal, *, at: datetime | None = None) -> PathProposal:
    """Hide the investigation. The row and its pledges stay in the database."""
    with transaction.atomic():
        locked = _lock(proposal)
        if locked.deleted:
            return locked
        if not proposal_can_be_deleted(locked, at=at):
            raise ProposalError(
                'Only a completed investigation, or one whose deadline has passed, can be deleted.',
            )
        locked.deleted = True
        locked.save(update_fields=['deleted', 'updated_at'])
        return locked


def update_proposal(
    proposal: PathProposal,
    *,
    title: str,
    pitch: str,
    goal_sats: int | None = None,
    deadline: datetime | None = None,
    author_payout_address: str | None = None,
    at: datetime | None = None,
) -> PathProposal:
    """Update the investigation. The opening payment freezes the goal, deadline, and payout."""
    title = (title or '').strip()
    if not title:
        raise ProposalError('Title is required.')
    if len(title) > 200:
        raise ProposalError('Title is too long.')
    chain_fields = goal_sats is not None or deadline is not None or author_payout_address is not None
    with transaction.atomic():
        locked = _lock(proposal)
        if locked.status == PathProposal.STATUS_CANCELLED:
            raise ProposalError('A cancelled investigation cannot be edited.')
        if locked.status != PathProposal.STATUS_DRAFT and chain_fields:
            raise ProposalError(
                'The goal, the deadline, and the payout address were recorded in the opening payment.'
            )
        locked.frozen_title = title
        locked.frozen_pitch = pitch or ''
        update_fields = ['frozen_title', 'frozen_pitch', 'updated_at']
        if goal_sats is not None:
            locked.goal_sats = _positive_sats(goal_sats, 'Goal')
            update_fields.append('goal_sats')
        if deadline is not None:
            parsed = _aware_deadline(deadline)
            if parsed <= _aware(at):
                raise ProposalError('Deadline must be in the future.')
            locked.deadline = parsed
            update_fields.append('deadline')
        if author_payout_address is not None:
            raw_payout = author_payout_address.strip()
            if raw_payout:
                payout = _require_cashaddr(raw_payout)
                prefix = payout.split(':', 1)[0]
                expected = network_cashaddr_prefix()
                if prefix != expected:
                    raise ProposalError(f'Use a {expected}: address.')
                locked.author_payout_address = payout
            else:
                locked.author_payout_address = ''
            update_fields.append('author_payout_address')
        locked.save(update_fields=update_fields)
        return locked


def set_proposal_cover(
    proposal: PathProposal,
    uploaded_file,
    *,
    focal_x=None,
    focal_y=None,
) -> PathProposal:
    """Store a cover the same way a knowledge path stores one."""
    _require_cover_file(uploaded_file)
    delete_proposal_image_preview(proposal, save=False)
    if proposal.image:
        proposal.image.delete(save=False)
    proposal.image = uploaded_file
    if focal_x is not None:
        proposal.image_focal_x = _focal(focal_x)
    if focal_y is not None:
        proposal.image_focal_y = _focal(focal_y)
    proposal.save()
    generate_proposal_image_preview(proposal)
    proposal.refresh_from_db()
    return proposal


def set_proposal_focal(proposal: PathProposal, *, focal_x, focal_y) -> PathProposal:
    """Move the cover focus without replacing the image."""
    proposal.image_focal_x = _focal(focal_x)
    proposal.image_focal_y = _focal(focal_y)
    proposal.save(update_fields=['image_focal_x', 'image_focal_y', 'updated_at'])
    return proposal


def set_author_payout(proposal: PathProposal, author_payout_address: str) -> PathProposal:
    """Store the claim address while the investigation is still a draft."""
    payout = _require_cashaddr(author_payout_address)
    prefix = payout.split(':', 1)[0]
    expected = network_cashaddr_prefix()
    if prefix != expected:
        raise ProposalError(f'Use a {expected}: address.')
    with transaction.atomic():
        locked = _lock(proposal)
        if locked.status != PathProposal.STATUS_DRAFT:
            raise ProposalError('The cashout address can only be set on a draft.')
        locked.author_payout_address = payout
        locked.save(update_fields=['author_payout_address', 'updated_at'])
        return locked


def open_proposal(
    proposal: PathProposal,
    *,
    campaign_txid: str,
    campaign_vout: int,
    at: datetime | None = None,
    contract_address: str = '',
    token_category: str = '',
) -> PathProposal:
    """Freeze the pitch and attach the campaign coin."""
    with transaction.atomic():
        locked = _lock(proposal)
        if locked.status != PathProposal.STATUS_DRAFT:
            raise ProposalError('Only a draft proposal can be opened.')
        if not locked.author_payout_address:
            raise ProposalError('Set the cashout address before opening the investigation.')
        moment = _aware(at)
        if locked.deadline <= moment:
            raise ProposalError('Deadline must be in the future.')
        if not locked.frozen_title:
            path = locked.knowledge_path
            if path is None:
                raise ProposalError('Title is required.')
            locked.frozen_title = path.title
            locked.frozen_pitch = path.description or ''
        locked.campaign_txid = _require_txid(campaign_txid)
        locked.campaign_vout = _require_vout(campaign_vout)
        if contract_address:
            locked.contract_address = _require_cashaddr(contract_address)
        if token_category:
            locked.token_category = _require_hex(token_category, 64, 'Token category')
        locked.status = PathProposal.STATUS_OPEN
        locked.terms_hash = ''
        locked.save()
        locked.terms_hash = terms_hash(locked)
        locked.save(update_fields=['terms_hash', 'updated_at'])
        return locked


def record_pledge(
    proposal: PathProposal,
    *,
    amount_sats: int,
    pledge_txid: str,
    vout: int,
    wallet_address: str,
    nft_category: str,
    nft_commitment: str,
    nft_txid: str,
    nft_vout: int,
    confirmations: int = 0,
    user=None,
    at: datetime | None = None,
    enforce_deadline: bool = True,
) -> tuple[PathProposal, PathPledge]:
    """Index a pledge output. One confirmation counts toward the goal."""
    amount_sats = _positive_sats(amount_sats, 'Pledge')
    pledge_txid = _require_txid(pledge_txid)
    vout = _require_vout(vout)
    nft_txid = _require_txid(nft_txid)
    nft_vout = _require_vout(nft_vout)
    wallet = _require_cashaddr(wallet_address)
    category = _require_hex(nft_category, 64, 'NFT category')
    commitment = _require_commitment(nft_commitment)
    confirmations = _nonnegative_int(confirmations, 'Confirmations')

    with transaction.atomic():
        locked = _lock(proposal)
        moment = _aware(at)
        if enforce_deadline:
            _require_accepting_pledges(locked, moment)
        elif locked.status not in (
            PathProposal.STATUS_OPEN,
            PathProposal.STATUS_EXPIRED,
            PathProposal.STATUS_FUNDED,
        ):
            # The chain indexer can arrive after pledges have closed. The
            # pledge already happened, so it still has to be recorded.
            raise ProposalError('Pledges are accepted only while the campaign is open.')
        if PathPledge.objects.filter(pledge_txid=pledge_txid, vout=vout).exists():
            raise ProposalError('That pledge output is already recorded.')
        if PathPledge.objects.filter(nft_txid=nft_txid, nft_vout=nft_vout).exists():
            raise ProposalError('That NFT output is already recorded.')
        status = (
            PathPledge.STATUS_CONFIRMED
            if confirmations >= CONFIRMATIONS_REQUIRED
            else PathPledge.STATUS_PENDING
        )
        pledge = PathPledge.objects.create(
            proposal=locked,
            user=user,
            wallet_address=wallet,
            amount_sats=amount_sats,
            pledge_txid=pledge_txid,
            vout=vout,
            nft_category=category,
            nft_commitment=commitment,
            nft_txid=nft_txid,
            nft_vout=nft_vout,
            status=status,
        )
        _sync_raised_and_maybe_fund(locked)
        locked.save()
        return locked, pledge


def confirm_pledge(
    proposal: PathProposal,
    pledge: PathPledge,
    *,
    confirmations: int,
    at: datetime | None = None,
) -> PathProposal:
    """Count a pending pledge once it has a confirmation."""
    if _nonnegative_int(confirmations, 'Confirmations') < CONFIRMATIONS_REQUIRED:
        raise ProposalError('A pledge counts after one confirmation.')
    with transaction.atomic():
        locked = _lock(proposal)
        pledge = PathPledge.objects.select_for_update().get(
            pk=pledge.pk,
            proposal=locked,
        )
        if pledge.status != PathPledge.STATUS_PENDING:
            raise ProposalError('Only a pending pledge can be confirmed.')
        # A confirmation records a pledge that was already made. Closing the
        # campaign does not erase it, and the pledger can still reclaim it.
        pledge.status = PathPledge.STATUS_CONFIRMED
        pledge.save(update_fields=['status', 'updated_at'])
        _sync_raised_and_maybe_fund(locked)
        locked.save()
        return locked


def refund_pledge(
    proposal: PathProposal,
    pledge: PathPledge,
    *,
    refund_txid: str,
    at: datetime | None = None,
) -> PathProposal:
    """Record a refund of a confirmed pledge while the pool is still open."""
    refund_txid = _require_txid(refund_txid)
    with transaction.atomic():
        locked = _lock(proposal)
        pledge = PathPledge.objects.select_for_update().get(
            pk=pledge.pk,
            proposal=locked,
        )
        if locked.status not in (PathProposal.STATUS_OPEN, PathProposal.STATUS_EXPIRED):
            raise ProposalError('This campaign is not refundable.')
        moment = _aware(at)
        if locked.status == PathProposal.STATUS_OPEN and moment >= locked.deadline:
            raise ProposalError('The deadline has passed. Expire the campaign before refunding.')
        if pledge.status != PathPledge.STATUS_CONFIRMED:
            raise ProposalError('Only a confirmed pledge can be refunded.')
        pledge.status = PathPledge.STATUS_REFUNDED
        pledge.refund_txid = refund_txid
        pledge.save(update_fields=['status', 'refund_txid', 'updated_at'])
        _sync_raised(locked)
        locked.save()
        return locked


def expire_if_due(proposal: PathProposal, *, at: datetime | None = None) -> PathProposal:
    """Move an open campaign that reached its deadline."""
    with transaction.atomic():
        locked = _lock(proposal)
        if locked.status != PathProposal.STATUS_OPEN:
            return locked
        moment = _aware(at)
        if moment < locked.deadline:
            return locked
        _sync_raised(locked)
        if locked.raised_sats >= locked.goal_sats:
            locked.status = PathProposal.STATUS_FUNDED
        else:
            locked.status = PathProposal.STATUS_EXPIRED
        locked.save()
        return locked


def claim_proposal(
    proposal: PathProposal,
    *,
    settlement_txid: str,
) -> PathProposal:
    """Record the author claim. Confirmed pledges are closed with the pool."""
    settlement_txid = _require_txid(settlement_txid)
    with transaction.atomic():
        locked = _lock(proposal)
        if locked.status != PathProposal.STATUS_FUNDED:
            raise ProposalError('Only a funded campaign can be claimed.')
        locked.status = PathProposal.STATUS_CLAIMED
        locked.settlement_txid = settlement_txid
        locked.save(update_fields=['status', 'settlement_txid', 'updated_at'])
        locked.pledges.filter(status=PathPledge.STATUS_CONFIRMED).update(
            status=PathPledge.STATUS_SETTLED,
            updated_at=timezone.now(),
        )
        _sync_raised(locked)
        locked.save(update_fields=['raised_sats', 'updated_at'])
        return locked


def terms_hash(proposal: PathProposal) -> str:
    """SHA-256 hex of id, goal, deadline unix seconds, and payout address."""
    if proposal.pk is None:
        raise ProposalError('The proposal must be saved before its terms are hashed.')
    deadline = _aware_deadline(proposal.deadline)
    payload = '|'.join([
        str(proposal.pk),
        str(proposal.goal_sats),
        str(int(deadline.timestamp())),
        proposal.author_payout_address,
    ])
    return hashlib.sha256(payload.encode('utf-8')).hexdigest()


def _lock(proposal: PathProposal) -> PathProposal:
    return (
        PathProposal.objects.select_for_update(of=('self',))
        .select_related('knowledge_path')
        .get(pk=proposal.pk)
    )


def _require_accepting_pledges(
    proposal: PathProposal,
    moment: datetime,
    *,
    enforce_deadline: bool = True,
) -> None:
    if proposal.status != PathProposal.STATUS_OPEN:
        raise ProposalError('Pledges are accepted only while the campaign is open.')
    if enforce_deadline and moment >= proposal.deadline:
        raise ProposalError('The campaign deadline has passed.')


def _sync_raised(proposal: PathProposal) -> None:
    total = (
        proposal.pledges.filter(status__in=_COUNTED_STATUSES)
        .aggregate(total=Sum('amount_sats'))
        .get('total')
        or 0
    )
    proposal.raised_sats = total


def _sync_raised_and_maybe_fund(proposal: PathProposal) -> None:
    _sync_raised(proposal)
    if (
        proposal.status == PathProposal.STATUS_OPEN
        and proposal.raised_sats >= proposal.goal_sats
    ):
        proposal.status = PathProposal.STATUS_FUNDED


def _aware(moment: datetime | None) -> datetime:
    if moment is None:
        return timezone.now()
    if timezone.is_naive(moment):
        raise ProposalError('Timestamp must be timezone-aware.')
    return moment.astimezone(dt_timezone.utc)


def _aware_deadline(deadline: datetime) -> datetime:
    if deadline is None or timezone.is_naive(deadline):
        raise ProposalError('Deadline must be timezone-aware.')
    return deadline.astimezone(dt_timezone.utc).replace(microsecond=0)


def _require_cover_file(uploaded_file) -> None:
    if uploaded_file is None:
        raise ProposalError('Choose a cover image.')
    try:
        validate_cover_image_size(uploaded_file)
        uploaded_file.seek(0)
        data = uploaded_file.read()
        uploaded_file.seek(0)
        validate_image_bytes(data)
    except ValueError as exc:
        raise ProposalError(str(exc)) from exc


def _focal(value) -> float:
    try:
        point = float(value)
    except (TypeError, ValueError) as exc:
        raise ProposalError('The cover focus must be a number from 0 to 1.') from exc
    if point < 0 or point > 1:
        raise ProposalError('The cover focus must be a number from 0 to 1.')
    return point


def _positive_sats(value: int, label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ProposalError(f'{label} must be a positive number of satoshis.')
    return value


def _nonnegative_int(value: int, label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ProposalError(f'{label} must be a non-negative integer.')
    return value


def _require_vout(value: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ProposalError('Output index must be a non-negative integer.')
    return value


def _require_txid(value: str) -> str:
    txid = (value or '').strip().lower()
    if not _TXID_RE.match(txid):
        raise ProposalError('Transaction id must be 64 hex characters.')
    return txid


def _require_hex(value: str, size: int, label: str) -> str:
    hex_value = (value or '').strip().lower()
    if len(hex_value) != size or not _HEX_RE.match(hex_value):
        raise ProposalError(f'{label} must be {size} hex characters.')
    return hex_value


def _require_commitment(value: str) -> str:
    hex_value = (value or '').strip().lower()
    if not hex_value or len(hex_value) > 80 or len(hex_value) % 2 or not _HEX_RE.match(hex_value):
        raise ProposalError('NFT commitment must be 1 to 40 bytes of hex.')
    return hex_value


def network_cashaddr_prefix() -> str:
    """CashAddr prefix for the server's Bitcoin Cash network."""
    network = getattr(settings, 'BCH_NETWORK', 'chipnet')
    if network == 'mainnet':
        return 'bitcoincash'
    if network == 'regtest':
        return 'bchreg'
    return 'bchtest'


def _require_cashaddr(address: str) -> str:
    addr = (address or '').strip()
    if ':' not in addr:
        raise ProposalError('Address must include the CashAddr prefix.')
    try:
        return normalize_cashaddr(addr)
    except CashAddrError as exc:
        message = str(exc)
        if 'prefix' in message:
            raise ProposalError('Address prefix is not a Bitcoin Cash network.') from exc
        if 'Unsupported' in message or 'payload' in message:
            raise ProposalError('Address must be P2PKH or P2SH.') from exc
        raise ProposalError('Address is not a valid CashAddr.') from exc
