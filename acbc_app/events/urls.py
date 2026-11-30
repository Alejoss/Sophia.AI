from django.urls import path

from content.views_social_preview import EventSocialPreviewView

from events import featured, subscription_banner, views

app_name = "events"

urlpatterns = [
    path(
        'social-preview/<int:pk>/',
        EventSocialPreviewView.as_view(),
        name='event-social-preview',
    ),
    path('featured/', featured.CurrentFeaturedEventView.as_view(), name='event-featured-current'),
    path(
        'subscription-banner/',
        subscription_banner.SubscriptionBannerView.as_view(),
        name='event-subscription-banner',
    ),
    path('admin/featured/', featured.AdminFeaturedEventListView.as_view(), name='admin-featured-events'),
    path(
        'admin/featured/events/',
        featured.AdminFeaturedEventChoicesView.as_view(),
        name='admin-featured-event-choices',
    ),
    path(
        'admin/featured/<int:event_id>/',
        featured.AdminFeaturedEventDetailView.as_view(),
        name='admin-featured-event-detail',
    ),
    path('', views.EventList.as_view(), name='event-list'),
    path('<int:pk>/', views.EventDetail.as_view(), name='event-detail'),
    
    # Event registration endpoints
    path('<int:event_id>/register/', views.EventRegistrationView.as_view(), name='event-register'),
    path('<int:event_id>/participants/', views.EventParticipantsView.as_view(), name='event-participants'),
    
    # User event endpoints
    path('my-registrations/', views.UserEventRegistrationsView.as_view(), name='user-registrations'),
    path('my-events/', views.UserCreatedEventsView.as_view(), name='user-created-events'),
    
    # Participant management endpoints
    path('<int:event_id>/participants/<int:registration_id>/status/', views.EventParticipantStatusView.as_view(), name='participant-status'),
]